use std::io;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use rig::completion::ToolDefinition;
use serde_json::{Value, json};
use tokio::sync::{mpsc, oneshot};
use tokio::time::timeout;

use crate::ai_integration::clients::antigravity::agent_file::{AGENT_NAME, agent_file};
use crate::ai_integration::clients::antigravity::connection::{Connection, Incoming};
use crate::ai_integration::clients::antigravity::error::AntigravityError;
use crate::ai_integration::clients::antigravity::models::DEFAULT_MODEL;
use crate::ai_integration::clients::local_apps::program::LocalProgram;
use crate::ai_integration::clients::local_apps::run::Run;
use crate::ai_integration::clients::local_apps::run_directory::RunDirectory;
use crate::ai_integration::clients::local_apps::tool_server::{
    SERVER_NAME, ToolOutput, ToolRunner, ToolServer,
};

const START_TIMEOUT: Duration = Duration::from_secs(60);

/// One turn of a chat, which Antigravity runs itself, calling Amber's tools. Dropping it stops the turn and
/// deletes Antigravity's copy of the conversation.
pub struct Conversation {
    connection: Connection,
    calls: mpsc::Receiver<ToolRequest>,
    prompt_id: u64,
    _tool_server: ToolServer,
    _run: Run,
}

/// A tool call waiting for its output.
pub struct ToolRequest {
    pub name: String,
    pub arguments: Value,
    pub output: oneshot::Sender<ToolOutput>,
}

pub enum Step {
    Text(String),
    ToolCall(ToolRequest),
    /// The answer ended at a limit of Antigravity's.
    CutOff,
    Done,
}

/// Hands each call to the conversation, whose reader runs it.
struct Forwarder(mpsc::Sender<ToolRequest>);

#[async_trait]
impl ToolRunner for Forwarder {
    async fn run(&self, call: &Value) -> Option<ToolOutput> {
        let (output, received) = oneshot::channel();
        let request = ToolRequest {
            name: call["name"].as_str()?.to_string(),
            arguments: call.get("arguments").cloned().unwrap_or(json!({})),
            output,
        };
        self.0.send(request).await.ok()?;
        received.await.ok()
    }
}

impl Conversation {
    pub async fn start(
        program: &LocalProgram,
        model: &str,
        instructions: &str,
        tools: &[Arc<ToolDefinition>],
        prompt: &str,
    ) -> Result<Self, AntigravityError> {
        let (sender, calls) = mpsc::channel(1);
        let definitions = tools.iter().map(|tool| mcp_tool(tool)).collect();
        let tool_server = ToolServer::start(definitions, Forwarder(sender)).await?;

        let directory = RunDirectory::create().await?;
        let agents = directory.path().join(".agents/agents");
        tokio::fs::create_dir_all(&agents).await?;
        tokio::fs::write(
            agents.join(format!("{AGENT_NAME}.md")),
            agent_file(instructions, tools),
        )
        .await?;
        let working_directory = directory.path().to_owned();

        let mut process = program
            .command()
            .args(["acp", "--agent", AGENT_NAME])
            .current_dir(&working_directory)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(std::fs::File::create(directory.errors_file())?)
            .kill_on_drop(true)
            .spawn()?;
        let (Some(stdin), Some(stdout)) = (process.stdin.take(), process.stdout.take()) else {
            return Err(io::Error::from(io::ErrorKind::BrokenPipe).into());
        };
        let mut run = Run::new(process, directory);
        let mut connection = Connection::new(stdin, stdout);

        let opening = async {
            connection
                .request("initialize", client_description())
                .await?;
            let session = json!({
                "cwd": working_directory,
                "mcpServers": [{
                    "type": "http",
                    "name": SERVER_NAME,
                    "url": tool_server.url(),
                    "headers": [{"name": "Authorization", "value": tool_server.authorization()}],
                }],
            });
            connection.request("session/new", session).await
        };
        let opened = timeout(START_TIMEOUT, opening)
            .await
            .map_err(|_| AntigravityError::NoAnswer)
            .flatten();
        if let Err(error) = &opened {
            log::warn!("{error} {}", run.read_errors().await);
        }
        let session_id = opened?["sessionId"]
            .as_str()
            .ok_or(AntigravityError::Stopped)?
            .to_string();

        // Amber keeps the chat, and Antigravity would list every message of it as a conversation.
        let mut deletion = program.command();
        deletion.args(["conversations", "clean", "--yes", &session_id]);
        run.clean_up_with(deletion);

        if model != DEFAULT_MODEL {
            let choice = json!({"sessionId": session_id, "modelId": model});
            connection.request("session/set_model", choice).await?;
        }
        let prompt = json!({
            "sessionId": session_id,
            "prompt": [{"type": "text", "text": prompt}],
        });
        let prompt_id = connection.ask("session/prompt", prompt).await?;
        Ok(Self {
            connection,
            calls,
            prompt_id,
            _tool_server: tool_server,
            _run: run,
        })
    }

    pub async fn next(&mut self) -> Result<Step, AntigravityError> {
        loop {
            tokio::select! {
                // What was written before a call comes before it.
                biased;
                incoming = self.connection.next() => match incoming? {
                    Incoming::Text(text) => return Ok(Step::Text(text)),
                    Incoming::Answer { id, result } if id == self.prompt_id => {
                        return last_step(&result);
                    }
                    Incoming::Answer { .. } => {}
                },
                Some(call) = self.calls.recv() => return Ok(Step::ToolCall(call)),
            }
        }
    }
}

/// Tells an answer that ended early from a whole one, which ACP reports as a success too.
fn last_step(result: &Value) -> Result<Step, AntigravityError> {
    match result["stopReason"].as_str() {
        Some("end_turn") => Ok(Step::Done),
        Some("max_tokens" | "max_turn_requests") => Ok(Step::CutOff),
        Some("refusal") => Err(AntigravityError::Declined),
        reason => Err(AntigravityError::Unfinished(
            reason.unwrap_or("no reason given").into(),
        )),
    }
}

fn client_description() -> Value {
    json!({
        "protocolVersion": 1,
        "clientInfo": {"name": "amber", "title": "Amber", "version": env!("CARGO_PKG_VERSION")},
        "clientCapabilities": {
            "fs": {"readTextFile": false, "writeTextFile": false},
            "terminal": false,
        },
    })
}

fn mcp_tool(tool: &ToolDefinition) -> Value {
    json!({
        "name": tool.name.to_string(),
        "description": tool.description,
        "inputSchema": tool.parameters,
    })
}
