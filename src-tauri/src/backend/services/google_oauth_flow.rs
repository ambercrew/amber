use std::time::Duration;
use tauri_plugin_opener::OpenerExt;
use thiserror::Error;

use crate::common::utils::oauth_redirect::{
    OAuthRedirectError, OAuthRedirectListener, code_challenge, random_url_safe_string,
};

#[derive(Error, Debug)]
pub enum GoogleOAuthError {
    #[error("Failed to start the local OAuth callback server")]
    CannotStartCallbackServer,
    #[error("Failed to open the system browser")]
    CannotOpenBrowser,
    #[error(transparent)]
    Redirect(#[from] OAuthRedirectError),
    #[error("Google sign-in was cancelled or denied")]
    Denied,
    #[error("Failed to exchange the authorization code for a token: {0}")]
    TokenExchangeFailed(String),
}

const GOOGLE_AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
const REDIRECT_TIMEOUT: Duration = Duration::from_secs(120);
const GOOGLE_OAUTH_CLIENT_ID: &str =
    "3909155312-6eeg64kqlmkonjsq0qdpl0ug6tajil87.apps.googleusercontent.com";
// Google requires the client secret even for installed apps using PKCE, and doesn't treat it as
// confidential for them: https://developers.google.com/identity/protocols/oauth2/native-app
const GOOGLE_OAUTH_CLIENT_SECRET: &str = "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";

/// "Sign in with Google" (Authorization Code + PKCE) in the system browser with a loopback callback, on
/// desktop and mobile. Not `tauri-plugin-oauth`, which pulls in an unpatched `tauri` beside the CEF fork.
pub async fn run<R: tauri::Runtime>(
    app_handle: &tauri::AppHandle<R>,
) -> Result<String, GoogleOAuthError> {
    let code_verifier = random_url_safe_string();
    let state = random_url_safe_string();

    let listener = OAuthRedirectListener::bind("")
        .await
        .map_err(|_| GoogleOAuthError::CannotStartCallbackServer)?;
    let redirect_uri = listener.redirect_uri().to_string();
    let authorize_url = build_authorize_url(&redirect_uri, &code_challenge(&code_verifier), &state);

    if app_handle
        .opener()
        .open_url(authorize_url, None::<&str>)
        .is_err()
    {
        return Err(GoogleOAuthError::CannotOpenBrowser);
    }

    let redirect = listener.wait(&state, REDIRECT_TIMEOUT).await?;
    let code = redirect.get("code").ok_or(GoogleOAuthError::Denied)?;

    exchange_code_for_id_token(code, &code_verifier, &redirect_uri).await
}

fn build_authorize_url(redirect_uri: &str, code_challenge: &str, state: &str) -> String {
    let mut url =
        tauri::Url::parse(GOOGLE_AUTH_ENDPOINT).expect("Cannot construct Google authorize URL");
    url.query_pairs_mut()
        .append_pair("client_id", GOOGLE_OAUTH_CLIENT_ID)
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", "openid email profile")
        .append_pair("code_challenge", code_challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", state);
    url.to_string()
}

async fn exchange_code_for_id_token(
    code: &str,
    code_verifier: &str,
    redirect_uri: &str,
) -> Result<String, GoogleOAuthError> {
    #[derive(serde::Deserialize)]
    struct TokenResponse {
        id_token: String,
    }

    let client = reqwest::Client::new();
    let response = client
        .post(GOOGLE_TOKEN_ENDPOINT)
        .form(&[
            ("client_id", GOOGLE_OAUTH_CLIENT_ID),
            ("client_secret", GOOGLE_OAUTH_CLIENT_SECRET),
            ("code", code),
            ("code_verifier", code_verifier),
            ("redirect_uri", redirect_uri),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
        .map_err(|err| GoogleOAuthError::TokenExchangeFailed(err.to_string()))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response
            .text()
            .await
            .unwrap_or_else(|_| "<no response body>".to_string());
        return Err(GoogleOAuthError::TokenExchangeFailed(format!(
            "Google returned HTTP {status}: {body}"
        )));
    }

    response
        .json::<TokenResponse>()
        .await
        .map(|body| body.id_token)
        .map_err(|err| GoogleOAuthError::TokenExchangeFailed(err.to_string()))
}
