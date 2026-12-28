use std::io;
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{Value, json};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    task::JoinHandle,
};

use crate::common::utils::oauth_redirect::random_url_safe_string;

/// Far more than a card or a search needs.
const MAX_REQUEST_BYTES: usize = 16 * 1024 * 1024;
/// How long an app waits for a tool, which may be searching a large library.
const TOOL_TIMEOUT_MS: u32 = 10 * 60 * 1000;

/// The name apps know it by.
pub const SERVER_NAME: &str = "amber";

/// What a tool call returned.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolOutput {
    pub text: String,
    pub is_error: bool,
}

/// What answers the calls an app makes.
#[async_trait]
pub trait ToolRunner: Send + Sync {
    /// The output of an MCP `tools/call` with these parameters; `None` once the run is over.
    async fn run(&self, call: &Value) -> Option<ToolOutput>;
}

/// Offers Amber's tools to one run of a local app, over MCP on a local port.
pub struct ToolServer {
    url: String,
    token: String,
    serving: JoinHandle<()>,
}

/// What a connection is answered from.
struct Served {
    tools: Vec<Value>,
    token: String,
    runner: Box<dyn ToolRunner>,
}

struct HttpRequest {
    is_post: bool,
    is_authorized: bool,
    body: Vec<u8>,
}

impl ToolServer {
    pub async fn start(tools: Vec<Value>, runner: impl ToolRunner + 'static) -> io::Result<Self> {
        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let url = format!("http://{}/mcp", listener.local_addr()?);
        let token = random_url_safe_string();
        let served = Arc::new(Served {
            tools,
            token: token.clone(),
            runner: Box::new(runner),
        });
        let serving = tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                let served = Arc::clone(&served);
                tokio::spawn(async move {
                    if let Err(error) = served.respond(stream).await {
                        log::debug!("A request for Amber's tools broke off: {error}");
                    }
                });
            }
        });
        Ok(Self {
            url,
            token,
            serving,
        })
    }

    pub fn url(&self) -> &str {
        &self.url
    }

    /// The `Authorization` header it wants.
    pub fn authorization(&self) -> String {
        format!("Bearer {}", self.token)
    }

    /// The configuration that connects Claude Code to it.
    pub fn mcp_config(&self) -> Value {
        json!({"mcpServers": {SERVER_NAME: {
            "type": "http",
            "url": self.url,
            "headers": {"Authorization": self.authorization()},
            "timeout": TOOL_TIMEOUT_MS,
        }}})
    }
}

impl Drop for ToolServer {
    fn drop(&mut self) {
        self.serving.abort();
    }
}

impl Served {
    async fn respond(&self, mut stream: TcpStream) -> io::Result<()> {
        let request = read_request(&mut stream, &self.token).await?;
        let (status, body) = if !request.is_authorized {
            ("401 Unauthorized", None)
        } else if !request.is_post {
            // Apps also ask for a stream of the server's own messages, of which there are none.
            ("405 Method Not Allowed", None)
        } else {
            match serde_json::from_slice(&request.body) {
                Err(_) => ("400 Bad Request", None),
                Ok(message) => match self.reply(message).await {
                    Some(reply) => ("200 OK", Some(reply.to_string())),
                    None => ("202 Accepted", None),
                },
            }
        };
        let body = body.unwrap_or_default();
        let response = format!(
            "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        stream.write_all(response.as_bytes()).await?;
        stream.shutdown().await
    }

    /// The reply to an MCP message, or `None` for a notification.
    async fn reply(&self, message: Value) -> Option<Value> {
        let id = message.get("id")?;
        let params = &message["params"];
        let result = match message["method"].as_str() {
            Some("initialize") => json!({
                "protocolVersion": params["protocolVersion"],
                "capabilities": {"tools": {}},
                "serverInfo": {"name": SERVER_NAME, "version": env!("CARGO_PKG_VERSION")},
            }),
            Some("ping") => json!({}),
            Some("tools/list") => json!({"tools": self.tools}),
            Some("tools/call") => {
                let output = self.runner.run(params).await?;
                json!({
                    "content": [{"type": "text", "text": output.text}],
                    "isError": output.is_error,
                })
            }
            _ => {
                let error = json!({"code": -32601, "message": "Method not found"});
                return Some(json!({"jsonrpc": "2.0", "id": id, "error": error}));
            }
        };
        Some(json!({"jsonrpc": "2.0", "id": id, "result": result}))
    }
}

async fn read_request(stream: &mut TcpStream, token: &str) -> io::Result<HttpRequest> {
    let mut received = Vec::new();
    let head_length = loop {
        if let Some(position) = received.windows(4).position(|bytes| bytes == b"\r\n\r\n") {
            break position + 4;
        }
        read_more(stream, &mut received).await?;
    };
    let head = String::from_utf8_lossy(&received[..head_length]).into_owned();
    let header = |name: &str| {
        head.lines().skip(1).find_map(|line| {
            let (key, value) = line.split_once(':')?;
            key.eq_ignore_ascii_case(name).then(|| value.trim())
        })
    };
    let body_length: usize = header("content-length")
        .and_then(|length| length.parse().ok())
        .unwrap_or(0);
    let is_authorized = header("authorization") == Some(format!("Bearer {token}").as_str());
    let is_post = head.starts_with("POST ");

    let mut body = received.split_off(head_length);
    if is_authorized {
        while body.len() < body_length {
            read_more(stream, &mut body).await?;
        }
    }
    Ok(HttpRequest {
        is_post,
        is_authorized,
        body,
    })
}

async fn read_more(stream: &mut TcpStream, received: &mut Vec<u8>) -> io::Result<()> {
    if received.len() > MAX_REQUEST_BYTES {
        return Err(io::ErrorKind::InvalidData.into());
    }
    match stream.read_buf(received).await? {
        0 => Err(io::ErrorKind::UnexpectedEof.into()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Returns the title it's called with.
    struct Echo;

    #[async_trait]
    impl ToolRunner for Echo {
        async fn run(&self, call: &Value) -> Option<ToolOutput> {
            Some(ToolOutput {
                text: call["arguments"]["title"].as_str()?.into(),
                is_error: false,
            })
        }
    }

    async fn post(server: &ToolServer, token: &str, message: Value) -> reqwest::Response {
        reqwest::Client::new()
            .post(&server.url)
            .bearer_auth(token)
            .json(&message)
            .send()
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn respond_tool_call_returns_its_output() {
        // Arrange

        let server = ToolServer::start(Vec::new(), Echo).await.unwrap();
        let call = json!({"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {
            "name": "echo", "arguments": {"title": "Sun"},
        }});

        // Act

        let response = post(&server, &server.token, call).await;

        // Assert

        let actual: Value = response.json().await.unwrap();
        assert_eq!("Sun", actual["result"]["content"][0]["text"]);
        assert_eq!(7, actual["id"]);
    }

    #[tokio::test]
    async fn respond_without_the_token_returns_unauthorized() {
        // Arrange

        let server = ToolServer::start(Vec::new(), Echo).await.unwrap();
        let message = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"});

        // Act

        let actual = post(&server, "guess", message).await;

        // Assert

        assert_eq!(401, actual.status().as_u16());
    }

    #[tokio::test]
    async fn respond_notification_returns_accepted() {
        // Arrange

        let server = ToolServer::start(Vec::new(), Echo).await.unwrap();
        let message = json!({"jsonrpc": "2.0", "method": "notifications/initialized"});

        // Act

        let actual = post(&server, &server.token, message).await;

        // Assert

        assert_eq!(202, actual.status().as_u16());
    }
}
