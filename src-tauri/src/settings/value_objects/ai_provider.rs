use std::fmt::Display;

use serde::{Deserialize, Serialize};

#[derive(Default, Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AiProvider {
    #[default]
    Ollama,
    OpenAI,
    OpenRouter,
    Gemini,
    /// Claude on the user's own API key.
    Anthropic,
    /// OpenAI's models on the user's ChatGPT plan, signed in to rather than paid for by API key.
    ChatGpt,
    /// Claude's models through the Claude Code the user installed and signed in to.
    ClaudeCode,
    /// The Antigravity the user installed and signed in to, on their Google account. For the chat only.
    Antigravity,
}

impl AiProvider {
    /// The model used until the user picks one, for a provider whose models are known beforehand.
    pub fn default_model(&self) -> Option<&'static str> {
        match self {
            AiProvider::ClaudeCode => Some("sonnet"),
            // Whichever is set in Antigravity.
            AiProvider::Antigravity => Some("default"),
            _ => None,
        }
    }

    /// Whether it's an app on this computer that Amber runs.
    pub fn is_local_app(&self) -> bool {
        matches!(self, AiProvider::ClaudeCode | AiProvider::Antigravity)
    }

    pub const ALL: [AiProvider; 8] = [
        AiProvider::Ollama,
        AiProvider::OpenAI,
        AiProvider::OpenRouter,
        AiProvider::Gemini,
        AiProvider::Anthropic,
        AiProvider::ChatGpt,
        AiProvider::ClaudeCode,
        AiProvider::Antigravity,
    ];

    /// The OS secret-store key holding this provider's API key, or `None` if it takes no key.
    pub fn api_key_secret(&self) -> Option<&'static str> {
        match self {
            AiProvider::Ollama
            | AiProvider::ChatGpt
            | AiProvider::ClaudeCode
            | AiProvider::Antigravity => None,
            AiProvider::OpenAI => Some("openai_api_key"),
            AiProvider::OpenRouter => Some("openrouter_api_key"),
            AiProvider::Gemini => Some("gemini_api_key"),
            AiProvider::Anthropic => Some("anthropic_api_key"),
        }
    }
}

impl Display for AiProvider {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let name = match self {
            AiProvider::Ollama => "Ollama",
            AiProvider::OpenAI => "OpenAI",
            AiProvider::OpenRouter => "OpenRouter",
            AiProvider::Gemini => "Gemini",
            AiProvider::Anthropic => "Anthropic",
            AiProvider::ChatGpt => "ChatGPT",
            AiProvider::ClaudeCode => "Claude Code",
            AiProvider::Antigravity => "Antigravity",
        };
        f.write_str(name)
    }
}
