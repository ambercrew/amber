use std::time::Duration;

use async_trait::async_trait;
use chrono::{TimeDelta, Utc};
use injector::injector_scope::{InjectorScope, ScopeInjectable};
use reqwest::{RequestBuilder, StatusCode};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::Value;

use crate::ai_integration::clients::chat_gpt_auth_client::{
    AuthorizationCode, ChatGptAuthClient, ChatGptAuthClientError, SignInGrant,
};
use crate::ai_integration::clients::chat_gpt_client::CHAT_GPT_API_URL;
use crate::ai_integration::value_objects::ai_model::AiModel;
use crate::ai_integration::value_objects::chat_gpt_tokens::ChatGptTokens;

const TOKEN_ENDPOINT: &str = "https://auth.openai.com/api/accounts/oauth/token";
const DISCOVERY_ENDPOINT: &str = "https://auth.openai.com/.well-known/openid-configuration";
const TIMEOUT: Duration = Duration::from_secs(30);

/// The error codes after which only signing in again helps.
const SIGN_IN_ENDED_CODES: [&str; 6] = [
    "invalid_grant",
    "invalid_refresh_token",
    "token_expired",
    "refresh_token_expired",
    "refresh_token_invalidated",
    "refresh_token_reused",
];

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: String,
    id_token: Option<String>,
    expires_in: i64,
    #[serde(default)]
    scope: String,
}

impl TokenResponse {
    fn tokens(&self) -> ChatGptTokens {
        ChatGptTokens {
            access_token: self.access_token.clone(),
            refresh_token: self.refresh_token.clone(),
            expires_at: Utc::now() + TimeDelta::seconds(self.expires_in),
        }
    }
}

#[derive(Deserialize)]
struct Discovery {
    revocation_endpoint: String,
}

#[derive(Deserialize)]
struct ModelsResponse {
    models: Vec<ListedModel>,
}

#[derive(Deserialize)]
struct ListedModel {
    slug: String,
    display_name: String,
    visibility: String,
}

pub struct HttpChatGptAuthClient {
    client: reqwest::Client,
}

#[async_trait]
impl ScopeInjectable for HttpChatGptAuthClient {
    async fn from_injector_scope(_scope: &InjectorScope<'_>) -> Self {
        Self {
            client: reqwest::Client::new(),
        }
    }
}

#[async_trait]
impl ChatGptAuthClient for HttpChatGptAuthClient {
    async fn exchange_code(
        &self,
        code: AuthorizationCode,
    ) -> Result<SignInGrant, ChatGptAuthClientError> {
        let request = self.client.post(TOKEN_ENDPOINT).form(&[
            ("grant_type", "authorization_code"),
            ("client_id", &code.client_id),
            ("code", &code.code),
            ("code_verifier", &code.code_verifier),
            ("redirect_uri", &code.redirect_uri),
            ("resource", CHAT_GPT_API_URL),
        ]);
        let response: TokenResponse = read_json(send_or(request, code_refusal).await?).await?;
        let tokens = response.tokens();
        Ok(SignInGrant {
            tokens,
            id_token: response
                .id_token
                .ok_or_else(|| ChatGptAuthClientError::Refused("no ID token".into()))?,
            scopes: response.scope.split_whitespace().map(Into::into).collect(),
        })
    }

    async fn renew(
        &self,
        client_id: &str,
        refresh_token: &str,
    ) -> Result<ChatGptTokens, ChatGptAuthClientError> {
        let request = self.client.post(TOKEN_ENDPOINT).form(&[
            ("grant_type", "refresh_token"),
            ("client_id", client_id),
            ("refresh_token", refresh_token),
            ("resource", CHAT_GPT_API_URL),
        ]);
        let response: TokenResponse = read_json(send(request).await?).await?;
        Ok(response.tokens())
    }

    async fn revoke(
        &self,
        client_id: &str,
        refresh_token: &str,
    ) -> Result<(), ChatGptAuthClientError> {
        let discovery: Discovery =
            read_json(send(self.client.get(DISCOVERY_ENDPOINT)).await?).await?;
        let request = self.client.post(discovery.revocation_endpoint).form(&[
            ("token", refresh_token),
            ("token_type_hint", "refresh_token"),
            ("client_id", client_id),
        ]);
        send(request).await?;
        Ok(())
    }

    async fn list_models(
        &self,
        access_token: &str,
    ) -> Result<Vec<AiModel>, ChatGptAuthClientError> {
        let request = self
            .client
            .get(format!("{CHAT_GPT_API_URL}/models"))
            .bearer_auth(access_token);
        let response: ModelsResponse = read_json(send(request).await?).await?;
        Ok(listed_models(response))
    }
}

async fn send(request: RequestBuilder) -> Result<reqwest::Response, ChatGptAuthClientError> {
    send_or(request, refusal).await
}

/// Sends a request, reading a refusal with `read_refusal`.
async fn send_or(
    request: RequestBuilder,
    read_refusal: fn(StatusCode, &str) -> ChatGptAuthClientError,
) -> Result<reqwest::Response, ChatGptAuthClientError> {
    let response = request.timeout(TIMEOUT).send().await.map_err(unreachable)?;
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let path = response.url().path().to_string();
    let body = response.text().await.unwrap_or_default();
    log::warn!("{path}: {}", refused(status, &body));
    Err(read_refusal(status, &body))
}

async fn read_json<T: DeserializeOwned>(
    response: reqwest::Response,
) -> Result<T, ChatGptAuthClientError> {
    response.json().await.map_err(unreachable)
}

/// Without the URL, which says nothing to the user.
fn unreachable(error: reqwest::Error) -> ChatGptAuthClientError {
    ChatGptAuthClientError::Unreachable(error.without_url().to_string())
}

/// A refusal of a sign-in that worked before, which may have ended.
fn refusal(status: StatusCode, body: &str) -> ChatGptAuthClientError {
    let json: Value = serde_json::from_str(body).unwrap_or_default();
    let code = error_code(&json);
    // Refused outright, unless it's Amber itself that isn't recognized.
    let is_unauthorized = status == StatusCode::UNAUTHORIZED && code != Some("invalid_client");
    if is_unauthorized || code.is_some_and(|code| SIGN_IN_ENDED_CODES.contains(&code)) {
        return ChatGptAuthClientError::SignInEnded;
    }
    refused(status, body)
}

/// A refusal of a sign-in's code, when no sign-in can have ended yet.
fn code_refusal(status: StatusCode, body: &str) -> ChatGptAuthClientError {
    let json: Value = serde_json::from_str(body).unwrap_or_default();
    match error_code(&json) {
        Some("invalid_grant") => ChatGptAuthClientError::CodeRefused,
        _ => refused(status, body),
    }
}

fn refused(status: StatusCode, body: &str) -> ChatGptAuthClientError {
    let json: Value = serde_json::from_str(body).unwrap_or_default();
    let reason = json["error_description"]
        .as_str()
        .or_else(|| json["error"]["message"].as_str())
        .or_else(|| json["detail"].as_str())
        .or_else(|| error_code(&json));
    ChatGptAuthClientError::Refused(match reason {
        Some(reason) => format!("{reason} (HTTP {})", status.as_u16()),
        None => format!("HTTP {status}"),
    })
}

/// OAuth's errors are `{"error": "code"}`, the API's `{"error": {"code", "message"}}` or `{"detail"}`.
fn error_code(json: &Value) -> Option<&str> {
    let error = &json["error"];
    error.as_str().or_else(|| error["code"].as_str())
}

fn listed_models(response: ModelsResponse) -> Vec<AiModel> {
    response
        .models
        .into_iter()
        .filter(|model| model.visibility == "list")
        .map(|model| AiModel {
            id: model.slug,
            name: model.display_name,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refusal_refresh_token_reused_returns_sign_in_ended() {
        // Arrange

        let bodies = [
            r#"{"error": "invalid_grant"}"#,
            r#"{"error": {"code": "refresh_token_reused", "message": "Used."}}"#,
        ];

        // Act

        let actual = bodies.map(|body| refusal(StatusCode::BAD_REQUEST, body));

        // Assert

        for error in actual {
            assert!(matches!(error, ChatGptAuthClientError::SignInEnded));
        }
    }

    #[test]
    fn refusal_other_errors_returns_the_reason_given() {
        // Arrange

        let bodies = [
            r#"{"error": "invalid_client", "error_description": "Unknown client"}"#,
            r#"{"detail": "Not available in your region"}"#,
            "<html>",
        ];

        // Act

        let actual = bodies.map(|body| refusal(StatusCode::FORBIDDEN, body).to_string());

        // Assert

        assert_eq!(
            [
                "OpenAI refused the request: Unknown client (HTTP 403)",
                "OpenAI refused the request: Not available in your region (HTTP 403)",
                "OpenAI refused the request: HTTP 403 Forbidden",
            ],
            actual.each_ref().map(String::as_str)
        );
    }

    #[test]
    fn code_refusal_never_returns_sign_in_ended() {
        // Arrange

        let bodies = [
            r#"{"error": "invalid_grant"}"#,
            r#"{"error": "token_expired"}"#,
        ];

        // Act

        let actual = bodies.map(|body| code_refusal(StatusCode::UNAUTHORIZED, body));

        // Assert

        assert!(matches!(
            actual,
            [
                ChatGptAuthClientError::CodeRefused,
                ChatGptAuthClientError::Refused(_)
            ]
        ));
    }

    #[test]
    fn listed_models_hidden_model_left_out() {
        // Arrange

        let response = serde_json::from_str(
            r#"{"models": [
                {"slug": "gpt-6.2-sol", "display_name": "GPT-6.2 Sol", "visibility": "list"},
                {"slug": "internal", "display_name": "Internal", "visibility": "hide"}
            ]}"#,
        )
        .unwrap();

        // Act

        let actual = listed_models(response);

        // Assert

        let expected = AiModel {
            id: "gpt-6.2-sol".into(),
            name: "GPT-6.2 Sol".into(),
        };
        assert_eq!(vec![expected], actual);
    }
}
