use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::Utc;
use injector_derive::ScopeInjectable;
use serde::Deserialize;
use uuid::Uuid;

use crate::ai_integration::chat_gpt_state::ChatGptState;
use crate::ai_integration::clients::chat_gpt_auth_client::{
    AuthorizationCode, ChatGptAuthClient, ChatGptAuthClientError,
};
use crate::ai_integration::clients::chat_gpt_client::CHAT_GPT_API_URL;
use crate::ai_integration::services::chat_gpt_authenticator::{
    ChatGptAuthenticator, ChatGptAuthenticatorError, OpenBrowser,
};
use crate::ai_integration::value_objects::ai_model::AiModel;
use crate::ai_integration::value_objects::chat_gpt_account::ChatGptAccount;
use crate::ai_integration::value_objects::chat_gpt_tokens::ChatGptTokens;
use crate::common::utils::oauth_redirect::{
    OAuthRedirectListener, code_challenge, random_url_safe_string,
};
use crate::secrets::repositories::secrets_repository::SecretsRepository;
use crate::settings::repositories::settings_repository::SettingsRepository;
use crate::settings::value_objects::ai_provider::AiProvider;

const ISSUER: &str = "https://auth.openai.com";
const AUTHORIZE_ENDPOINT: &str = "https://auth.openai.com/api/accounts/authorize";
/// Stands in for a client id the first time, which then gives this account its own.
const NEW_CLIENT_ID: &str = "dynamic_agent_client";
const APP_NAME: &str = "Amber";
/// OpenAI only accepts later sign-ins on the path of the first, so it can't change.
const REDIRECT_PATH: &str = "/auth/callback";
const PLAN_SCOPE: &str = "chatgpt.tokens.use.direct";
const SCOPES: &str =
    "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
/// The first sign-in also asks to name and allow the app, so it takes a while.
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(300);
/// The secret telling this device apart from the user's others.
const HOST_ID_SECRET: &str = "chatgpt_host_id";

#[derive(ScopeInjectable)]
pub struct DefaultChatGptAuthenticator {
    state: Arc<ChatGptState>,
    client: Arc<dyn ChatGptAuthClient>,
    secrets_repository: Arc<dyn SecretsRepository>,
    settings_repository: Arc<dyn SettingsRepository>,
}

/// The claims of an ID token that are checked or kept.
#[derive(Deserialize)]
struct IdTokenClaims {
    iss: String,
    aud: Audience,
    exp: i64,
    nonce: Option<String>,
    email: Option<String>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Audience {
    One(String),
    Many(Vec<String>),
}

#[async_trait]
impl ChatGptAuthenticator for DefaultChatGptAuthenticator {
    async fn sign_in(
        &self,
        open_browser: OpenBrowser<'_>,
    ) -> Result<(), ChatGptAuthenticatorError> {
        // Or the earlier one would wait on for a browser tab the user has left.
        self.state.cancel_sign_in();
        // Known for this try only: when it isn't completed, the next one may be for any account.
        let known_account = self.load_account().await;
        ChatGptAccount::forget(&*self.secrets_repository).await?;
        let account = tokio::select! {
            account = self.authorize(known_account, open_browser) => account?,
            () = self.state.sign_in_cancelled() => return Ok(()),
        };

        {
            let _guard = self.state.lock_account().await;
            account.save(&*self.secrets_repository).await?;
        }
        if account.plan_declined {
            return Err(ChatGptAuthenticatorError::PlanDeclined);
        }

        // The sign-in worked, so without the list the user can still pick a model later.
        if let Err(error) = self.pick_model().await {
            log::warn!("Couldn't pick a ChatGPT model: {error}");
        }
        Ok(())
    }

    async fn sign_out(&self) -> Result<(), ChatGptAuthenticatorError> {
        let _guard = self.state.lock_account().await;
        let Some(account) = self.load_account().await else {
            return Ok(());
        };
        ChatGptAccount::forget(&*self.secrets_repository).await?;
        let Some(tokens) = account.tokens else {
            return Ok(());
        };
        self.client
            .revoke(&account.client_id, &tokens.refresh_token)
            .await
            .map_err(ChatGptAuthenticatorError::SignOutUnconfirmed)
    }

    async fn access_token(&self) -> Result<String, ChatGptAuthenticatorError> {
        self.token(|tokens| !tokens.needs_renewal()).await
    }

    async fn list_models(&self) -> Result<Vec<AiModel>, ChatGptAuthenticatorError> {
        let refused = self.access_token().await?;
        match self.client.list_models(&refused).await {
            // It can end before the token does, which only a renewal tells for sure.
            Err(ChatGptAuthClientError::SignInEnded) => {}
            models => return Ok(models?),
        }
        let renewed = self.token(|tokens| tokens.access_token != refused).await?;
        Ok(self.client.list_models(&renewed).await?)
    }
}

impl DefaultChatGptAuthenticator {
    async fn load_account(&self) -> Option<ChatGptAccount> {
        ChatGptAccount::load(&*self.secrets_repository).await
    }

    /// The saved access token if it `is_usable`, else a renewed one. Signs out when OpenAI won't renew it.
    async fn token(
        &self,
        is_usable: impl Fn(&ChatGptTokens) -> bool + Send,
    ) -> Result<String, ChatGptAuthenticatorError> {
        let _guard = self.state.lock_account().await;
        let mut account = self
            .load_account()
            .await
            .ok_or(ChatGptAuthenticatorError::NotSignedIn)?;
        let tokens = account
            .tokens
            .take()
            .ok_or(ChatGptAuthenticatorError::NotSignedIn)?;
        if is_usable(&tokens) {
            return Ok(tokens.access_token);
        }

        let renewed = self
            .client
            .renew(&account.client_id, &tokens.refresh_token)
            .await;
        // Any other failure may pass, so it keeps the sign-in.
        if let Err(ChatGptAuthClientError::SignInEnded) = &renewed {
            account.save(&*self.secrets_repository).await?;
        }
        let renewed = renewed?;
        let access_token = renewed.access_token.clone();
        account.tokens = Some(renewed);
        account.save(&*self.secrets_repository).await?;
        Ok(access_token)
    }

    /// Takes the user through the browser and returns the account they signed in to.
    async fn authorize(
        &self,
        known_account: Option<ChatGptAccount>,
        open_browser: OpenBrowser<'_>,
    ) -> Result<ChatGptAccount, ChatGptAuthenticatorError> {
        let state = random_url_safe_string();
        let nonce = random_url_safe_string();
        let code_verifier = random_url_safe_string();
        let listener = OAuthRedirectListener::bind(REDIRECT_PATH)
            .await
            .map_err(ChatGptAuthenticatorError::CannotListen)?;
        let redirect_uri = listener.redirect_uri().to_string();

        let host_id = self.host_id().await?;
        let mut url =
            tauri::Url::parse(AUTHORIZE_ENDPOINT).expect("the authorize endpoint is a valid URL");
        {
            let mut query = url.query_pairs_mut();
            query
                .append_pair("ext_agent_host_id", &host_id)
                .append_pair("response_type", "code")
                .append_pair("redirect_uri", &redirect_uri)
                .append_pair("scope", SCOPES)
                .append_pair("resource", CHAT_GPT_API_URL)
                .append_pair("state", &state)
                .append_pair("nonce", &nonce)
                .append_pair("code_challenge_method", "S256")
                .append_pair("code_challenge", &code_challenge(&code_verifier));
            match &known_account {
                Some(account) => {
                    query.append_pair("client_id", &account.client_id);
                    if let Some(email) = &account.email {
                        query.append_pair("login_hint", email);
                    }
                    if account.plan_declined {
                        query.append_pair("prompt", "consent");
                    }
                }
                None => {
                    query
                        .append_pair("client_id", NEW_CLIENT_ID)
                        .append_pair("agent_name_hint", APP_NAME);
                }
            }
        }
        open_browser(url.into()).map_err(ChatGptAuthenticatorError::CannotOpenBrowser)?;

        let mut redirect = listener.wait(&state, SIGN_IN_TIMEOUT).await?;
        if let Some(error) = redirect.remove("error") {
            return Err(match error.as_str() {
                "access_denied" => ChatGptAuthenticatorError::Denied,
                _ => ChatGptAuthenticatorError::Failed(
                    redirect.remove("error_description").unwrap_or(error),
                ),
            });
        }
        let client_id = match (&known_account, redirect.remove("client_id")) {
            (Some(account), Some(given)) if given != account.client_id => {
                return Err(ChatGptAuthenticatorError::InvalidSignIn(
                    "it's for another app",
                ));
            }
            (Some(account), _) => account.client_id.clone(),
            (None, Some(given)) if given != NEW_CLIENT_ID => given,
            (None, _) => {
                return Err(ChatGptAuthenticatorError::InvalidSignIn("no client id"));
            }
        };
        let code = redirect
            .remove("code")
            .ok_or(ChatGptAuthenticatorError::InvalidSignIn("no code"))?;

        let grant = self
            .client
            .exchange_code(AuthorizationCode {
                client_id: client_id.clone(),
                code,
                code_verifier,
                redirect_uri,
            })
            .await;
        // OpenAI wants the next try to use the client id it just gave, not to register again.
        if grant.is_err() {
            ChatGptAccount::registered(client_id.clone())
                .save(&*self.secrets_repository)
                .await?;
        }
        let grant = grant?;
        let claims = read_id_token(&grant.id_token, &client_id, &nonce)?;

        let plan_declined = !grant.scopes.iter().any(|scope| scope == PLAN_SCOPE);
        Ok(ChatGptAccount {
            client_id,
            email: claims.email,
            tokens: (!plan_declined).then_some(grant.tokens),
            plan_declined,
        })
    }

    async fn host_id(&self) -> Result<String, ChatGptAuthenticatorError> {
        if let Some(host_id) = self.secrets_repository.get_secret(HOST_ID_SECRET).await {
            return Ok(host_id);
        }
        let host_id = Uuid::new_v4().urn().to_string();
        self.secrets_repository
            .set_secret(HOST_ID_SECRET, &host_id)
            .await?;
        Ok(host_id)
    }

    async fn pick_model(&self) -> Result<(), ChatGptAuthenticatorError> {
        let models = self.list_models().await?;
        let mut settings = self.settings_repository.get_settings().await;
        let provider_settings = settings
            .ai_providers
            .entry(AiProvider::ChatGpt)
            .or_default();
        let is_offered = models
            .iter()
            .any(|model| Some(&model.id) == provider_settings.model_name.as_ref());
        if let Some(first) = models.into_iter().next()
            && !is_offered
        {
            provider_settings.model_name = Some(first.id);
            self.settings_repository.save_settings(settings).await?;
        }
        Ok(())
    }
}

/// Checks an ID token's claims. Its signature isn't checked: OpenID Connect (3.1.3.7) lets TLS stand in for
/// that when the token comes straight from the token endpoint, as this one does.
fn read_id_token(
    id_token: &str,
    client_id: &str,
    nonce: &str,
) -> Result<IdTokenClaims, ChatGptAuthenticatorError> {
    let claims: IdTokenClaims = id_token
        .split('.')
        .nth(1)
        .and_then(|payload| URL_SAFE_NO_PAD.decode(payload).ok())
        .and_then(|payload| serde_json::from_slice(&payload).ok())
        .ok_or(ChatGptAuthenticatorError::InvalidSignIn(
            "unreadable ID token",
        ))?;

    let is_for_client = match &claims.aud {
        Audience::One(audience) => audience == client_id,
        Audience::Many(audiences) => audiences.iter().any(|audience| audience == client_id),
    };
    if claims.iss != ISSUER
        || !is_for_client
        || claims.nonce.as_deref() != Some(nonce)
        || claims.exp <= Utc::now().timestamp()
    {
        return Err(ChatGptAuthenticatorError::InvalidSignIn(
            "ID token for another sign-in",
        ));
    }
    Ok(claims)
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use chrono::TimeDelta;
    use injector::{injector::Injector, register_scope};
    use mockall::predicate::eq;
    use serde_json::json;
    use tokio::sync::Mutex;

    use crate::ai_integration::clients::chat_gpt_auth_client::{
        MockChatGptAuthClient, SignInGrant,
    };
    use crate::infrastructure::repositories::disk::disk_settings_repository::DiskSettingsRepository;
    use crate::settings::entities::settings::Settings;
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector(client: MockChatGptAuthClient) -> Injector {
        let mut injector = create_test_injector().await;
        injector.register_singleton(Arc::new(Mutex::new(Settings::default())));
        injector.register_singleton(Arc::new(ChatGptState::default()));
        injector.register_singleton::<dyn ChatGptAuthClient>(Arc::new(client));
        register_scope!(injector, dyn SettingsRepository, DiskSettingsRepository);
        register_scope!(injector, DefaultChatGptAuthenticator);
        injector
    }

    fn tokens(access_token: &str, valid_for: TimeDelta) -> ChatGptTokens {
        ChatGptTokens {
            access_token: access_token.into(),
            refresh_token: format!("{access_token}-refresh"),
            expires_at: Utc::now() + valid_for,
        }
    }

    fn account(tokens: Option<ChatGptTokens>) -> ChatGptAccount {
        ChatGptAccount {
            client_id: "oaiapp_1".into(),
            email: Some("reader@example.com".into()),
            tokens,
            plan_declined: false,
        }
    }

    fn id_token(nonce: &str) -> String {
        let claims = json!({
            "iss": ISSUER,
            "aud": ["oaiapp_1"],
            "exp": Utc::now().timestamp() + 60,
            "nonce": nonce,
            "email": "reader@example.com",
        });
        format!("e30.{}.c2ln", URL_SAFE_NO_PAD.encode(claims.to_string()))
    }

    /// Plays the browser: answers the sign-in page with a redirect holding `answer`, and hands the page's
    /// parameters to the test through `asked`.
    fn browser(
        answer: &'static str,
        asked: Arc<std::sync::Mutex<HashMap<String, String>>>,
    ) -> impl Fn(String) -> Result<(), crate::SourceError> + Send + Sync {
        move |url| {
            let url = tauri::Url::parse(&url)?;
            let query: HashMap<_, _> = url.query_pairs().into_owned().collect();
            let redirect = format!(
                "{}?state={}&{answer}",
                query["redirect_uri"], query["state"]
            );
            *asked.lock().unwrap() = query;
            tokio::spawn(reqwest::get(redirect));
            Ok(())
        }
    }

    /// A client whose code exchange grants `scopes`.
    fn granting_client(
        scopes: &'static str,
        asked: Arc<std::sync::Mutex<HashMap<String, String>>>,
    ) -> MockChatGptAuthClient {
        let mut client = MockChatGptAuthClient::new();
        client.expect_exchange_code().returning(move |code| {
            assert_eq!("oaiapp_1", code.client_id);
            let nonce = asked.lock().unwrap()["nonce"].clone();
            Ok(SignInGrant {
                tokens: tokens("access", TimeDelta::hours(1)),
                id_token: id_token(&nonce),
                scopes: scopes.split(' ').map(Into::into).collect(),
            })
        });
        client
    }

    #[tokio::test]
    async fn sign_in_new_account_registered_client_and_picked_first_model() {
        // Arrange

        let asked = Arc::default();
        let mut client = granting_client(SCOPES, Arc::clone(&asked));
        client.expect_list_models().returning(|_| {
            Ok(vec![AiModel {
                id: "gpt-6.2-sol".into(),
                name: "GPT-6.2 Sol".into(),
            }])
        });
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;

        // Act

        service
            .sign_in(&browser("code=abc&client_id=oaiapp_1", Arc::clone(&asked)))
            .await
            .unwrap();

        // Assert

        let asked = asked.lock().unwrap().clone();
        assert_eq!(NEW_CLIENT_ID, asked["client_id"]);
        assert_eq!(APP_NAME, asked["agent_name_hint"]);
        assert!(asked["ext_agent_host_id"].starts_with("urn:uuid:"));
        let saved = service.load_account().await.unwrap();
        assert_eq!("oaiapp_1", saved.client_id);
        assert_eq!("access", saved.tokens.unwrap().access_token);
        let settings = service.settings_repository.get_settings().await;
        assert_eq!(
            Some("gpt-6.2-sol".to_string()),
            settings
                .ai_provider_settings(AiProvider::ChatGpt)
                .model_name
        );
    }

    #[tokio::test]
    async fn sign_in_signed_out_account_reused_its_client_id() {
        // Arrange

        let asked = Arc::default();
        let mut client = granting_client(SCOPES, Arc::clone(&asked));
        client.expect_list_models().returning(|_| Ok(Vec::new()));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        account(None)
            .save(&*service.secrets_repository)
            .await
            .unwrap();

        // Act

        service
            .sign_in(&browser("code=abc", Arc::clone(&asked)))
            .await
            .unwrap();

        // Assert

        let asked = asked.lock().unwrap().clone();
        assert_eq!("oaiapp_1", asked["client_id"]);
        assert_eq!("reader@example.com", asked["login_hint"]);
        assert!(!asked.contains_key("agent_name_hint"));
    }

    #[tokio::test]
    async fn sign_in_after_the_code_was_refused_twice_reused_the_client_id_given() {
        // Arrange

        let asked = Arc::default();
        let mut client = MockChatGptAuthClient::new();
        client
            .expect_exchange_code()
            .returning(|_| Err(ChatGptAuthClientError::CodeRefused));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        let browser = browser("code=abc&client_id=oaiapp_1", Arc::clone(&asked));
        service.sign_in(&browser).await.unwrap_err();
        service.sign_in(&browser).await.unwrap_err();

        // Act

        service.sign_in(&browser).await.unwrap_err();

        // Assert

        let asked = asked.lock().unwrap().clone();
        assert_eq!("oaiapp_1", asked["client_id"]);
        assert!(!asked.contains_key("agent_name_hint"));
        assert!(!asked.contains_key("login_hint"));
    }

    #[tokio::test]
    async fn sign_in_plan_not_allowed_returns_plan_declined_and_asks_again_next_time() {
        // Arrange

        let asked = Arc::default();
        let client = granting_client("openid email", Arc::clone(&asked));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        let browser = browser("code=abc&client_id=oaiapp_1", Arc::clone(&asked));

        // Act

        let first = service.sign_in(&browser).await;
        let second = service.sign_in(&browser).await;

        // Assert

        assert!(matches!(
            first,
            Err(ChatGptAuthenticatorError::PlanDeclined)
        ));
        assert!(matches!(
            second,
            Err(ChatGptAuthenticatorError::PlanDeclined)
        ));
        assert_eq!("consent", asked.lock().unwrap()["prompt"]);
        assert!(matches!(
            service.access_token().await,
            Err(ChatGptAuthenticatorError::NotSignedIn)
        ));
    }

    #[tokio::test]
    async fn sign_in_known_account_not_completed_asked_for_any_account_next_time() {
        // Arrange

        let asked = Arc::default();
        let injector = initialize_test_injector(MockChatGptAuthClient::new()).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        account(None)
            .save(&*service.secrets_repository)
            .await
            .unwrap();
        let browser = browser("error=access_denied", Arc::clone(&asked));
        service.sign_in(&browser).await.unwrap_err();

        // Act

        service.sign_in(&browser).await.unwrap_err();

        // Assert

        let asked = asked.lock().unwrap().clone();
        assert_eq!(NEW_CLIENT_ID, asked["client_id"]);
        assert!(!asked.contains_key("login_hint"));
    }

    #[tokio::test]
    async fn sign_in_cancelled_in_browser_returns_denied() {
        // Arrange

        let injector = initialize_test_injector(MockChatGptAuthClient::new()).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;

        // Act

        let actual = service
            .sign_in(&browser("error=access_denied", Arc::default()))
            .await;

        // Assert

        assert!(matches!(actual, Err(ChatGptAuthenticatorError::Denied)));
        assert!(service.load_account().await.is_none());
    }

    #[tokio::test]
    async fn sign_in_cancelled_while_waiting_for_the_browser_ended_without_an_error() {
        // Arrange

        let injector = initialize_test_injector(MockChatGptAuthClient::new()).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        let state = scope.resolve::<ChatGptState>().await;
        let cancel = |_url| {
            let state = Arc::clone(&state);
            tokio::spawn(async move { state.cancel_sign_in() });
            Ok(())
        };

        // Act

        let actual = service.sign_in(&cancel).await;

        // Assert

        assert!(actual.is_ok());
        assert!(service.load_account().await.is_none());
    }

    #[tokio::test]
    async fn sign_in_while_another_waits_ended_the_earlier_one() {
        // Arrange

        let injector = initialize_test_injector(MockChatGptAuthClient::new()).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        let opened = tokio::sync::Notify::new();
        let left_open = |_url| {
            opened.notify_one();
            Ok(())
        };
        let denying = browser("error=access_denied", Arc::default());

        // Act

        let (earlier, later) = tokio::join!(service.sign_in(&left_open), async {
            opened.notified().await;
            service.sign_in(&denying).await
        });

        // Assert

        assert!(earlier.is_ok());
        assert!(matches!(later, Err(ChatGptAuthenticatorError::Denied)));
    }

    #[tokio::test]
    async fn list_models_refused_and_not_renewed_signed_out() {
        // Arrange

        let mut client = MockChatGptAuthClient::new();
        client
            .expect_list_models()
            .returning(|_| Err(ChatGptAuthClientError::SignInEnded));
        client
            .expect_renew()
            .times(1)
            .returning(|_, _| Err(ChatGptAuthClientError::SignInEnded));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        account(Some(tokens("old", TimeDelta::hours(1))))
            .save(&*service.secrets_repository)
            .await
            .unwrap();

        // Act

        let actual = service.list_models().await;

        // Assert

        assert!(actual.is_err());
        assert!(service.load_account().await.unwrap() == account(None));
    }

    #[tokio::test]
    async fn list_models_refused_token_renewed_and_asked_again() {
        // Arrange

        let mut client = MockChatGptAuthClient::new();
        client.expect_list_models().returning(|token| match token {
            "new" => Ok(Vec::new()),
            _ => Err(ChatGptAuthClientError::SignInEnded),
        });
        client
            .expect_renew()
            .returning(|_, _| Ok(tokens("new", TimeDelta::hours(1))));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        account(Some(tokens("old", TimeDelta::hours(1))))
            .save(&*service.secrets_repository)
            .await
            .unwrap();

        // Act

        let actual = service.list_models().await;

        // Assert

        assert_eq!(Vec::<AiModel>::new(), actual.unwrap());
        assert!(service.load_account().await.unwrap().tokens.is_some());
    }

    #[tokio::test]
    async fn access_token_expiring_asked_twice_at_once_renewed_once() {
        // Arrange

        let mut client = MockChatGptAuthClient::new();
        client
            .expect_renew()
            .with(eq("oaiapp_1"), eq("old-refresh"))
            .times(1)
            .returning(|_, _| Ok(tokens("new", TimeDelta::hours(1))));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        account(Some(tokens("old", TimeDelta::minutes(1))))
            .save(&*service.secrets_repository)
            .await
            .unwrap();

        // Act

        let (first, second) = tokio::join!(service.access_token(), service.access_token());

        // Assert

        assert_eq!("new", first.unwrap());
        assert_eq!("new", second.unwrap());
        let saved = service.load_account().await.unwrap().tokens.unwrap();
        assert_eq!("new-refresh", saved.refresh_token);
    }

    #[tokio::test]
    async fn access_token_openai_unreachable_kept_sign_in() {
        // Arrange

        let mut client = MockChatGptAuthClient::new();
        client
            .expect_renew()
            .returning(|_, _| Err(ChatGptAuthClientError::Unreachable("offline".into())));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        account(Some(tokens("old", TimeDelta::zero())))
            .save(&*service.secrets_repository)
            .await
            .unwrap();

        // Act

        let actual = service.access_token().await;

        // Assert

        assert!(actual.is_err());
        assert!(service.load_account().await.unwrap().tokens.is_some());
    }

    #[tokio::test]
    async fn access_token_sign_in_ended_signed_out() {
        // Arrange

        let mut client = MockChatGptAuthClient::new();
        client
            .expect_renew()
            .returning(|_, _| Err(ChatGptAuthClientError::SignInEnded));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        account(Some(tokens("old", TimeDelta::zero())))
            .save(&*service.secrets_repository)
            .await
            .unwrap();

        // Act

        let actual = service.access_token().await;

        // Assert

        assert!(matches!(
            actual,
            Err(ChatGptAuthenticatorError::Client(
                ChatGptAuthClientError::SignInEnded
            ))
        ));
        assert!(service.load_account().await.unwrap() == account(None));
    }

    #[tokio::test]
    async fn sign_out_openai_unreachable_signed_out_here_and_returns_unconfirmed() {
        // Arrange

        let mut client = MockChatGptAuthClient::new();
        client
            .expect_revoke()
            .returning(|_, _| Err(ChatGptAuthClientError::Unreachable("offline".into())));
        let injector = initialize_test_injector(client).await;
        let scope = injector.start_scope();
        let service = scope.resolve::<DefaultChatGptAuthenticator>().await;
        account(Some(tokens("old", TimeDelta::hours(1))))
            .save(&*service.secrets_repository)
            .await
            .unwrap();

        // Act

        let actual = service.sign_out().await;

        // Assert

        assert!(matches!(
            actual,
            Err(ChatGptAuthenticatorError::SignOutUnconfirmed(_))
        ));
        assert!(service.load_account().await.is_none());
    }

    #[test]
    fn read_id_token_nonce_of_another_sign_in_returns_error() {
        // Arrange

        let token = id_token("other");

        // Act

        let actual = read_id_token(&token, "oaiapp_1", "expected");

        // Assert

        assert!(actual.is_err());
    }
}
