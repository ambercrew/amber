use std::io;
use std::process::Stdio;
use std::time::Duration;

use serde::Deserialize;
use tokio::io::AsyncWriteExt;
use tokio::time::timeout;

use crate::ai_integration::clients::claude_code::command::command_in;
use crate::ai_integration::clients::local_apps::error::LocalAppError;
use crate::ai_integration::clients::local_apps::local_app::LocalApp;
use crate::ai_integration::clients::local_apps::program::LocalProgram;
use crate::ai_integration::clients::local_apps::run_directory::RunDirectory;
use crate::ai_integration::value_objects::ai_model::AiModel;

/// What an app sends first to a Claude Code it talks to. The answer lists the models, and without a prompt
/// after it nothing of the user's plan is used.
const INITIALIZE: &[u8] =
    b"{\"type\":\"control_request\",\"request_id\":\"models\",\"request\":{\"subtype\":\"initialize\"}}\n";
const TIME_LIMIT: Duration = Duration::from_secs(20);

#[derive(Deserialize)]
struct ControlResponse {
    response: InitializeResponse,
}

#[derive(Deserialize)]
struct InitializeResponse {
    response: Initialized,
}

#[derive(Deserialize)]
struct Initialized {
    models: Vec<ListedModel>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ListedModel {
    value: String,
    display_name: String,
    /// Whether it's an older one, which Claude Code lists apart.
    #[serde(default)]
    overflow: bool,
}

/// The latest model of each kind, named with its version, e.g. `sonnet` as "Sonnet 5.6".
pub async fn list_models(program: &LocalProgram) -> Result<Vec<AiModel>, LocalAppError> {
    let output = timeout(TIME_LIMIT, initialize(program))
        .await
        .map_err(|_| LocalAppError::NoAnswer(LocalApp::ClaudeCode))?
        .map_err(|error| LocalAppError::CannotRun(LocalApp::ClaudeCode, error))?;
    read_models(&output)
}

async fn initialize(program: &LocalProgram) -> io::Result<Vec<u8>> {
    let directory = RunDirectory::create().await?;
    let mut process = command_in(program, &directory)
        .await?
        .args(["--input-format", "stream-json"])
        .stderr(Stdio::null())
        .spawn()?;
    if let Some(mut stdin) = process.stdin.take() {
        stdin.write_all(INITIALIZE).await?;
    }
    Ok(process.wait_with_output().await?.stdout)
}

fn read_models(output: &[u8]) -> Result<Vec<AiModel>, LocalAppError> {
    // Among other messages, one on each line.
    let answer = output
        .split(|byte| *byte == b'\n')
        .find_map(|line| serde_json::from_slice::<ControlResponse>(line).ok())
        .ok_or(LocalAppError::Unreadable(LocalApp::ClaudeCode))?;
    Ok(answer
        .response
        .response
        .models
        .into_iter()
        // "Default" is one of the others, which one changing with the plan.
        .filter(|model| !model.overflow && model.value != "default")
        .map(|model| AiModel {
            id: model.value,
            name: model.display_name,
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn read_models_after_another_message_returns_the_latest_of_each_kind() {
        // Arrange

        let answer = json!({"type": "control_response", "response": {"subtype": "success", "response": {"models": [
            {"value": "default", "displayName": "Default (recommended)"},
            {"value": "sonnet", "displayName": "Sonnet 5.6"},
            {"value": "claude-sonnet-5", "displayName": "Sonnet 5", "overflow": true},
        ]}}});
        // Claude Code prints messages of its own before the answer when the user has hooks.
        let output = format!("{{\"type\":\"system\"}}\n{answer}\n");

        // Act

        let actual = read_models(output.as_bytes()).unwrap();

        // Assert

        let expected = AiModel {
            id: "sonnet".into(),
            name: "Sonnet 5.6".into(),
        };
        assert_eq!(vec![expected], actual);
    }

    #[test]
    fn read_models_refused_returns_unreadable() {
        // Arrange

        let output = br#"{"type":"control_response","response":{"subtype":"error","error":"No"}}"#;

        // Act

        let actual = read_models(output);

        // Assert

        assert!(matches!(
            actual,
            Err(LocalAppError::Unreadable(LocalApp::ClaudeCode))
        ));
    }
}
