use std::sync::atomic::{AtomicUsize, Ordering};

use reqwest_middleware::ClientBuilder;
use uuid::Uuid;

use crate::{
    infrastructure::{
        repositories::disk::disk_secrets_repository::DiskSecretsRepository,
        value_objects::app_data_directory::AppDataDirectory,
    },
    test_utils::create_temp_directory,
};

use super::*;

const NEW_ACCESS: &str = "new-access";

/// Stands in for the backend: the refresh endpoint answers `session_status` (a new session on 200),
/// and any other endpoint accepts only the new access token.
#[derive(Clone)]
struct FakeBackend {
    session_status: StatusCode,
    session_calls: Arc<AtomicUsize>,
}

#[async_trait]
impl Middleware for FakeBackend {
    async fn handle(
        &self,
        request: Request,
        _extensions: &mut Extensions,
        _next: Next<'_>,
    ) -> reqwest_middleware::Result<Response> {
        let path = request.url().path();
        let (status, body) = if path == REFRESH_PATH {
            self.session_calls.fetch_add(1, Ordering::SeqCst);
            let body = (self.session_status == StatusCode::OK)
                .then(|| serde_json::to_string(&new_session()).unwrap());
            (self.session_status, body.unwrap_or_default())
        } else {
            let bearer = request.headers().get(AUTHORIZATION);
            let accepted = bearer.is_some_and(|value| value == &format!("Bearer {NEW_ACCESS}"));
            let status = if accepted {
                StatusCode::OK
            } else {
                StatusCode::UNAUTHORIZED
            };
            (status, String::new())
        };

        let response = tauri::http::Response::builder()
            .status(status)
            .body(body)
            .unwrap();
        Ok(Response::from(response))
    }
}

fn new_session() -> SignInResponseDto {
    SignInResponseDto {
        user: UserInformationDto {
            id: Uuid::nil(),
            username: "user".to_owned(),
            first_name: "First".to_owned(),
            last_name: "Last".to_owned(),
            email: "user@example.com".to_owned(),
            is_email_verified: true,
        },
        token: NEW_ACCESS.to_owned(),
        refresh_token: Some("new-refresh".to_owned()),
    }
}

fn jwt_with_payload(payload: &str) -> String {
    format!("header.{}.signature", URL_SAFE_NO_PAD.encode(payload))
}

struct Setup {
    auth: Arc<AuthMiddleware>,
    /// Sends through `auth` to the fake backend.
    client: ClientWithMiddleware,
    session_calls: Arc<AtomicUsize>,
    secrets: Arc<DiskSecretsRepository>,
}

/// A middleware whose stored tokens are `access_token` and `refresh_token`.
async fn create_auth(
    access_token: &str,
    refresh_token: Option<&str>,
    session_status: StatusCode,
) -> Setup {
    let dir = AppDataDirectory::new(create_temp_directory().await);
    let secrets = Arc::new(DiskSecretsRepository::new(&dir));
    let mut entries = vec![(AUTH_TOKEN_SECRET_KEY, access_token)];
    if let Some(refresh_token) = refresh_token {
        entries.push((REFRESH_TOKEN_SECRET_KEY, refresh_token));
    }
    secrets.set_secrets(&entries).await.unwrap();

    let session_calls = Arc::new(AtomicUsize::new(0));
    let backend = FakeBackend {
        session_status,
        session_calls: session_calls.clone(),
    };
    let session_client = ClientBuilder::new(reqwest::Client::new())
        .with(backend.clone())
        .build();
    let url = Url::parse("http://backend.test/").unwrap();
    let auth = Arc::new(AuthMiddleware::load(url, session_client, secrets.clone()).await);
    let client = ClientBuilder::new(reqwest::Client::new())
        .with_arc(auth.clone())
        .with(backend)
        .build();

    Setup {
        auth,
        client,
        session_calls,
        secrets,
    }
}

async fn get_user(client: &ClientWithMiddleware) -> reqwest_middleware::Result<Response> {
    client.get("http://backend.test/api/v1/user").send().await
}

#[tokio::test]
async fn handle_rejected_token_refreshes_and_retries() {
    // Arrange

    let setup = create_auth("old", Some("refresh"), StatusCode::OK).await;

    // Act

    let actual = get_user(&setup.client).await.unwrap();

    // Assert

    assert_eq!(StatusCode::OK, actual.status());
    assert_eq!(1, setup.session_calls.load(Ordering::SeqCst));
}

#[tokio::test]
async fn handle_rejected_token_with_ended_session_clears_tokens() {
    // Arrange

    let setup = create_auth("old", Some("refresh"), StatusCode::UNAUTHORIZED).await;

    // Act

    let actual = get_user(&setup.client).await.unwrap();

    // Assert

    assert_eq!(StatusCode::UNAUTHORIZED, actual.status());
    assert!(!setup.auth.is_signed_in().unwrap());
}

#[tokio::test]
async fn handle_refresh_failing_returns_its_error_and_keeps_tokens() {
    // Arrange

    let setup = create_auth("old", Some("refresh"), StatusCode::SERVICE_UNAVAILABLE).await;

    // Act

    let actual = ensure_success_response(get_user(&setup.client).await).await;

    // Assert

    assert!(matches!(
        actual,
        Err(AmberBackendClientError::UnexpectedResponse { status: 503, .. })
    ));
    assert_eq!(Some("old".to_owned()), setup.auth.tokens().access);
}

#[tokio::test]
async fn prepare_expiring_token_saves_rotated_tokens() {
    // Arrange

    let token = jwt_with_payload(r#"{"exp":0}"#);
    let setup = create_auth(&token, Some("refresh"), StatusCode::OK).await;

    // Act

    setup.auth.prepare().await;

    // Assert

    assert_eq!(1, setup.session_calls.load(Ordering::SeqCst));
    assert_eq!(Some(NEW_ACCESS.to_owned()), setup.auth.tokens().access);
    assert_eq!(
        Some("new-refresh".to_owned()),
        setup.secrets.get_secret(REFRESH_TOKEN_SECRET_KEY).await
    );
}

#[tokio::test]
async fn prepare_token_without_refresh_token_does_not_refresh() {
    // Arrange

    let token = jwt_with_payload(r#"{"exp":0}"#);
    let setup = create_auth(&token, None, StatusCode::OK).await;

    // Act

    setup.auth.prepare().await;

    // Assert

    assert_eq!(0, setup.session_calls.load(Ordering::SeqCst));
}

#[tokio::test]
async fn prepare_token_far_from_expiry_does_not_refresh() {
    // Arrange

    let token = jwt_with_payload(r#"{"exp":99999999999}"#);
    let setup = create_auth(&token, Some("refresh"), StatusCode::OK).await;

    // Act

    setup.auth.prepare().await;

    // Assert

    assert_eq!(0, setup.session_calls.load(Ordering::SeqCst));
}

#[tokio::test]
async fn refresh_token_already_replaced_by_other_request_does_not_refresh() {
    // Arrange

    let setup = create_auth("current", Some("refresh"), StatusCode::OK).await;

    // Act

    let actual = setup.auth.refresh(Some("stale")).await;

    // Assert

    assert!(actual.is_ok());
    assert_eq!(0, setup.session_calls.load(Ordering::SeqCst));
}

#[tokio::test]
async fn refresh_rejected_clears_tokens() {
    // Arrange

    let setup = create_auth("current", Some("refresh"), StatusCode::UNAUTHORIZED).await;

    // Act

    let actual = setup.auth.refresh(Some("current")).await;

    // Assert

    assert!(matches!(actual, Err(AmberBackendClientError::Unauthorized)));
    assert_eq!(None, setup.auth.tokens().access);
    assert_eq!(None, setup.auth.tokens().refresh);
    assert_eq!(
        Some(String::new()),
        setup.secrets.get_secret(REFRESH_TOKEN_SECRET_KEY).await
    );
}

#[tokio::test]
async fn clear_if_current_token_replaced_meanwhile_keeps_tokens() {
    // Arrange

    let setup = create_auth("signed-in-again", Some("refresh"), StatusCode::OK).await;

    // Act

    setup.auth.clear_if_current(Some("stale")).await.unwrap();

    // Assert

    assert_eq!(
        Some("signed-in-again".to_owned()),
        setup.auth.tokens().access
    );
    assert_eq!(
        Some("refresh".to_owned()),
        setup.secrets.get_secret(REFRESH_TOKEN_SECRET_KEY).await
    );
}

#[tokio::test]
async fn clear_if_current_token_still_current_clears_tokens() {
    // Arrange

    let setup = create_auth("current", Some("refresh"), StatusCode::OK).await;

    // Act

    setup.auth.clear_if_current(Some("current")).await.unwrap();

    // Assert

    assert_eq!(None, setup.auth.tokens().access);
    assert_eq!(None, setup.auth.tokens().refresh);
}

#[tokio::test]
async fn save_sign_in_without_refresh_token_keeping_session_keeps_refresh_token() {
    // Arrange

    let setup = create_auth("current", Some("refresh"), StatusCode::OK).await;
    let mut dto = new_session();
    dto.refresh_token = None;

    // Act

    setup.auth.save_sign_in(dto, false).await.unwrap();

    // Assert

    assert_eq!(Some(NEW_ACCESS.to_owned()), setup.auth.tokens().access);
    assert_eq!(Some("refresh".to_owned()), setup.auth.tokens().refresh);
}

#[test]
fn session_retry_strategy_conflict_returns_transient() {
    // Arrange

    let response = tauri::http::Response::builder()
        .status(StatusCode::CONFLICT)
        .body(String::new())
        .unwrap();

    // Act

    let actual = SessionRetryStrategy.handle(&Ok(Response::from(response)));

    // Assert

    assert!(matches!(actual, Some(Retryable::Transient)));
}

#[test]
fn expires_within_token_expiring_inside_margin_returns_true() {
    // Arrange

    let token = jwt_with_payload(r#"{"exp":1030}"#);

    // Act

    let actual = expires_within(&token, 1000, 60);

    // Assert

    assert!(actual);
}

#[test]
fn expires_within_token_expiring_after_margin_returns_false() {
    // Arrange

    let token = jwt_with_payload(r#"{"exp":2000}"#);

    // Act

    let actual = expires_within(&token, 1000, 60);

    // Assert

    assert!(!actual);
}

#[test]
fn expires_within_unreadable_token_returns_false() {
    // Arrange

    let token = "not-a-jwt";

    // Act

    let actual = expires_within(token, 1000, 60);

    // Assert

    assert!(!actual);
}

#[tokio::test]
async fn prepare_token_just_received_past_its_wall_clock_expiry_does_not_refresh() {
    // Arrange

    let setup = create_auth("old", Some("refresh"), StatusCode::OK).await;
    let mut session = new_session();
    session.token = jwt_with_payload(r#"{"iat":100,"exp":1000}"#);
    setup.auth.save_sign_in(session, true).await.unwrap();

    // Act

    setup.auth.prepare().await;

    // Assert

    assert_eq!(0, setup.session_calls.load(Ordering::SeqCst));
}

#[test]
fn refresh_instant_token_with_lifetime_returns_lifetime_less_margin_from_now() {
    // Arrange

    let token = jwt_with_payload(r#"{"iat":100,"exp":1000}"#);
    let before = Instant::now();

    // Act

    let actual = refresh_instant(&token).unwrap();

    // Assert

    let expected = Duration::from_secs(900 - REFRESH_MARGIN_SECS as u64);
    assert!(actual >= before + expected && actual <= Instant::now() + expected);
}

#[tokio::test]
async fn session_retry_strategy_connection_refused_returns_fatal() {
    // Arrange

    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    drop(listener);
    let err = reqwest::get(format!("http://{address}/"))
        .await
        .unwrap_err();

    // Act

    let actual = SessionRetryStrategy.handle(&Err(reqwest_middleware::Error::Reqwest(err)));

    // Assert

    assert!(matches!(actual, Some(Retryable::Fatal)));
}

#[test]
fn refresh_instant_token_with_backend_issued_at_returns_lifetime_less_margin_from_now() {
    // Arrange

    let token =
        jwt_with_payload(r#"{"issued_at":"2026-11-29T06:15:43.7885011Z","exp":1795933843}"#);
    let before = Instant::now();

    // Act

    let actual = refresh_instant(&token).unwrap();

    // Assert

    let expected = Duration::from_secs(900 - REFRESH_MARGIN_SECS as u64);
    assert!(actual >= before + expected && actual <= Instant::now() + expected);
}

#[tokio::test]
async fn save_sign_in_token_reissued_with_same_issue_time_keeps_refresh_time() {
    // Arrange

    let setup = create_auth("old", Some("refresh"), StatusCode::OK).await;
    let mut session = new_session();
    session.token = jwt_with_payload(r#"{"issued_at":"2026-11-29T06:15:43Z","exp":1795933843}"#);
    setup.auth.save_sign_in(session, true).await.unwrap();
    let refresh_at = setup.auth.tokens().refresh_at;
    let mut reissued = new_session();
    reissued.token =
        jwt_with_payload(r#"{"issued_at":"2026-11-29T06:15:43Z","exp":1795933843,"role":"x"}"#);
    reissued.refresh_token = None;

    // Act

    setup.auth.save_sign_in(reissued, false).await.unwrap();

    // Assert

    assert_eq!(refresh_at, setup.auth.tokens().refresh_at);
}
