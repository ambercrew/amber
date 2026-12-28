use std::io;

use serde_json::{Value, json};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{ChildStdin, ChildStdout},
};

use crate::ai_integration::clients::antigravity::error::AntigravityError;
use crate::ai_integration::clients::local_apps::tool_server::SERVER_NAME;

/// ACP's code for "Authentication required".
const NOT_SIGNED_IN: i64 = -32000;
const METHOD_NOT_FOUND: i64 = -32601;

/// The Agent Client Protocol over a process's pipes: https://agentclientprotocol.com
pub struct Connection {
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
    last_id: u64,
}

/// What Antigravity sends that Amber shows or waits for.
#[derive(Debug, PartialEq)]
pub enum Incoming {
    Text(String),
    Answer { id: u64, result: Value },
}

impl Connection {
    pub fn new(stdin: ChildStdin, stdout: ChildStdout) -> Self {
        Self {
            stdin,
            lines: BufReader::new(stdout).lines(),
            last_id: 0,
        }
    }

    /// Asks for something and returns the id its answer will have.
    pub async fn ask(&mut self, method: &str, params: Value) -> io::Result<u64> {
        self.last_id += 1;
        let id = self.last_id;
        self.send(json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}))
            .await?;
        Ok(id)
    }

    /// Asks for something and waits for the answer.
    pub async fn request(
        &mut self,
        method: &str,
        params: Value,
    ) -> Result<Value, AntigravityError> {
        let asked = self.ask(method, params).await?;
        loop {
            if let Incoming::Answer { id, result } = self.next().await?
                && id == asked
            {
                return Ok(result);
            }
        }
    }

    /// The next thing to act on, after answering what Antigravity asks meanwhile.
    pub async fn next(&mut self) -> Result<Incoming, AntigravityError> {
        loop {
            let line = self
                .lines
                .next_line()
                .await?
                .ok_or(AntigravityError::Stopped)?;
            let Ok(mut message) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            let id = message["id"].take();
            match message["method"].as_str() {
                Some(method) if !id.is_null() => {
                    let answer = answer_to(method, &message["params"]);
                    self.send(merged(json!({"jsonrpc": "2.0", "id": id}), answer))
                        .await?;
                }
                Some("session/update") => {
                    let update = &message["params"]["update"];
                    if update["sessionUpdate"] == "agent_message_chunk"
                        && let Some(text) = update["content"]["text"].as_str()
                    {
                        return Ok(Incoming::Text(text.to_string()));
                    }
                }
                Some(_) => {}
                None => {
                    if let Some(error) = message.get("error") {
                        return Err(read_error(error));
                    }
                    return Ok(Incoming::Answer {
                        id: id.as_u64().unwrap_or_default(),
                        result: message["result"].take(),
                    });
                }
            }
        }
    }

    async fn send(&mut self, message: Value) -> io::Result<()> {
        self.stdin
            .write_all(format!("{message}\n").as_bytes())
            .await?;
        self.stdin.flush().await
    }
}

fn read_error(error: &Value) -> AntigravityError {
    if error["code"] == NOT_SIGNED_IN {
        return AntigravityError::NotSignedIn;
    }
    AntigravityError::Refused(error["message"].as_str().unwrap_or("unknown error").into())
}

/// Allows calls to Amber's own tools, which ask the user themselves where needed, and nothing else.
fn answer_to(method: &str, params: &Value) -> Value {
    if method != "session/request_permission" {
        return json!({"error": {"code": METHOD_NOT_FOUND, "message": "Not supported by Amber"}});
    }
    let call = &params["toolCall"];
    let is_own_tool =
        call["name"] == "call_mcp_tool" && call["rawInput"]["ServerName"] == SERVER_NAME;
    let wanted = if is_own_tool {
        "allow_once"
    } else {
        log::warn!("Refused Antigravity {}", call["title"]);
        "reject_once"
    };
    let option = params["options"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|option| option["kind"] == wanted);
    let outcome = match option {
        Some(option) => json!({"outcome": "selected", "optionId": option["optionId"]}),
        None => json!({"outcome": "cancelled"}),
    };
    json!({"result": {"outcome": outcome}})
}

fn merged(mut message: Value, answer: Value) -> Value {
    if let (Value::Object(message), Value::Object(answer)) = (&mut message, answer) {
        message.extend(answer);
    }
    message
}

#[cfg(test)]
mod tests {
    use super::*;

    fn permission(name: &str, server: &str) -> Value {
        json!({
            "toolCall": {"name": name, "title": name, "rawInput": {"ServerName": server}},
            "options": [
                {"optionId": "yes", "kind": "allow_once"},
                {"optionId": "no", "kind": "reject_once"},
            ],
        })
    }

    #[test]
    fn answer_to_permission_requests_allows_only_ambers_tools() {
        // Arrange

        let requests = [
            permission("call_mcp_tool", "amber"),
            permission("call_mcp_tool", "github"),
            permission("run_command", "amber"),
        ];

        // Act

        let actual = requests
            .each_ref()
            .map(|request| answer_to("session/request_permission", request));

        // Assert

        let options = actual
            .each_ref()
            .map(|answer| answer["result"]["outcome"]["optionId"].as_str().unwrap());
        assert_eq!(["yes", "no", "no"], options);
    }

    #[test]
    fn answer_to_reading_a_file_returns_an_error() {
        // Arrange & Act

        let actual = answer_to("fs/read_text_file", &json!({"path": "/etc/passwd"}));

        // Assert

        assert_eq!(METHOD_NOT_FOUND, actual["error"]["code"]);
    }
}
