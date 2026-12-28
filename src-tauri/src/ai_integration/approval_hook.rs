use std::collections::HashMap;
use std::sync::Arc;

use rig::agent::{AgentHook, DispatchAction, DispatchEvent, HookContext};
use serde_json::Value;

use crate::ai_integration::entities::message::ToolApproval;
use crate::ai_integration::prompts::{approval_result_text, invalid_call_text};

/// Says what's wrong with a call's arguments, for the model to fix.
pub type ArgumentsValidator = fn(&Value) -> Result<(), String>;

/// Holds back calls to tools that need approval; `ToolApprovalResolver` runs them once approved.
#[derive(Clone, Default)]
pub struct ApprovalHook {
    /// The tools needing approval, by name.
    validators: Arc<HashMap<&'static str, ArgumentsValidator>>,
}

impl ApprovalHook {
    pub fn new(validators: HashMap<&'static str, ArgumentsValidator>) -> Self {
        Self {
            validators: Arc::new(validators),
        }
    }

    /// Whether the user is asked about the call: its tool needs approval, and it could run if approved.
    pub fn awaits_approval(&self, tool_name: &str, arguments: &Value) -> bool {
        self.validators
            .get(tool_name)
            .is_some_and(|validate| validate(arguments).is_ok())
    }

    /// What a call that doesn't run now returns instead: that the user is being asked, or what's wrong with it.
    pub fn held_back(&self, tool_name: &str, arguments: &Value) -> Option<String> {
        let validate = self.validators.get(tool_name)?;
        Some(match validate(arguments) {
            Ok(()) => approval_result_text(&ToolApproval::pending(Value::Null)),
            Err(reason) => invalid_call_text(&reason),
        })
    }

    /// Whether the call went back to the model for its arguments, without running or asking the user.
    pub fn is_invalid(&self, tool_name: &str, arguments: &Value) -> bool {
        self.validators
            .get(tool_name)
            .is_some_and(|validate| validate(arguments).is_err())
    }
}

impl AgentHook for ApprovalHook {
    async fn on_dispatch(&self, _ctx: &HookContext, event: DispatchEvent<'_>) -> DispatchAction {
        let arguments = event
            .tool_args()
            .and_then(|arguments| serde_json::from_str(arguments).ok())
            .unwrap_or_default();
        match event
            .tool_name()
            .and_then(|name| self.held_back(name, &arguments))
        {
            Some(text) => DispatchAction::skip(text),
            None => DispatchAction::Proceed,
        }
    }
}
