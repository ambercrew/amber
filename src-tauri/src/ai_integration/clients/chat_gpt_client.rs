use rig::http_client::{self, Bytes, Exchange, HeaderMap, HttpMiddleware};
use rig::providers::chatgpt;
use rig::providers::openai::{OpenAI, OpenAIConfig, wire::Dialect};
use rig::wasm_compat::WasmBoxedFuture;
use serde_json::{Value, json};

/// The public API, which takes a ChatGPT plan's tokens too.
pub const CHAT_GPT_API_URL: &str = "https://api.openai.com/v1";

const TOOL_NAMESPACE: &str = "amber";

/// OpenAI's Responses API paid for by the user's ChatGPT plan.
#[cfg(not(test))]
pub fn chat_gpt_client(access_token: String) -> OpenAI {
    client_at(CHAT_GPT_API_URL, access_token)
}

fn client_at(base_url: &str, access_token: String) -> OpenAI {
    OpenAIConfig::with_key(&dialect(), access_token)
        .with_base_url(base_url)
        .connect(rig::rig_reqwest::shared().with_middleware(ToolNamespace))
}

/// rig's ChatGPT dialect already streams every reply, stores nothing and leaves out what a plan refuses.
/// It's made for Codex's private endpoint though, so what identifies a request as Codex goes.
fn dialect() -> Dialect {
    let mut dialect = chatgpt::DIALECT;
    dialect.quirks.identity = None;
    dialect.quirks.session_header = None;
    dialect.quirks.default_instructions = None;
    dialect
}

/// Puts the tools in a namespace, as a plan takes them only so, and names it on the calls in the history.
struct ToolNamespace;

impl HttpMiddleware for ToolNamespace {
    fn before_request_body<'a>(
        &'a self,
        _exchange: Exchange<'a>,
        _headers: &'a HeaderMap,
        body: Bytes,
    ) -> WasmBoxedFuture<'a, http_client::Result<Bytes>> {
        Box::pin(async move {
            Ok(match serde_json::from_slice(&body) {
                Ok(request) => with_tool_namespace(request).to_string().into(),
                Err(_) => body,
            })
        })
    }
}

fn with_tool_namespace(mut request: Value) -> Value {
    if let Some(tools) = request.get_mut("tools") {
        *tools = json!([{
            "type": "namespace",
            "name": TOOL_NAMESPACE,
            "description": "What Amber, the user's learning app, lets you do.",
            "tools": tools.take(),
        }]);
    }
    for item in request["input"].as_array_mut().into_iter().flatten() {
        if item["type"] == "function_call" {
            item["namespace"] = json!(TOOL_NAMESPACE);
        }
    }
    request
}

#[cfg(test)]
mod tests {
    use rig::agent::AgentBuilder;
    use rig::extractor::ExtractorBuilder;
    use schemars::JsonSchema;
    use serde::{Deserialize, Serialize};
    use tokio::task::JoinHandle;

    use crate::ai_integration::clients::provider_error::ProviderError;
    use crate::test_utils::serve_once;

    use super::*;

    #[derive(Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
    struct Title {
        title: String,
    }

    /// Answers one request with `events` as an event stream.
    async fn serve_events(events: Vec<Value>) -> (String, JoinHandle<(String, Value)>) {
        let answer = events
            .iter()
            .map(|event| {
                let name = event["type"].as_str().unwrap();
                format!("event: {name}\ndata: {event}\n\n")
            })
            .collect();
        serve_once("text/event-stream", answer).await
    }

    fn response(status: &str, output: Value) -> Value {
        json!({
            "id": "resp_1", "object": "response", "created_at": 1, "status": status,
            "model": "gpt-6.2-sol", "output": output,
            // The API repeats the request's tools, namespace included.
            "tools": [{"type": "namespace", "name": "amber", "description": "", "tools": []}],
        })
    }

    #[tokio::test]
    async fn extract_tool_call_in_namespace_returns_its_arguments() {
        // Arrange

        let call = json!({
            "type": "function_call", "id": "fc_1", "call_id": "call_1", "status": "completed",
            "namespace": "amber", "name": "submit", "arguments": r#"{"title":"Photosynthesis"}"#,
        });
        let (url, served) = serve_events(vec![
            json!({"type": "response.output_item.done", "sequence_number": 0, "output_index": 0, "item": call}),
            json!({"type": "response.completed", "sequence_number": 1, "response": response("completed", json!([call]))}),
        ])
        .await;
        let model = client_at(&url, "token".into())
            .responses("gpt-6.2-sol")
            .erase();
        let extractor =
            ExtractorBuilder::<Title>::from_agent_builder(AgentBuilder::new(model)).build();

        // Act

        let actual = extractor
            .extract("How do plants eat?")
            .await
            .unwrap()
            .output;

        // Assert

        assert_eq!("Photosynthesis", actual.title);
        let (headers, body) = served.await.unwrap();
        assert!(headers.contains("authorization: bearer token"));
        assert!(!headers.contains("originator"));
        assert_eq!(json!(false), body["store"]);
        assert_eq!(json!(true), body["stream"]);
        assert_eq!("namespace", body["tools"][0]["type"]);
        assert_eq!("submit", body["tools"][0]["tools"][0]["name"]);
        for refused in ["temperature", "max_output_tokens", "metadata", "user"] {
            assert!(body.get(refused).is_none(), "{refused} was sent");
        }
    }

    #[tokio::test]
    async fn prompt_plan_used_up_returns_how_to_manage_usage() {
        // Arrange

        let mut failed = response("failed", json!([]));
        failed["error"] = json!({
            "code": "subscription_sharing_usage_limit_exceeded", "message": "Limit exceeded.",
        });
        let (url, _served) = serve_events(vec![
            json!({"type": "response.failed", "sequence_number": 0, "response": failed}),
        ])
        .await;
        let model = client_at(&url, "token".into())
            .responses("gpt-6.2-sol")
            .erase();
        let agent = AgentBuilder::new(model)
            .preamble("You are a tutor.")
            .build();

        // Act

        let error = agent.prompt("Hello").await.unwrap_err();

        // Assert

        let actual = ProviderError::from(error).to_string();
        assert!(actual.contains("chatgpt.com/settings/usage"), "{actual}");
    }

    #[test]
    fn with_tool_namespace_call_in_history_named_its_namespace() {
        // Arrange

        let request = json!({"input": [
            {"type": "message", "role": "user"},
            {"type": "function_call", "name": "search_library"},
        ]});

        // Act

        let actual = with_tool_namespace(request);

        // Assert

        assert_eq!(Value::Null, actual["input"][0]["namespace"]);
        assert_eq!("amber", actual["input"][1]["namespace"]);
        assert_eq!(None, actual.get("tools"));
    }
}
