use std::sync::Arc;

use rig::completion::ToolDefinition;
use serde_json::{Value, json};

use crate::ai_integration::clients::local_apps::tool_server::SERVER_NAME;

pub const AGENT_NAME: &str = "amber";

/// Leaves out everything Antigravity gives an agent for coding: no files, commands or web, and no prompt of
/// its own: https://antigravity.google/docs/subagents
const SETTINGS: &str = "\
description: Amber's tutor
excludeDefaultComponents: true
tools: []
mainAgent: true
subagent: false
commandExecutionPolicy: \"off\"";

/// The file that defines Amber's tutor to Antigravity. It lists the tools, as Antigravity only names a
/// server's tools to an agent with its own prompt.
pub fn agent_file(instructions: &str, tools: &[Arc<ToolDefinition>]) -> String {
    let tools: Vec<Value> = tools
        .iter()
        .map(|tool| {
            json!({
                "ToolName": tool.name.to_string(),
                "description": tool.description,
                "Arguments": tool.parameters,
            })
        })
        .collect();
    format!(
        "---\nname: {AGENT_NAME}\n{SETTINGS}\n---\n{instructions}\n\n# Tools\n\nThese are all the tools you \
have. Call each through `call_mcp_tool`, with \"{SERVER_NAME}\" as its ServerName:\n\n{}\n",
        Value::from(tools)
    )
}
