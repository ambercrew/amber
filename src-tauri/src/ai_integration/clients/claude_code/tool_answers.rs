use std::collections::HashMap;

use async_trait::async_trait;
use serde_json::Value;
use tokio::sync::watch;

use crate::ai_integration::clients::claude_code::prompt::ToolAnswer;
use crate::ai_integration::clients::local_apps::tool_server::{ToolOutput, ToolRunner};

/// What rig's agent, which sees the same calls in the reply, made of them.
pub struct ToolAnswers(watch::Sender<HashMap<String, ToolOutput>>);

/// Runs no tool itself: a call waits until its answer is given.
pub struct AnswerWaiter(watch::Receiver<HashMap<String, ToolOutput>>);

impl ToolAnswers {
    pub fn new() -> (Self, AnswerWaiter) {
        let (answers, receiver) = watch::channel(HashMap::new());
        (Self(answers), AnswerWaiter(receiver))
    }

    pub fn give(&self, answer: ToolAnswer) {
        self.0.send_modify(|answers| {
            answers.insert(answer.call_id, answer.output);
        });
    }
}

#[async_trait]
impl ToolRunner for AnswerWaiter {
    async fn run(&self, call: &Value) -> Option<ToolOutput> {
        let call_id = call["_meta"]["claudecode/toolUseId"]
            .as_str()
            .unwrap_or_default();
        let mut answers = self.0.clone();
        let answers = answers
            .wait_for(|answers| answers.contains_key(call_id))
            .await
            .ok()?;
        answers.get(call_id).cloned()
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use serde_json::json;

    use super::*;

    #[tokio::test]
    async fn run_waits_for_its_own_answer() {
        // Arrange

        let (answers, waiter) = ToolAnswers::new();
        let answer = |call_id: &str, text: &str| ToolAnswer {
            call_id: call_id.into(),
            output: ToolOutput {
                text: text.into(),
                is_error: false,
            },
        };
        let call = json!({"_meta": {"claudecode/toolUseId": "second"}});
        let running = waiter.run(&call);
        tokio::pin!(running);

        // Act

        answers.give(answer("first", "Wrong"));
        let early = tokio::time::timeout(Duration::from_millis(50), &mut running).await;
        answers.give(answer("second", "Right"));
        let actual = running.await;

        // Assert

        assert!(early.is_err());
        assert_eq!("Right", actual.unwrap().text);
    }
}
