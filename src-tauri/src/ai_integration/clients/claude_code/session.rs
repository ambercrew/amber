use std::io;

use serde_json::{Value, json};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::ChildStdout,
};

use crate::ai_integration::clients::claude_code::command::command_in;
use crate::ai_integration::clients::claude_code::prompt::{
    TOOL_PREFIX, ToolAnswer, mcp_tools, system_prompt, user_message,
};
use crate::ai_integration::clients::claude_code::tool_answers::ToolAnswers;
use crate::ai_integration::clients::local_apps::program::LocalProgram;
use crate::ai_integration::clients::local_apps::run::Run;
use crate::ai_integration::clients::local_apps::run_directory::RunDirectory;
use crate::ai_integration::clients::local_apps::tool_server::ToolServer;

const CONNECTION_LOST: &str = "The connection dropped during the answer. Ask again.";

/// One run of Claude Code, answering one prompt. Its tool calls wait for `answer`, so the run spans several
/// of rig's requests. Dropping it stops the run.
pub struct Session {
    /// Serves its tools for as long as it runs.
    _tool_server: ToolServer,
    answers: ToolAnswers,
    lines: Lines<BufReader<ChildStdout>>,
    /// The calls of the last reply, which the next request has to answer.
    unanswered: Vec<String>,
    progress: ReplyProgress,
    run: Run,
}

/// How much of the current reply was given out.
#[derive(Clone, Copy, PartialEq, Eq)]
enum ReplyProgress {
    None,
    Started,
    Content,
}

impl Session {
    pub async fn start(program: &LocalProgram, request: &Value) -> io::Result<Self> {
        let (answers, waiter) = ToolAnswers::new();
        let tool_server = ToolServer::start(mcp_tools(request), waiter).await?;
        let directory = RunDirectory::create().await?;
        // In files, as they're too long and too full of quotes for a command line on Windows.
        let system_prompt_file = directory
            .write("system.txt", &system_prompt(request))
            .await?;
        let config = tool_server.mcp_config().to_string();
        let config_file = directory.write("mcp.json", &config).await?;
        let errors_file = std::fs::File::create(directory.errors_file())?;

        let mut process = command_in(program, &directory)
            .await?
            .args(["--input-format", "stream-json"])
            .arg("--include-partial-messages")
            .args(["--model", request["model"].as_str().unwrap_or_default()])
            .arg("--system-prompt-file")
            .arg(system_prompt_file)
            // Amber's tools, the only ones it gets.
            .arg("--mcp-config")
            .arg(config_file)
            .args(["--allowedTools", "mcp__amber"])
            .env("ENABLE_TOOL_SEARCH", "false")
            .stderr(errors_file)
            .spawn()?;

        let (Some(mut stdin), Some(stdout)) = (process.stdin.take(), process.stdout.take()) else {
            return Err(io::ErrorKind::BrokenPipe.into());
        };
        // Refused only if the run already ended, whose reason `next_event` then gives.
        let message = format!("{}\n", user_message(request));
        let _ = stdin.write_all(message.as_bytes()).await;
        drop(stdin);

        Ok(Self {
            _tool_server: tool_server,
            answers,
            lines: BufReader::new(stdout).lines(),
            unanswered: Vec::new(),
            progress: ReplyProgress::None,
            run: Run::new(process, directory),
        })
    }

    /// Whether the last reply called tools.
    pub fn is_waiting(&self) -> bool {
        !self.unanswered.is_empty()
    }

    /// Whether `answers` are what the run is waiting for.
    pub fn is_waiting_for(&self, answers: &[ToolAnswer]) -> bool {
        self.is_waiting()
            && self
                .unanswered
                .iter()
                .all(|id| answers.iter().any(|answer| answer.call_id == *id))
    }

    pub fn answer(&mut self, answers: Vec<ToolAnswer>) {
        self.unanswered.clear();
        for answer in answers {
            self.answers.give(answer);
        }
    }

    /// The next of Anthropic's streaming events, with the tools under their own names. A run that ends before
    /// its reply does gives an `error` event with the reason.
    pub async fn next_event(&mut self) -> Value {
        loop {
            let line = match self.lines.next_line().await {
                Ok(Some(line)) => line,
                Ok(None) => return error_event(&self.run.read_errors().await),
                Err(error) => return error_event(&error.to_string()),
            };
            let Ok(mut message) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            match message["type"].as_str() {
                Some("stream_event") => {
                    let mut event = message["event"].take();
                    // Says nothing the `message_delta` before it didn't, and is read only by the next request.
                    if event["type"] == "message_stop" {
                        continue;
                    }
                    match event["type"].as_str() {
                        // Claude Code lost the connection and asks for the whole reply again.
                        Some("message_start") => match self.progress {
                            ReplyProgress::None => self.progress = ReplyProgress::Started,
                            ReplyProgress::Started => continue,
                            // What was given out can't be taken back, and would be mixed up with the new one.
                            ReplyProgress::Content => return error_event(CONNECTION_LOST),
                        },
                        Some("content_block_start") => self.progress = ReplyProgress::Content,
                        _ if event["delta"]["stop_reason"].is_string() => {
                            self.progress = ReplyProgress::None;
                        }
                        _ => {}
                    }
                    self.read_tool_call(&mut event);
                    return event;
                }
                // Comes after the reply, so reaching it here means there was none.
                Some("result") => {
                    return error_event(message["result"].as_str().unwrap_or_default());
                }
                _ => {}
            }
        }
    }

    fn read_tool_call(&mut self, event: &mut Value) {
        let Some(block) = event.get_mut("content_block") else {
            return;
        };
        if block["type"] != "tool_use" {
            return;
        }
        if let Some(name) = block["name"].as_str() {
            block["name"] = json!(name.strip_prefix(TOOL_PREFIX).unwrap_or(name));
        }
        if let Some(id) = block["id"].as_str() {
            self.unanswered.push(id.to_string());
        }
    }
}

fn error_event(reason: &str) -> Value {
    let message = match reason.trim() {
        "" => "Claude Code stopped without an answer.".to_string(),
        reason => format!("Claude Code: {reason}"),
    };
    json!({"type": "error", "error": {"type": "api_error", "message": message}})
}

#[cfg(all(test, unix))]
mod tests {
    use std::time::Duration;

    use crate::ai_integration::clients::local_apps::local_app::LocalApp;
    use crate::test_utils::create_test_program;

    use super::*;

    #[tokio::test]
    async fn drop_run_still_going_ended_it_and_removed_its_folder() {
        // Arrange

        let program = create_test_program("exec sleep 60").await;
        let request = json!({"model": "sonnet", "messages": [{"role": "user", "content": "Hi"}]});
        let session = Session::start(&LocalProgram::at(LocalApp::ClaudeCode, program), &request)
            .await
            .unwrap();
        let directory = session.run.directory().to_owned();
        let existed = directory.exists();

        // Act

        drop(session);

        // Assert

        assert!(existed);
        tokio::time::timeout(Duration::from_secs(5), async {
            while directory.exists() {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .expect("the folder is removed");
    }
}
