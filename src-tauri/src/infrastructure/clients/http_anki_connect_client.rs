use std::time::Duration;

use async_trait::async_trait;
use injector::injector_scope::{InjectorScope, ScopeInjectable};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::anki_sync::clients::anki_connect::{AnkiConnectClient, AnkiConnectError};

/// AnkiConnect's default address; it only listens locally.
const ANKI_CONNECT_URL: &str = "http://127.0.0.1:8765";
/// Its newer JSON-RPC API.
const ANKI_CONNECT_RPC_URL: &str = "http://127.0.0.1:8765/api/v1";
const METHOD_NOT_FOUND: i64 = -32601;
const API_VERSION: u8 = 6;
/// Importing, exporting or carrying a large package can take minutes.
const PACKAGE_TIMEOUT: Duration = Duration::from_secs(300);
/// Everything else answers quickly, so a stuck Anki shows up as an error soon.
const TIMEOUT: Duration = Duration::from_secs(60);

fn timeout(action: &str) -> Duration {
    match action {
        "importPackage" | "exportPackage" | "storeMediaFile" | "retrieveMediaFile" => {
            PACKAGE_TIMEOUT
        }
        _ => TIMEOUT,
    }
}

#[derive(Deserialize)]
struct Response {
    result: Value,
    error: Option<String>,
}

pub struct HttpAnkiConnectClient {
    client: reqwest::Client,
}

#[async_trait]
impl ScopeInjectable for HttpAnkiConnectClient {
    async fn from_injector_scope(_scope: &InjectorScope<'_>) -> Self {
        // AnkiConnect is local, so a configured proxy could only get in the way.
        let client = reqwest::Client::builder()
            .no_proxy()
            .build()
            .expect("a client without a proxy always builds");
        Self { client }
    }
}

/// A reply of the JSON-RPC API, which an older add-on never gives.
#[derive(Deserialize)]
struct RpcResponse {
    #[allow(dead_code)]
    jsonrpc: String,
    #[serde(default)]
    result: Value,
    error: Option<RpcError>,
}

#[derive(Deserialize)]
struct RpcError {
    code: i64,
    message: String,
}

fn rpc_result(text: &str) -> Result<Value, AnkiConnectError> {
    let response: RpcResponse =
        serde_json::from_str(text).map_err(|_| AnkiConnectError::Outdated)?;
    match response.error {
        Some(error) if error.code == METHOD_NOT_FOUND => Err(AnkiConnectError::Outdated),
        Some(error) => Err(AnkiConnectError::Refused(error.message)),
        None => Ok(response.result),
    }
}

impl HttpAnkiConnectClient {
    async fn post(
        &self,
        url: &str,
        timeout: Duration,
        body: Value,
    ) -> Result<String, AnkiConnectError> {
        self.client
            .post(url)
            .timeout(timeout)
            .body(body.to_string())
            .send()
            .await
            .map_err(|_| AnkiConnectError::Unreachable)?
            .text()
            .await
            .map_err(|_| AnkiConnectError::InvalidResponse)
    }
}

#[async_trait]
impl AnkiConnectClient for HttpAnkiConnectClient {
    async fn invoke(&self, action: &'static str, params: Value) -> Result<Value, AnkiConnectError> {
        let body = json!({ "action": action, "version": API_VERSION, "params": params });
        let text = self.post(ANKI_CONNECT_URL, timeout(action), body).await?;
        let response: Response =
            serde_json::from_str(&text).map_err(|_| AnkiConnectError::InvalidResponse)?;
        match response.error {
            Some(error) => Err(AnkiConnectError::Refused(error)),
            None => Ok(response.result),
        }
    }

    async fn request(
        &self,
        method: &'static str,
        params: Value,
    ) -> Result<Value, AnkiConnectError> {
        let body = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
        rpc_result(&self.post(ANKI_CONNECT_RPC_URL, TIMEOUT, body).await?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rpc_result_reply_returns_its_result() {
        // Arrange

        let reply = r#"{"jsonrpc":"2.0","id":1,"result":{"items":[]}}"#;

        // Act

        let result = rpc_result(reply);

        // Assert

        assert_eq!(json!({ "items": [] }), result.unwrap());
    }

    #[test]
    fn rpc_result_add_on_without_the_api_or_method_returns_outdated() {
        // Arrange

        let replies = [
            "",
            r#"{"result":null,"error":"unsupported action"}"#,
            r#"{"jsonrpc":"2.0","id":1,"error":{"code":-32601,"message":"Unknown method"}}"#,
        ];

        // Act

        let results = replies.map(rpc_result);

        // Assert

        for result in results {
            assert!(matches!(result, Err(AnkiConnectError::Outdated)));
        }
    }

    #[test]
    fn rpc_result_other_error_returns_refused() {
        // Arrange

        let reply = r#"{"jsonrpc":"2.0","id":1,"error":{"code":1010,"message":"Busy"}}"#;

        // Act

        let result = rpc_result(reply);

        // Assert

        assert!(matches!(result, Err(AnkiConnectError::Refused(error)) if error == "Busy"));
    }
}
