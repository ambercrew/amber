use std::{sync::Arc, time::Duration};

use crate::backend::{
    clients::amber_backend_client::{AmberBackendClient, AmberBackendClientError},
    dto::backend_dto::{
        GoogleSignInDto, ProblemDetails, SignInDto, SignInResponseDto, SignUpDto,
        UpdatePasswordDto, UpdateUserInformationDto, UserInformationDto, VerifyEmailDto,
    },
    dto::sign_up_request_dto::SignUpRequestDto,
};
use crate::generated_code::{ChangeBatch, PullResponse, PushResponse};
use crate::infrastructure::clients::auth_middleware::{self, AuthMiddleware};
use crate::infrastructure::clients::backend_retry_strategy::BackendRetryStrategy;
use crate::secrets::repositories::secrets_repository::SecretsRepository;
use async_trait::async_trait;
use prost::Message;
use reqwest::{
    Response, StatusCode, Url,
    header::{CONTENT_TYPE, HeaderMap, HeaderValue},
};
use reqwest_middleware::{ClientBuilder, ClientWithMiddleware, Middleware, RequestBuilder};
use reqwest_retry::{RetryError, RetryTransientMiddleware, policies::ExponentialBackoff};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const READ_TIMEOUT: Duration = Duration::from_secs(30);

const PROTOBUF_CONTENT_TYPE: &str = "application/x-protobuf";

/// Tells the backend this client refreshes; without it, signing in is refused with a 426.
const SUPPORTS_REFRESH_TOKENS_HEADER: &str = "X-Supports-Refresh-Tokens";

pub struct AmberBackendHttpClient {
    backend_url: Url,
    /// Signs requests in through `auth`, for a signed-in user's requests that are safe to repeat.
    authorized: ClientWithMiddleware,
    /// Like `authorized`, but retries only a request that never reached the server, for those whose
    /// repeat could fail after the first did its work (e.g. a password change ends the session).
    authorized_once: ClientWithMiddleware,
    /// For the endpoints that sign in, so a rejected password doesn't end the stored session. Retries
    /// like `authorized_once`, as a repeated sign-up finds its own account.
    anonymous: ClientWithMiddleware,
    auth: Arc<AuthMiddleware>,
}

impl AmberBackendHttpClient {
    pub async fn new(
        backend_url: Url,
        secrets_repository: Arc<dyn SecretsRepository>,
    ) -> Result<Self, String> {
        let mut default_headers = HeaderMap::new();
        default_headers.insert(
            SUPPORTS_REFRESH_TOKENS_HEADER,
            HeaderValue::from_static("true"),
        );

        // Bounds a stalled connection, which otherwise holds a sync until the OS gives up; idle time
        // between reads rather than a total, so a large pull on a slow link still completes.
        let reqwest_client = reqwest::Client::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            .read_timeout(READ_TIMEOUT)
            .default_headers(default_headers)
            .build()
            .map_err(|err| err.to_string())?;

        let retry_policy = ExponentialBackoff::builder()
            .retry_bounds(Duration::from_secs(2), Duration::from_secs(30))
            .build_with_max_retries(3);
        let retry: Arc<dyn Middleware> =
            Arc::new(RetryTransientMiddleware::new_with_policy_and_strategy(
                retry_policy,
                BackendRetryStrategy { repeatable: true },
            ));
        let retry_once: Arc<dyn Middleware> =
            Arc::new(RetryTransientMiddleware::new_with_policy_and_strategy(
                retry_policy,
                BackendRetryStrategy { repeatable: false },
            ));

        let session_client = auth_middleware::session_client(reqwest_client.clone());
        let auth = Arc::new(
            AuthMiddleware::load(backend_url.clone(), session_client, secrets_repository).await,
        );

        // Auth runs outermost, so transient retries happen within one signed attempt.
        let authorized = ClientBuilder::new(reqwest_client.clone())
            .with_arc(auth.clone())
            .with_arc(retry)
            .build();
        let authorized_once = ClientBuilder::new(reqwest_client.clone())
            .with_arc(auth.clone())
            .with_arc(retry_once.clone())
            .build();
        let anonymous = ClientBuilder::new(reqwest_client)
            .with_arc(retry_once)
            .build();

        Ok(Self {
            backend_url,
            authorized,
            authorized_once,
            anonymous,
            auth,
        })
    }

    fn url(&self, path: &str) -> Url {
        self.backend_url.join(path).unwrap()
    }

    /// Saves the tokens of a response every re-authenticating endpoint answers with.
    async fn handle_sign_in_response(
        &self,
        response: Response,
        replaces_session: bool,
    ) -> Result<UserInformationDto, AmberBackendClientError> {
        let dto = response
            .json::<SignInResponseDto>()
            .await
            .map_err(|err| AmberBackendClientError::Deserialization(Box::new(err)))?;
        self.auth.save_sign_in(dto, replaces_session).await
    }
}

#[async_trait]
impl AmberBackendClient for AmberBackendHttpClient {
    async fn sign_in(
        &self,
        username: String,
        password: String,
    ) -> Result<UserInformationDto, AmberBackendClientError> {
        let dto = SignInDto { username, password };

        log::info!("Signing-in...");
        let request = self
            .anonymous
            .post(self.url("/api/v1/auth/sign-in"))
            .json(&dto);

        let response = match send(request).await {
            Err(AmberBackendClientError::Unauthorized) => {
                Err(AmberBackendClientError::InvalidCredentials)
            }
            other => other,
        }?;

        self.handle_sign_in_response(response, true).await
    }

    async fn sign_in_with_google(
        &self,
        id_token: String,
    ) -> Result<UserInformationDto, AmberBackendClientError> {
        let dto = GoogleSignInDto { id_token };

        log::info!("Signing-in with Google...");
        let request = self
            .anonymous
            .post(self.url("/api/v1/auth/google-sign-in"))
            .json(&dto);

        let response = send(request).await?;
        self.handle_sign_in_response(response, true).await
    }

    async fn sign_up(
        &self,
        request: SignUpRequestDto,
    ) -> Result<UserInformationDto, AmberBackendClientError> {
        let dto = SignUpDto {
            first_name: request.first_name,
            last_name: request.last_name,
            email: request.email,
            password: request.password,
            username: request.username,
        };

        log::info!("Signing-up...");
        let request = self
            .anonymous
            .post(self.url("/api/v1/auth/sign-up"))
            .json(&dto);

        let response = send(request).await?;
        self.handle_sign_in_response(response, true).await
    }

    async fn sign_out(&self) -> Result<(), AmberBackendClientError> {
        log::info!("Signing-out...");
        let request = self.authorized_once.post(self.url("/api/v1/auth/sign-out"));

        match send(request).await {
            Ok(_) => self.auth.clear().await,
            // The server already rejects the token, so nothing is left to revoke. Cleared here too, as
            // the middleware keeps tokens that another request replaced meanwhile.
            Err(AmberBackendClientError::Unauthorized) => self.auth.clear().await,
            Err(err) => Err(err),
        }
    }

    async fn verify_user_email(
        &self,
        verification_code: String,
    ) -> Result<(), AmberBackendClientError> {
        log::info!("Verifying email with code '{verification_code}'");

        let dto = VerifyEmailDto {
            email_verification_code: verification_code,
        };
        let request = self
            .authorized_once
            .post(self.url("/api/v1/auth/verify-email"))
            .json(&dto);

        let response = send(request).await?;
        self.handle_sign_in_response(response, false).await?;

        Ok(())
    }

    async fn resend_email_verification_code(&self) -> Result<(), AmberBackendClientError> {
        let request = self
            .authorized_once
            .post(self.url("/api/v1/auth/resend-verification"));
        send(request).await?;
        Ok(())
    }

    async fn get_user_information(&self) -> Result<UserInformationDto, AmberBackendClientError> {
        let response = send(self.authorized.get(self.url("/api/v1/user"))).await?;
        response
            .json::<UserInformationDto>()
            .await
            .map_err(|err| AmberBackendClientError::Deserialization(Box::new(err)))
    }

    fn is_signed_in(&self) -> Result<bool, AmberBackendClientError> {
        self.auth.is_signed_in()
    }

    async fn update_user_information(
        &self,
        first_name: Option<String>,
        last_name: Option<String>,
    ) -> Result<(), AmberBackendClientError> {
        let dto = UpdateUserInformationDto {
            first_name,
            last_name,
        };

        log::info!("Updating user information...");
        send(self.authorized.patch(self.url("/api/v1/user")).json(&dto)).await?;

        Ok(())
    }

    async fn delete_user(&self) -> Result<(), AmberBackendClientError> {
        log::info!("Deleting user email.");

        send(self.authorized_once.delete(self.url("/api/v1/user"))).await?;
        self.auth.clear().await?;

        Ok(())
    }

    async fn update_password(&self, dto: UpdatePasswordDto) -> Result<(), AmberBackendClientError> {
        log::info!("Updating user password.");

        // The backend revokes every session, this one included, and answers with a new one.
        let request = self
            .authorized_once
            .post(self.url("/api/v1/auth/update-password"))
            .json(&dto);

        let response = send(request).await?;
        self.handle_sign_in_response(response, false).await?;

        Ok(())
    }

    async fn push_changes(
        &self,
        batch: &ChangeBatch,
    ) -> Result<Option<PushResponse>, AmberBackendClientError> {
        let body = batch.encode_to_vec();
        log::info!(
            "Pushing {} local change(s), {} bytes ({:.1} MB)...",
            batch.cells.len(),
            body.len(),
            body.len() as f64 / 1_000_000.0
        );

        let request = self
            .authorized
            .post(self.url("/api/v1/sync/push"))
            .header(
                CONTENT_TYPE,
                HeaderValue::from_static(PROTOBUF_CONTENT_TYPE),
            )
            .body(body);
        let bytes = send(request)
            .await?
            .bytes()
            .await
            .map_err(|err| AmberBackendClientError::Unknown(Box::new(err)))?;

        // An older backend answers with an empty body.
        if bytes.is_empty() {
            return Ok(None);
        }
        PushResponse::decode(bytes)
            .map(Some)
            .map_err(|err| AmberBackendClientError::Deserialization(Box::new(err)))
    }

    async fn pull_changes(
        &self,
        since_server_seq: Option<i64>,
    ) -> Result<PullResponse, AmberBackendClientError> {
        let since_server_seq = since_server_seq.unwrap_or(0);
        log::info!("Pulling changes since server seq {since_server_seq}...");

        let request = self
            .authorized
            .get(self.url("/api/v1/sync/pull"))
            .query(&[("sinceServerSeq", since_server_seq)]);
        let bytes = send(request)
            .await?
            .bytes()
            .await
            .map_err(|err| AmberBackendClientError::Unknown(Box::new(err)))?;

        PullResponse::decode(bytes)
            .map_err(|err| AmberBackendClientError::Deserialization(Box::new(err)))
    }
}

async fn send(request: RequestBuilder) -> Result<Response, AmberBackendClientError> {
    ensure_success_response(request.send().await).await
}

/// Turns a send error or a non-200 status into an error, with the problem details
/// parsed from a 400.
pub(crate) async fn ensure_success_response(
    response: Result<Response, reqwest_middleware::Error>,
) -> Result<Response, AmberBackendClientError> {
    let response = response.map_err(send_error)?;

    #[cfg(debug_assertions)]
    log::info!("Response Status {}", response.status());

    #[cfg(debug_assertions)]
    log::info!("{response:#?}");

    match response.status() {
        status if status.is_success() => Ok(response),
        StatusCode::UNAUTHORIZED => Err(AmberBackendClientError::Unauthorized),
        StatusCode::BAD_REQUEST => match response.json::<ProblemDetails>().await {
            Ok(problem_details) => Err(AmberBackendClientError::BadRequest(problem_details.detail)),
            Err(err) => Err(AmberBackendClientError::Deserialization(Box::new(err))),
        },
        StatusCode::INSUFFICIENT_STORAGE => match response.json::<ProblemDetails>().await {
            Ok(problem_details) => Err(AmberBackendClientError::InsufficientStorage(
                problem_details.detail,
            )),
            Err(err) => Err(AmberBackendClientError::Deserialization(Box::new(err))),
        },
        _ => Err(unexpected_response(response).await),
    }
}

/// Classifies a failed send, passing on an error `AuthMiddleware` raised (e.g. its refresh's).
fn send_error(err: reqwest_middleware::Error) -> AmberBackendClientError {
    let err = match err {
        reqwest_middleware::Error::Middleware(err) => {
            match err.downcast::<AmberBackendClientError>() {
                Ok(err) => return err,
                Err(err) => reqwest_middleware::Error::Middleware(err),
            }
        }
        err => err,
    };

    // reqwest_retry wraps the final error as `Middleware(anyhow<RetryError>)`, so unwrap
    // through `RetryError` to reach the `reqwest::Error`.
    let inner = match &err {
        reqwest_middleware::Error::Reqwest(_) => Some(&err),
        reqwest_middleware::Error::Middleware(e) => {
            e.downcast_ref::<RetryError>()
                .map(|retry_err| match retry_err {
                    RetryError::WithRetries { err, .. } => err,
                    RetryError::Error(err) => err,
                })
        }
    };

    if inner.is_some_and(|e| e.is_connect()) {
        AmberBackendClientError::Connect
    } else if inner.is_some_and(|e| e.is_timeout()) {
        AmberBackendClientError::Timeout
    } else {
        AmberBackendClientError::Unknown(Box::new(err))
    }
}

/// Longest raw body kept in an error, so an HTML error page can't flood the UI.
const MAX_RAW_BODY_CHARS: usize = 300;

/// Describes an unexpected response by the server's problem details, falling back to its raw body.
async fn unexpected_response(response: Response) -> AmberBackendClientError {
    let status = response.status();
    let body = response.text().await.unwrap_or_default();
    let detail = problem_details_message(&body)
        .or_else(|| {
            let raw = body.trim();
            (!raw.is_empty()).then(|| raw.chars().take(MAX_RAW_BODY_CHARS).collect())
        })
        .unwrap_or_else(|| status.canonical_reason().unwrap_or("no details").to_owned());

    log::error!("Unexpected backend response {status}: {body}");
    AmberBackendClientError::UnexpectedResponse {
        status: status.as_u16(),
        detail,
    }
}

/// ASP.NET fills `detail` for handled errors but only `title` for unhandled ones.
fn problem_details_message(body: &str) -> Option<String> {
    let json: serde_json::Value = serde_json::from_str(body).ok()?;
    ["detail", "title"]
        .iter()
        .find_map(|key| json.get(key)?.as_str().filter(|s| !s.is_empty()))
        .map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn problem_details_message_with_detail_returns_detail() {
        // Arrange

        let body = r#"{"title":"Bad Request","detail":"Batch is too large","status":400}"#;

        // Act

        let actual = problem_details_message(body);

        // Assert

        assert_eq!(Some("Batch is too large".to_owned()), actual);
    }

    #[test]
    fn problem_details_message_without_detail_returns_title() {
        // Arrange

        let body = r#"{"title":"An error occurred while processing your request.","status":500}"#;

        // Act

        let actual = problem_details_message(body);

        // Assert

        assert_eq!(
            Some("An error occurred while processing your request.".to_owned()),
            actual
        );
    }

    #[test]
    fn problem_details_message_non_json_body_returns_none() {
        // Arrange

        let body = "<html>Bad Gateway</html>";

        // Act

        let actual = problem_details_message(body);

        // Assert

        assert_eq!(None, actual);
    }
}
