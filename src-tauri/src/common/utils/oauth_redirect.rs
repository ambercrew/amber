use std::{collections::HashMap, io, time::Duration};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use rand::Rng;
use sha2::{Digest, Sha256};
use thiserror::Error;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::mpsc,
    time::timeout,
};

const RESPONSE_BODY: &str = "You can close this tab and return to Amber.";

#[derive(Error, Debug)]
pub enum OAuthRedirectError {
    #[error("Timed out waiting for the browser sign-in")]
    Timeout,
    #[error("The local sign-in server stopped unexpectedly")]
    Io(#[from] io::Error),
}

/// Receives the redirect that ends an OAuth sign-in in the system browser, on a local port. Bind it before
/// opening the browser.
pub struct OAuthRedirectListener {
    listener: TcpListener,
    redirect_uri: String,
}

impl OAuthRedirectListener {
    /// `path` is the redirect URI's, empty for none.
    pub async fn bind(path: &str) -> io::Result<Self> {
        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let port = listener.local_addr()?.port();
        Ok(Self {
            listener,
            redirect_uri: format!("http://127.0.0.1:{port}{path}"),
        })
    }

    pub fn redirect_uri(&self) -> &str {
        &self.redirect_uri
    }

    /// The query of the first redirect carrying `state`. Anything else asking the port is ignored.
    pub async fn wait(
        self,
        state: &str,
        time_limit: Duration,
    ) -> Result<HashMap<String, String>, OAuthRedirectError> {
        timeout(time_limit, self.receive(state))
            .await
            .map_err(|_| OAuthRedirectError::Timeout)?
    }

    async fn receive(&self, state: &str) -> Result<HashMap<String, String>, OAuthRedirectError> {
        let (sender, mut queries) = mpsc::channel(1);
        loop {
            tokio::select! {
                // Each on its own task, as browsers also open connections they send nothing on.
                connection = self.listener.accept() => {
                    let (stream, _) = connection?;
                    let answering =
                        answer(stream, self.redirect_uri.clone(), state.to_string(), sender.clone());
                    tokio::spawn(answering);
                }
                Some(query) = queries.recv() => return Ok(query),
            }
        }
    }
}

async fn answer(
    mut stream: TcpStream,
    redirect_uri: String,
    state: String,
    sender: mpsc::Sender<HashMap<String, String>>,
) {
    let mut buffer = [0u8; 8192];
    let Ok(length) = stream.read(&mut buffer).await else {
        return;
    };
    let request = String::from_utf8_lossy(&buffer[..length]);
    let query =
        parse_redirect(&request, &redirect_uri).filter(|query| query.get("state") == Some(&state));

    let (status, body) = match query {
        Some(_) => ("200 OK", RESPONSE_BODY),
        None => ("404 Not Found", "Not found."),
    };
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len(),
    );
    let _ = stream.write_all(response.as_bytes()).await;
    let _ = stream.shutdown().await;
    if let Some(query) = query {
        let _ = sender.send(query).await;
    }
}

/// The query of an HTTP request to the redirect URI, or `None` for another path.
fn parse_redirect(request: &str, redirect_uri: &str) -> Option<HashMap<String, String>> {
    let target = request.lines().next()?.split_whitespace().nth(1)?;
    let redirect_uri = tauri::Url::parse(redirect_uri).ok()?;
    let url = redirect_uri.join(target).ok()?;
    (url.path() == redirect_uri.path()).then(|| url.query_pairs().into_owned().collect())
}

pub fn random_url_safe_string() -> String {
    let mut bytes = [0u8; 32];
    rand::rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

/// The S256 PKCE challenge of `code_verifier`.
pub fn code_challenge(code_verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const TIME_LIMIT: Duration = Duration::from_secs(10);

    #[tokio::test]
    async fn wait_unrelated_requests_first_returns_query_of_matching_redirect() {
        // Arrange

        let listener = OAuthRedirectListener::bind("/auth/callback").await.unwrap();
        let uri = listener.redirect_uri().to_string();
        let origin = uri.trim_end_matches("/auth/callback").to_string();
        let address = origin.trim_start_matches("http://").to_string();
        let requests = tokio::spawn(async move {
            // Stays open without sending anything, as a browser's preconnection does.
            let _idle = TcpStream::connect(address).await.unwrap();
            let mut statuses = Vec::new();
            for url in [
                format!("{origin}/favicon.ico"),
                format!("{uri}?state=other&code=wrong"),
                format!("{uri}?state=expected&code=a%2Fb"),
            ] {
                statuses.push(reqwest::get(url).await.unwrap().status().as_u16());
            }
            statuses
        });

        // Act

        let actual = listener.wait("expected", TIME_LIMIT).await.unwrap();

        // Assert

        assert_eq!(Some("a/b"), actual.get("code").map(String::as_str));
        assert_eq!(vec![404, 404, 200], requests.await.unwrap());
    }

    #[tokio::test]
    async fn wait_no_path_accepts_redirect_to_root() {
        // Arrange

        let listener = OAuthRedirectListener::bind("").await.unwrap();
        let url = format!("{}?state=expected&code=abc", listener.redirect_uri());
        tokio::spawn(reqwest::get(url));

        // Act

        let actual = listener.wait("expected", TIME_LIMIT).await.unwrap();

        // Assert

        assert_eq!(Some("abc"), actual.get("code").map(String::as_str));
    }

    #[tokio::test]
    async fn wait_no_redirect_returns_timeout() {
        // Arrange

        let listener = OAuthRedirectListener::bind("").await.unwrap();

        // Act

        let actual = listener.wait("expected", Duration::from_millis(10)).await;

        // Assert

        assert!(matches!(actual, Err(OAuthRedirectError::Timeout)));
    }

    #[test]
    fn code_challenge_rfc_7636_example_returns_its_challenge() {
        // Arrange & Act

        let actual = code_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk");

        // Assert

        assert_eq!("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", actual);
    }
}
