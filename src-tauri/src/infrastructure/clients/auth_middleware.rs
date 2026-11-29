use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use async_trait::async_trait;
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use reqwest::{
    Request, Response, StatusCode, Url,
    header::{AUTHORIZATION, HeaderValue},
};
use reqwest_middleware::{ClientBuilder, ClientWithMiddleware, Middleware, Next};
use reqwest_retry::{
    RetryTransientMiddleware, Retryable, RetryableStrategy, default_on_request_failure,
    default_on_request_success, policies::ExponentialBackoff,
};
use tauri::http::Extensions;

use crate::backend::{
    clients::amber_backend_client::AmberBackendClientError,
    dto::backend_dto::{RefreshSessionDto, SignInResponseDto, UserInformationDto},
};
use crate::infrastructure::clients::amber_backend_http_client::ensure_success_response;
use crate::secrets::repositories::secrets_repository::SecretsRepository;

const AUTH_TOKEN_SECRET_KEY: &str = "backend-auth-token";
const REFRESH_TOKEN_SECRET_KEY: &str = "backend-refresh-token";

const REFRESH_PATH: &str = "/api/v1/auth/refresh";

/// Refreshes this long before the access token expires, so no request (or long upload) starts with
/// a token about to lapse.
const REFRESH_MARGIN_SECS: i64 = 60;

/// How long retries of a refresh may start after its first attempt. With `SESSION_REQUEST_TIMEOUT`,
/// the last one lands well inside the backend's 1-minute grace for retrying a rotation.
const SESSION_RETRY_DURATION: Duration = Duration::from_secs(25);
const SESSION_REQUEST_TIMEOUT: Duration = Duration::from_secs(10);

/// The client for the session endpoints, which retries only within the backend's retry grace.
pub fn session_client(reqwest_client: reqwest::Client) -> ClientWithMiddleware {
    let policy = ExponentialBackoff::builder()
        .retry_bounds(Duration::from_secs(1), Duration::from_secs(5))
        .build_with_total_retry_duration(SESSION_RETRY_DURATION);
    ClientBuilder::new(reqwest_client)
        .with(RetryTransientMiddleware::new_with_policy_and_strategy(
            policy,
            SessionRetryStrategy,
        ))
        .build()
}

/// Also retries a 409, which the backend answers when another refresh of the token won the race.
struct SessionRetryStrategy;

impl RetryableStrategy for SessionRetryStrategy {
    fn handle(&self, res: &Result<Response, reqwest_middleware::Error>) -> Option<Retryable> {
        match res {
            Ok(response) if response.status() == StatusCode::CONFLICT => Some(Retryable::Transient),
            Ok(response) => default_on_request_success(response),
            // A connection that never opened can't have rotated the token, so failing at once is
            // safe, and spares an offline request the whole retry window.
            Err(reqwest_middleware::Error::Reqwest(err)) if err.is_connect() => {
                Some(Retryable::Fatal)
            }
            Err(err) => default_on_request_failure(err),
        }
    }
}

#[derive(Clone, Default)]
struct Tokens {
    access: Option<String>,
    refresh: Option<String>,
    /// When to refresh `access`, on the monotonic clock from its arrival, so a device clock running
    /// fast can't make each fresh token look expired. `None` for one loaded from disk.
    refresh_at: Option<Instant>,
}

/// Signs each request with the access token, keeping it fresh and refreshing once on a 401. Owns
/// the backend tokens, which it rotates one request at a time and persists.
pub struct AuthMiddleware {
    backend_url: Url,
    /// Retries only briefly: a refresh retried after the backend's grace period counts as reuse.
    session_client: ClientWithMiddleware,
    secrets_repository: Arc<dyn SecretsRepository>,
    tokens: Mutex<Tokens>,
    /// Serializes refreshes, since the backend revokes a session whose refresh token is used twice,
    /// and every other token change, so a refresh ending late can't undo a sign-in saved meanwhile.
    write_lock: tokio::sync::Mutex<()>,
}

impl AuthMiddleware {
    pub async fn load(
        backend_url: Url,
        session_client: ClientWithMiddleware,
        secrets_repository: Arc<dyn SecretsRepository>,
    ) -> Self {
        let tokens = Tokens {
            access: load_secret(&*secrets_repository, AUTH_TOKEN_SECRET_KEY).await,
            refresh: load_secret(&*secrets_repository, REFRESH_TOKEN_SECRET_KEY).await,
            refresh_at: None,
        };
        if tokens.access.is_none() {
            log::info!("The application was not able to load a stored authentication token.")
        }

        Self {
            backend_url,
            session_client,
            secrets_repository,
            tokens: Mutex::new(tokens),
            write_lock: tokio::sync::Mutex::new(()),
        }
    }

    pub fn is_signed_in(&self) -> Result<bool, AmberBackendClientError> {
        match self.tokens.lock() {
            Ok(tokens) => Ok(tokens.access.is_some()),
            Err(err) => {
                log::error!("Auth token mutex poisoned: {:?}", err);
                Err(AmberBackendClientError::CannotLoadStoredAuthenticationToken)
            }
        }
    }

    /// Saves a sign-in response's tokens and returns its user. A missing refresh token clears the
    /// stored one only when `replaces_session` (a new sign-in), not e.g. on verifying the email.
    pub async fn save_sign_in(
        &self,
        dto: SignInResponseDto,
        replaces_session: bool,
    ) -> Result<UserInformationDto, AmberBackendClientError> {
        let _guard = self.write_lock.lock().await;
        self.save_sign_in_locked(dto, replaces_session).await
    }

    async fn save_sign_in_locked(
        &self,
        dto: SignInResponseDto,
        replaces_session: bool,
    ) -> Result<UserInformationDto, AmberBackendClientError> {
        let refresh_token =
            (dto.refresh_token.is_some() || replaces_session).then_some(dto.refresh_token);
        self.save_tokens(Some(dto.token), refresh_token).await?;

        Ok(dto.user)
    }

    /// Discards both tokens, e.g. after sign-out or account deletion.
    pub async fn clear(&self) -> Result<(), AmberBackendClientError> {
        let _guard = self.write_lock.lock().await;
        self.clear_locked().await
    }

    /// Clears the tokens only if the access token is still `used_token`, so a 401 to a request
    /// sent before a new sign-in doesn't sign the user out of it.
    async fn clear_if_current(
        &self,
        used_token: Option<&str>,
    ) -> Result<(), AmberBackendClientError> {
        let _guard = self.write_lock.lock().await;
        if self.tokens().access.as_deref() != used_token {
            return Ok(());
        }
        self.clear_locked().await
    }

    async fn clear_locked(&self) -> Result<(), AmberBackendClientError> {
        self.save_tokens(None, Some(None)).await
    }

    fn tokens(&self) -> Tokens {
        self.tokens.lock().unwrap().clone()
    }

    /// Refreshes an access token that's about to expire. A failure is left to the request itself
    /// to report, through its 401.
    async fn prepare(&self) {
        let Tokens {
            access: Some(token),
            refresh: Some(_),
            refresh_at,
        } = self.tokens()
        else {
            return;
        };

        let due = match refresh_at {
            Some(at) => Instant::now() >= at,
            None => expires_within(&token, chrono::Utc::now().timestamp(), REFRESH_MARGIN_SECS),
        };
        if due && let Err(err) = self.refresh(Some(&token)).await {
            log::warn!("Failed to refresh the access token ahead of time: {err}");
        }
    }

    /// Swaps the refresh token for new tokens, unless another request already refreshed
    /// `used_token`. A rejected refresh token means the session ended, so every token is cleared.
    async fn refresh(&self, used_token: Option<&str>) -> Result<(), AmberBackendClientError> {
        let _guard = self.write_lock.lock().await;

        let tokens = self.tokens();
        if tokens.access.as_deref() != used_token {
            return Ok(());
        }
        let Some(refresh_token) = tokens.refresh else {
            return Err(AmberBackendClientError::Unauthorized);
        };

        log::info!("Refreshing the access token...");
        let request = self
            .session_client
            .post(self.url(REFRESH_PATH))
            .timeout(SESSION_REQUEST_TIMEOUT)
            .json(&RefreshSessionDto { refresh_token });
        let response = match ensure_success_response(request.send().await).await {
            Ok(response) => response
                .json::<SignInResponseDto>()
                .await
                .map_err(|err| AmberBackendClientError::Deserialization(Box::new(err))),
            Err(err) => Err(err),
        };

        match response {
            Ok(dto) => self.save_sign_in_locked(dto, true).await.map(|_| ()),
            Err(AmberBackendClientError::Unauthorized) => {
                self.clear_locked().await?;
                Err(AmberBackendClientError::Unauthorized)
            }
            Err(err) => Err(err),
        }
    }

    /// Replaces the access token, and the refresh token unless `None`, in memory first and then in
    /// one write, under `write_lock`, so a failed save can't bring back a rotated refresh token the backend would reject.
    async fn save_tokens(
        &self,
        access: Option<String>,
        refresh: Option<Option<String>>,
    ) -> Result<(), AmberBackendClientError> {
        let stored_access = access.clone().unwrap_or_default();
        let stored_refresh = refresh
            .as_ref()
            .map(|token| token.clone().unwrap_or_default());
        {
            let mut tokens = self.tokens.lock().unwrap();
            tokens.refresh_at = access.as_deref().and_then(|access| {
                // A token reissued for the session (verify-email) keeps its predecessor's issue time and expiry.
                match tokens.access.as_deref() {
                    Some(current) if same_issue_time(current, access) => tokens.refresh_at,
                    _ => refresh_instant(access),
                }
            });
            tokens.access = access;
            if let Some(refresh) = refresh {
                tokens.refresh = refresh;
            }
        }

        let mut entries = vec![(AUTH_TOKEN_SECRET_KEY, stored_access.as_str())];
        if let Some(stored) = &stored_refresh {
            entries.push((REFRESH_TOKEN_SECRET_KEY, stored.as_str()));
        }

        self.secrets_repository
            .set_secrets(&entries)
            .await
            .map_err(|err| AmberBackendClientError::CannotSaveAuthenticationToken(Box::new(err)))
    }

    fn url(&self, path: &str) -> Url {
        self.backend_url.join(path).unwrap()
    }
}

#[async_trait]
impl Middleware for AuthMiddleware {
    async fn handle(
        &self,
        request: Request,
        extensions: &mut Extensions,
        next: Next<'_>,
    ) -> reqwest_middleware::Result<Response> {
        self.prepare().await;

        let token = self.tokens().access;
        // Buffered bodies (JSON, bytes) clone; a streamed one would just keep its 401.
        let retry = request.try_clone();
        let response = next
            .clone()
            .run(with_bearer(request, token.as_deref()), extensions)
            .await?;

        let (response, token) = match retry {
            Some(retry)
                if response.status() == StatusCode::UNAUTHORIZED
                    && self.tokens().refresh.is_some() =>
            {
                match self.refresh(token.as_deref()).await {
                    Ok(()) => {
                        let token = self.tokens().access;
                        let response = next
                            .run(with_bearer(retry, token.as_deref()), extensions)
                            .await?;
                        (response, token)
                    }
                    // The session ended, so the 401 stands.
                    Err(AmberBackendClientError::Unauthorized) => (response, token),
                    Err(err) => return Err(reqwest_middleware::Error::middleware(err)),
                }
            }
            _ => (response, token),
        };

        if response.status() == StatusCode::UNAUTHORIZED {
            self.clear_if_current(token.as_deref())
                .await
                .map_err(reqwest_middleware::Error::middleware)?;
        }
        Ok(response)
    }
}

fn with_bearer(mut request: Request, token: Option<&str>) -> Request {
    if let Some(mut value) = token.and_then(|t| HeaderValue::from_str(&format!("Bearer {t}")).ok())
    {
        value.set_sensitive(true);
        request.headers_mut().insert(AUTHORIZATION, value);
    }
    request
}

async fn load_secret(secrets_repository: &dyn SecretsRepository, key: &str) -> Option<String> {
    secrets_repository
        .get_secret(key)
        .await
        .filter(|token| !token.is_empty())
}

/// A JWT's claims, read without verifying it: only to decide when to refresh.
fn token_claims(token: &str) -> Option<serde_json::Value> {
    let payload = URL_SAFE_NO_PAD.decode(token.split('.').nth(1)?).ok()?;
    serde_json::from_slice(&payload).ok()
}

fn token_expiry(claims: &serde_json::Value) -> Option<i64> {
    claims.get("exp")?.as_i64()
}

/// The standard `iat`, or the backend's `issued_at` (an RFC 3339 time), in seconds.
fn token_issued_at(claims: &serde_json::Value) -> Option<i64> {
    claims.get("iat").and_then(|iat| iat.as_i64()).or_else(|| {
        let issued_at = claims.get("issued_at")?.as_str()?;
        Some(
            chrono::DateTime::parse_from_rfc3339(issued_at)
                .ok()?
                .timestamp(),
        )
    })
}

/// False for a token whose expiry can't be read, leaving a 401 to trigger the refresh instead.
fn expires_within(token: &str, now: i64, margin_secs: i64) -> bool {
    token_claims(token)
        .and_then(|claims| token_expiry(&claims))
        .is_some_and(|exp| exp - now <= margin_secs)
}

fn same_issue_time(a: &str, b: &str) -> bool {
    let issued_at = |token| token_claims(token).and_then(|claims| token_issued_at(&claims));
    issued_at(a).is_some_and(|a| Some(a) == issued_at(b))
}

/// When to refresh a token received just now: its lifetime (`exp - iat`) less the margin, from now.
fn refresh_instant(token: &str) -> Option<Instant> {
    let claims = token_claims(token)?;
    let lifetime = token_expiry(&claims)? - token_issued_at(&claims)?;
    let secs = u64::try_from(lifetime - REFRESH_MARGIN_SECS).unwrap_or(0);
    Instant::now().checked_add(Duration::from_secs(secs))
}

#[cfg(test)]
mod tests;
