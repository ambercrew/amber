use reqwest::{Response, StatusCode};
use reqwest_retry::{Retryable, RetryableStrategy, default_on_request_failure};

/// Retries a request that never reached the server, and, when `repeatable` (it does the same
/// however often it's sent), a failure that a later try may not hit.
pub struct BackendRetryStrategy {
    pub repeatable: bool,
}

impl RetryableStrategy for BackendRetryStrategy {
    fn handle(&self, res: &Result<Response, reqwest_middleware::Error>) -> Option<Retryable> {
        match res {
            Ok(response) if response.status().is_success() => None,
            Ok(response) if self.repeatable && is_transient_status(response.status()) => {
                Some(Retryable::Transient)
            }
            Ok(_) => Some(Retryable::Fatal),
            Err(reqwest_middleware::Error::Reqwest(err)) if err.is_connect() => {
                Some(Retryable::Transient)
            }
            Err(err) if self.repeatable => default_on_request_failure(err),
            Err(_) => Some(Retryable::Fatal),
        }
    }
}

/// Not every 5xx: 507 (storage exceeded), 501 and 505 answer the same on every try.
fn is_transient_status(status: StatusCode) -> bool {
    matches!(
        status,
        StatusCode::REQUEST_TIMEOUT
            | StatusCode::TOO_MANY_REQUESTS
            | StatusCode::INTERNAL_SERVER_ERROR
            | StatusCode::BAD_GATEWAY
            | StatusCode::SERVICE_UNAVAILABLE
            | StatusCode::GATEWAY_TIMEOUT
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn response(status: StatusCode) -> Result<Response, reqwest_middleware::Error> {
        let response = tauri::http::Response::builder()
            .status(status)
            .body(String::new())
            .unwrap();
        Ok(Response::from(response))
    }

    async fn connection_refused() -> Result<Response, reqwest_middleware::Error> {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        drop(listener);
        let err = reqwest::get(format!("http://{address}/"))
            .await
            .unwrap_err();
        Err(reqwest_middleware::Error::Reqwest(err))
    }

    #[test]
    fn handle_repeatable_server_error_returns_transient() {
        // Arrange

        let strategy = BackendRetryStrategy { repeatable: true };

        // Act

        let actual = strategy.handle(&response(StatusCode::SERVICE_UNAVAILABLE));

        // Assert

        assert!(matches!(actual, Some(Retryable::Transient)));
    }

    #[test]
    fn handle_repeatable_insufficient_storage_returns_fatal() {
        // Arrange

        let strategy = BackendRetryStrategy { repeatable: true };

        // Act

        let actual = strategy.handle(&response(StatusCode::INSUFFICIENT_STORAGE));

        // Assert

        assert!(matches!(actual, Some(Retryable::Fatal)));
    }

    #[test]
    fn handle_not_repeatable_server_error_returns_fatal() {
        // Arrange

        let strategy = BackendRetryStrategy { repeatable: false };

        // Act

        let actual = strategy.handle(&response(StatusCode::INTERNAL_SERVER_ERROR));

        // Assert

        assert!(matches!(actual, Some(Retryable::Fatal)));
    }

    #[test]
    fn handle_success_returns_none() {
        // Arrange

        let strategy = BackendRetryStrategy { repeatable: false };

        // Act

        let actual = strategy.handle(&response(StatusCode::OK));

        // Assert

        assert!(actual.is_none());
    }

    #[tokio::test]
    async fn handle_not_repeatable_connection_refused_returns_transient() {
        // Arrange

        let strategy = BackendRetryStrategy { repeatable: false };
        let refused = connection_refused().await;

        // Act

        let actual = strategy.handle(&refused);

        // Assert

        assert!(matches!(actual, Some(Retryable::Transient)));
    }
}
