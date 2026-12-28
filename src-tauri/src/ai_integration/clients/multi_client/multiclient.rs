use rig::DynModel;
use rig::agent::AgentBuilder;
use rig::extractor::ExtractorBuilder;
use rig::operation::Completion;
use schemars::JsonSchema;
use serde::{Serialize, de::DeserializeOwned};

#[cfg(not(test))]
use rig::providers::{
    anthropic::Anthropic,
    gemini::Gemini,
    ollama::Ollama,
    openai::{self, OpenAI},
    openrouter,
};

#[cfg(not(test))]
use crate::ai_integration::clients::anthropic_client::anthropic_model;
#[cfg(not(test))]
use crate::ai_integration::clients::chat_gpt_client::chat_gpt_client;
#[cfg(not(test))]
use crate::ai_integration::clients::claude_code::transport::claude_code_client;
#[cfg(not(test))]
use crate::ai_integration::clients::local_apps::program::LocalProgram;
#[cfg(test)]
use crate::ai_integration::clients::mock_client::MockClient;
use crate::ai_integration::clients::provider_error::ExtractionError;

/// Every AI call's temperature: the assistant's, title generation's and the recall coach's.
const DEFAULT_TEMPERATURE: f64 = 0.5;

/// The client of the provider picked in settings, building its models.
pub enum MultiClient {
    #[cfg(not(test))]
    Ollama(Ollama),
    #[cfg(not(test))]
    OpenAI(OpenAI),
    /// OpenRouter speaks OpenAI's API, so it's an OpenAI client with its own dialect.
    #[cfg(not(test))]
    OpenRouter(openai::OpenAI),
    #[cfg(not(test))]
    Gemini(Gemini),
    #[cfg(not(test))]
    Anthropic(Anthropic),
    #[cfg(not(test))]
    ChatGpt(OpenAI),
    #[cfg(not(test))]
    ClaudeCode(Anthropic),
    #[cfg(test)]
    Mock(MockClient),
}

impl MultiClient {
    #[cfg(not(test))]
    pub fn ollama() -> Self {
        Self::Ollama(Ollama::new())
    }

    #[cfg(not(test))]
    pub fn openai(api_key: String) -> Self {
        Self::OpenAI(OpenAI::new(api_key))
    }

    #[cfg(not(test))]
    pub fn openrouter(api_key: String) -> Self {
        Self::OpenRouter(openrouter::new(api_key))
    }

    #[cfg(not(test))]
    pub fn gemini(api_key: String) -> Self {
        Self::Gemini(Gemini::new(api_key))
    }

    #[cfg(not(test))]
    pub fn anthropic(api_key: String) -> Self {
        Self::Anthropic(Anthropic::new(api_key))
    }

    #[cfg(not(test))]
    pub fn chat_gpt(access_token: String) -> Self {
        Self::ChatGpt(chat_gpt_client(access_token))
    }

    #[cfg(not(test))]
    pub fn claude_code(program: LocalProgram) -> Self {
        Self::ClaudeCode(claude_code_client(program))
    }

    pub fn completion(&self, model: impl Into<String>) -> DynModel<Completion> {
        match self {
            // The native chat API, as `completion` is Ollama's OpenAI-compatible one.
            #[cfg(not(test))]
            Self::Ollama(client) => client.native_completion(model).erase(),
            #[cfg(not(test))]
            Self::OpenAI(client) => client.responses(model).erase(),
            #[cfg(not(test))]
            Self::OpenRouter(client) => client.completion(model).erase(),
            #[cfg(not(test))]
            Self::Gemini(client) => client.completion(model).erase(),
            #[cfg(not(test))]
            Self::Anthropic(client) => anthropic_model(client, model.into()),
            #[cfg(not(test))]
            Self::ChatGpt(client) => client.responses(model).erase(),
            #[cfg(not(test))]
            Self::ClaudeCode(client) => client.completion(model).erase(),
            #[cfg(test)]
            Self::Mock(client) => client.completion(model),
        }
    }

    /// An agent on `model` with Amber's defaults, the temperature only where the provider takes one.
    pub fn agent(&self, model: impl Into<String>) -> AgentBuilder {
        let builder = AgentBuilder::new(self.completion(model));
        if self.supports_temperature() {
            builder.temperature(DEFAULT_TEMPERATURE)
        } else {
            builder
        }
    }

    /// Asks `model` one question whose answer is a `T`, asking again up to `retries` times if it isn't.
    pub async fn extract<T>(
        &self,
        model: &str,
        preamble: &str,
        prompt: &str,
        retries: usize,
    ) -> Result<T, ExtractionError>
    where
        T: JsonSchema + DeserializeOwned + Serialize + Send + Sync + 'static,
    {
        // Added to the extractor, as it replaces the agent's own preamble with rig's.
        let extractor = ExtractorBuilder::<T>::from_agent_builder(self.agent(model))
            .append_preamble(preamble)
            .retries(retries)
            .build();
        Ok(extractor.extract(prompt).await?.output)
    }

    /// OpenAI's reasoning models, ChatGPT plans and Claude reject `temperature`, and Claude Code can't set it.
    fn supports_temperature(&self) -> bool {
        #[cfg(not(test))]
        return !matches!(
            self,
            Self::OpenAI(_) | Self::Anthropic(_) | Self::ChatGpt(_) | Self::ClaudeCode(_)
        );
        #[cfg(test)]
        true
    }
}
