use rig::DynModel;
use rig::agent::AgentBuilder;
use rig::operation::Completion;

#[cfg(not(test))]
use rig::providers::{
    gemini::Gemini,
    ollama::Ollama,
    openai::{self, OpenAI},
    openrouter,
};

#[cfg(test)]
use crate::ai_integration::clients::mock_client::MockClient;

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

    /// OpenAI's reasoning models reject `temperature`, so it's left at the model's default.
    fn supports_temperature(&self) -> bool {
        #[cfg(not(test))]
        return !matches!(self, Self::OpenAI(_));
        #[cfg(test)]
        true
    }
}
