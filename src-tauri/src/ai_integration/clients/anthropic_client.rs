use rig::DynModel;
use rig::catalog::ModelFacts;
use rig::operation::Completion;
use rig::providers::anthropic::{Anthropic, CLAUDE_OPUS_5_5, PROVIDER_NAME};

/// The newest model rig knows, which newer ones are taken to work like.
const NEWEST_KNOWN_MODEL: &str = CLAUDE_OPUS_5_5;

/// Claude on the user's API key. What a chat sends again and again is cached, which costs a fraction.
pub fn anthropic_model(client: &Anthropic, model: String) -> DynModel<Completion> {
    let facts = facts(&model);
    let mut model = client.completion(model);
    model.wire = model.wire.with_facts(facts).with_prompt_caching();
    model.erase()
}

/// What `model` takes. Without it, rig refuses to ask a model it doesn't know for want of a reply limit, and
/// forces tool calls on it, which newer ones refuse.
fn facts(model: &str) -> ModelFacts {
    let known = ModelFacts::default();
    if known.for_model(PROVIDER_NAME, model).is_some() {
        return known;
    }
    match known.for_model(PROVIDER_NAME, NEWEST_KNOWN_MODEL) {
        Some(newest) => {
            let mut spec = newest.clone();
            spec.id = model.to_string();
            ModelFacts::new(spec)
        }
        None => known,
    }
}

#[cfg(test)]
mod tests {
    use rig::agent::AgentBuilder;
    use rig::extractor::ExtractorBuilder;
    use rig::providers::anthropic::AnthropicConfig;
    use schemars::JsonSchema;
    use serde::{Deserialize, Serialize};
    use serde_json::{Value, json};

    use crate::test_utils::serve_once;

    use super::*;

    #[derive(Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
    struct Title {
        title: String,
    }

    #[tokio::test]
    async fn extract_model_rig_does_not_know_forces_no_tool_and_sets_a_reply_limit() {
        // Arrange

        let reply = json!({
            "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-99",
            "content": [{"type": "text", "text": r#"{"title":"Osmosis"}"#}],
            "stop_reason": "end_turn", "usage": {"input_tokens": 1, "output_tokens": 1},
        });
        let (url, served) = serve_once("application/json", reply.to_string()).await;
        let client = AnthropicConfig::new("key")
            .with_base_url(url)
            .connect(rig::rig_reqwest::shared());
        let model = anthropic_model(&client, "claude-opus-99".into());
        let extractor =
            ExtractorBuilder::<Title>::from_agent_builder(AgentBuilder::new(model)).build();

        // Act

        let actual = extractor.extract("What is osmosis?").await.unwrap().output;

        // Assert

        assert_eq!("Osmosis", actual.title);
        let (headers, body) = served.await.unwrap();
        assert!(headers.contains("x-api-key: key"));
        assert_eq!("claude-opus-99", body["model"]);
        assert!(body["max_tokens"].as_u64().unwrap() >= 64_000);
        assert_eq!(Value::Null, body["tool_choice"]);
        assert_eq!(Value::Null, body["temperature"]);
        assert!(body.to_string().contains("cache_control"));
    }

    #[test]
    fn facts_known_model_returns_its_own() {
        // Arrange & Act

        let actual = facts("claude-haiku-4-5");

        // Assert

        let spec = actual.for_model(PROVIDER_NAME, "claude-haiku-4-5").unwrap();
        assert_eq!(Some(64_000), spec.max_output_tokens);
    }
}
