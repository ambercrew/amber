use std::collections::{HashMap, hash_map::Entry};
use std::sync::Arc;

use async_trait::async_trait;
use chrono::Utc;
use injector_derive::ScopeInjectable;
use rig::tool::ToolContext;
use uuid::Uuid;

use crate::ai_integration::dto::resolve_tool_approval_request_dto::ApprovalDecision;
use crate::ai_integration::entities::message::{
    ApprovalStatus, Message, MessageContent, ToolApproval, ToolCallContent,
};
use crate::ai_integration::repositories::ai_repository::AiRepository;
use crate::ai_integration::services::tool_approval_resolver::{
    ToolApprovalResolver, ToolApprovalResolverError,
};
use crate::ai_integration::services::tools_provider::ToolsProvider;
use crate::ai_integration::tools::app_tools::{AppTools, ToolCallDescription};
use crate::elements::value_objects::element_id::ElementId;

#[derive(ScopeInjectable)]
pub struct DefaultToolApprovalResolver {
    ai_repository: Arc<dyn AiRepository>,
    tools_provider: Arc<dyn ToolsProvider>,
}

#[async_trait]
impl ToolApprovalResolver for DefaultToolApprovalResolver {
    async fn resolve(
        &self,
        message_id: Uuid,
        decision: ApprovalDecision,
    ) -> Result<Message, ToolApprovalResolverError> {
        let mut message = self.ai_repository.get_message_by_id(message_id).await?;

        let MessageContent::ToolCall(ToolCallContent {
            name,
            arguments,
            approval: Some(approval),
            ..
        }) = message.content_mut()
        else {
            return Err(ToolApprovalResolverError::NotAwaitingApproval);
        };
        let decided_from = match decision {
            ApprovalDecision::UndoRejection => ApprovalStatus::Rejected,
            _ => ApprovalStatus::Pending,
        };
        if approval.status != decided_from {
            return Err(ToolApprovalResolverError::AlreadyResolved);
        }

        *approval = match decision {
            ApprovalDecision::Approve { arguments: edited } => {
                let edited = edited.filter(|edited| edited != arguments);
                let tools = self.tools_provider.get_tools(&approval.context).await?;
                let is_edited = edited.is_some();
                if let Some(edited) = edited {
                    tools
                        .validate(name, &edited)
                        .map_err(ToolApprovalResolverError::InvalidArguments)?;
                    *arguments = edited;
                }
                let result = tools
                    .into_tool_set()
                    .execute(name, arguments.to_string(), &mut ToolContext::default())
                    .await;
                if let Some(error) = result.error().or(result.refusal()) {
                    return Err(ToolApprovalResolverError::ToolFailed(
                        error.message().to_string(),
                    ));
                }

                ToolApproval {
                    status: ApprovalStatus::Approved,
                    output: Some(result.output().render()),
                    edited: is_edited,
                    ..approval.clone()
                }
            }
            ApprovalDecision::Reject { reason } => ToolApproval {
                status: ApprovalStatus::Rejected,
                rejection_reason: reason
                    .map(|reason| reason.trim().to_string())
                    .filter(|reason| !reason.is_empty()),
                rejected_at: Some(Utc::now()),
                ..approval.clone()
            },
            ApprovalDecision::UndoRejection => ToolApproval::pending(approval.context.clone()),
        };

        self.ai_repository.upsert_message(&message).await?;

        Ok(message)
    }

    async fn describe(
        &self,
        tool_call: &ToolCallContent,
    ) -> Result<ToolCallDescription, ToolApprovalResolverError> {
        self.describe_with(tool_call, &mut HashMap::new()).await
    }

    async fn describe_all(
        &self,
        messages: &[Message],
    ) -> Result<Vec<ToolCallDescription>, ToolApprovalResolverError> {
        let mut contexts = HashMap::new();
        let mut descriptions = Vec::with_capacity(messages.len());
        for message in messages {
            descriptions.push(match message.content() {
                MessageContent::ToolCall(call) => self.describe_with(call, &mut contexts).await?,
                _ => ToolCallDescription::default(),
            });
        }
        Ok(descriptions)
    }
}

/// What a saved context gives, to describe the calls made in it.
struct RestoredContext {
    tools: AppTools,
    open_element: Option<ElementId>,
}

impl DefaultToolApprovalResolver {
    /// `contexts` holds those restored so far, by their JSON.
    async fn describe_with(
        &self,
        tool_call: &ToolCallContent,
        contexts: &mut HashMap<String, RestoredContext>,
    ) -> Result<ToolCallDescription, ToolApprovalResolverError> {
        let Some(approval) = &tool_call.approval else {
            return Ok(ToolCallDescription::default());
        };
        let output = match approval.status {
            ApprovalStatus::Approved => approval.output.as_deref(),
            _ => None,
        };
        let context = match contexts.entry(approval.context.to_string()) {
            Entry::Occupied(entry) => entry.into_mut(),
            Entry::Vacant(entry) => entry.insert(RestoredContext {
                tools: self.tools_provider.get_tools(&approval.context).await?,
                open_element: self.tools_provider.open_element(&approval.context).await?,
            }),
        };
        Ok(ToolCallDescription {
            open_element: context.open_element,
            ..context
                .tools
                .describe(&tool_call.name, &tool_call.arguments, output)
        })
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use injector::{injector::Injector, register_scope};
    use rig::tool::Tool;
    use serde::Deserialize;
    use serde_json::{Value, json};
    use thiserror::Error;

    use crate::{
        ai_integration::{
            entities::chat::Chat,
            services::tools_provider::ToolsProviderError,
            tools::{app_tool::AppTool, app_tools::ApprovalMarkdown},
        },
        infrastructure::repositories::sqlite::sqlite_ai_repository::SqliteAiRepository,
        test_utils::create_test_injector,
    };

    use super::*;

    const TOOL_NAME: &str = "test_tool";

    type Runs = Arc<Mutex<Vec<Value>>>;

    #[derive(Deserialize)]
    struct TestToolArgs {
        fail: bool,
        #[serde(default)]
        invalid: bool,
    }

    #[derive(Error, Debug)]
    #[error("The test tool failed")]
    struct TestToolError;

    /// Records the context of each run, failing when its arguments ask it to.
    struct TestTool {
        context: Value,
        runs: Runs,
    }

    impl Tool for TestTool {
        const NAME: &'static str = TOOL_NAME;

        type Error = TestToolError;
        type Args = TestToolArgs;
        type Output = String;

        fn description(&self) -> String {
            String::new()
        }

        fn parameters(&self) -> Value {
            json!({})
        }

        async fn call(
            &self,
            _context: &mut ToolContext,
            args: Self::Args,
        ) -> Result<Self::Output, Self::Error> {
            if args.fail {
                return Err(TestToolError);
            }
            self.runs.lock().unwrap().push(self.context.clone());
            Ok("Done.".to_string())
        }
    }

    impl AppTool for TestTool {
        const REQUIRES_APPROVAL: bool = true;

        fn validate(args: &Self::Args) -> Result<(), String> {
            if args.invalid {
                return Err("Invalid".to_string());
            }
            Ok(())
        }

        fn approval_markdown(&self, args: &Self::Args) -> Option<String> {
            Some(format!("Run with {} (fail: {})", self.context, args.fail))
        }

        fn approved_markdown(&self, _args: &Self::Args, output: &Self::Output) -> Option<String> {
            Some(format!("It said: {output}"))
        }
    }

    struct TestToolsProvider {
        runs: Runs,
        /// The contexts tools were built for.
        built: Runs,
    }

    #[async_trait]
    impl ToolsProvider for TestToolsProvider {
        async fn capture_context(
            &self,
            _chat_id: Uuid,
            _element_id: Option<ElementId>,
        ) -> Result<Value, ToolsProviderError> {
            Ok(Value::Null)
        }

        async fn open_element(
            &self,
            _context: &Value,
        ) -> Result<Option<ElementId>, ToolsProviderError> {
            Ok(None)
        }

        async fn get_tools(&self, context: &Value) -> Result<AppTools, ToolsProviderError> {
            self.built.lock().unwrap().push(context.clone());
            Ok(AppTools::default().tool(TestTool {
                context: context.clone(),
                runs: self.runs.clone(),
            }))
        }
    }

    async fn initialize_test_injector(runs: Runs) -> Injector {
        initialize_test_injector_with(TestToolsProvider {
            runs,
            built: Runs::default(),
        })
        .await
    }

    async fn initialize_test_injector_with(tools_provider: TestToolsProvider) -> Injector {
        let mut injector = create_test_injector().await;

        injector.register_singleton::<dyn ToolsProvider>(Arc::new(tools_provider));
        register_scope!(injector, dyn AiRepository, SqliteAiRepository);
        register_scope!(
            injector,
            dyn ToolApprovalResolver,
            DefaultToolApprovalResolver
        );

        injector
    }

    async fn insert_tool_call(
        ai_repository: &Arc<dyn AiRepository>,
        arguments: Value,
        approval: ToolApproval,
    ) -> Uuid {
        let chat = Chat::new(None, "Chat".to_string());
        ai_repository.upsert_chat(&chat).await.unwrap();

        let message = Message::new(
            None,
            chat.id(),
            MessageContent::ToolCall(ToolCallContent {
                id: "tc-1".to_string(),
                name: TOOL_NAME.to_string(),
                arguments,
                approval: Some(approval),
                invalid: false,
            }),
        );
        ai_repository.upsert_message(&message).await.unwrap();
        message.id()
    }

    fn approval(message: &Message) -> ToolApproval {
        match message.content() {
            MessageContent::ToolCall(ToolCallContent {
                approval: Some(approval),
                ..
            }) => approval.clone(),
            other => panic!("Expected a tool call awaiting approval, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn resolve_approved_pending_call_ran_tool_with_its_context_and_recorded_output() {
        // Arrange

        let runs = Runs::default();
        let injector = initialize_test_injector(runs.clone()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let context = json!({ "elementId": "element-1" });
        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": false }),
            ToolApproval::pending(context.clone()),
        )
        .await;

        // Act

        let actual = resolver.resolve(message_id, approve()).await.unwrap();

        // Assert

        let expected = ToolApproval {
            context: context.clone(),
            status: ApprovalStatus::Approved,
            output: Some("Done.".to_string()),
            edited: false,
            rejection_reason: None,
            rejected_at: None,
        };
        assert_eq!(expected, approval(&actual));
        let persisted = ai_repository.get_message_by_id(message_id).await.unwrap();
        assert_eq!(expected, approval(&persisted));
        assert_eq!(vec![context], *runs.lock().unwrap());
    }

    fn approve() -> ApprovalDecision {
        ApprovalDecision::Approve { arguments: None }
    }

    #[tokio::test]
    async fn resolve_approved_with_edited_arguments_ran_and_saved_them() {
        // Arrange

        let runs = Runs::default();
        let injector = initialize_test_injector(runs.clone()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;
        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": true }),
            ToolApproval::pending(Value::Null),
        )
        .await;
        let edited = json!({ "fail": false });

        // Act

        let decision = ApprovalDecision::Approve {
            arguments: Some(edited.clone()),
        };
        resolver.resolve(message_id, decision).await.unwrap();

        // Assert

        let persisted = ai_repository.get_message_by_id(message_id).await.unwrap();
        assert!(approval(&persisted).edited);
        assert!(matches!(
            persisted.content(),
            MessageContent::ToolCall(call) if call.arguments == edited
        ));
        assert_eq!(1, runs.lock().unwrap().len());
    }

    #[tokio::test]
    async fn resolve_approved_with_invalid_edit_returned_error_and_stayed_pending() {
        // Arrange

        let runs = Runs::default();
        let injector = initialize_test_injector(runs.clone()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;
        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": false }),
            ToolApproval::pending(Value::Null),
        )
        .await;

        // Act

        let decision = ApprovalDecision::Approve {
            arguments: Some(json!({ "fail": false, "invalid": true })),
        };
        let actual = resolver.resolve(message_id, decision).await;

        // Assert

        assert!(matches!(
            actual,
            Err(ToolApprovalResolverError::InvalidArguments(_))
        ));
        let persisted = ai_repository.get_message_by_id(message_id).await.unwrap();
        assert_eq!(ApprovalStatus::Pending, approval(&persisted).status);
        assert!(runs.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn resolve_rejected_with_a_reason_saved_it() {
        // Arrange

        let injector = initialize_test_injector(Runs::default()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;
        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": false }),
            ToolApproval::pending(Value::Null),
        )
        .await;

        // Act

        let decision = ApprovalDecision::Reject {
            reason: Some(" Make it shorter ".into()),
        };
        let actual = resolver.resolve(message_id, decision).await.unwrap();

        // Assert

        assert_eq!(
            Some("Make it shorter".to_string()),
            approval(&actual).rejection_reason
        );
        assert!(approval(&actual).rejected_at.is_some());
    }

    #[tokio::test]
    async fn resolve_rejected_pending_call_marked_rejected_without_running_tool() {
        // Arrange

        let runs = Runs::default();
        let injector = initialize_test_injector(runs.clone()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": false }),
            ToolApproval::pending(Value::Null),
        )
        .await;

        // Act

        let actual = resolver
            .resolve(message_id, ApprovalDecision::Reject { reason: None })
            .await
            .unwrap();

        // Assert

        assert_eq!(ApprovalStatus::Rejected, approval(&actual).status);
        assert!(runs.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn resolve_approved_call_whose_tool_failed_returned_error_and_stayed_pending() {
        // Arrange

        let injector = initialize_test_injector(Runs::default()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": true }),
            ToolApproval::pending(Value::Null),
        )
        .await;

        // Act

        let actual = resolver.resolve(message_id, approve()).await;

        // Assert

        assert!(matches!(
            actual,
            Err(ToolApprovalResolverError::ToolFailed(_))
        ));
        let persisted = ai_repository.get_message_by_id(message_id).await.unwrap();
        assert_eq!(ApprovalStatus::Pending, approval(&persisted).status);
    }

    #[tokio::test]
    async fn resolve_already_resolved_call_returned_already_resolved_error() {
        // Arrange

        let runs = Runs::default();
        let injector = initialize_test_injector(runs.clone()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": false }),
            ToolApproval {
                status: ApprovalStatus::Rejected,
                ..ToolApproval::pending(Value::Null)
            },
        )
        .await;

        // Act

        let actual = resolver.resolve(message_id, approve()).await;

        // Assert

        assert!(matches!(
            actual,
            Err(ToolApprovalResolverError::AlreadyResolved)
        ));
        assert!(runs.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn resolve_undone_rejection_awaited_approval_again_and_forgot_its_reason() {
        // Arrange

        let runs = Runs::default();
        let injector = initialize_test_injector(runs.clone()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let context = json!({ "elementId": "element-1" });
        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": false }),
            ToolApproval::pending(context.clone()),
        )
        .await;
        let reject = ApprovalDecision::Reject {
            reason: Some("Shorter".to_string()),
        };
        resolver.resolve(message_id, reject).await.unwrap();

        // Act

        resolver
            .resolve(message_id, ApprovalDecision::UndoRejection)
            .await
            .unwrap();

        // Assert

        let persisted = ai_repository.get_message_by_id(message_id).await.unwrap();
        assert_eq!(ToolApproval::pending(context), approval(&persisted));
        assert!(runs.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn resolve_undone_rejection_of_an_approved_call_returned_already_resolved_error() {
        // Arrange

        let injector = initialize_test_injector(Runs::default()).await;
        let scope = injector.start_scope();
        let ai_repository = scope.resolve::<dyn AiRepository>().await;
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let message_id = insert_tool_call(
            &ai_repository,
            json!({ "fail": false }),
            ToolApproval::pending(Value::Null),
        )
        .await;
        resolver.resolve(message_id, approve()).await.unwrap();

        // Act

        let actual = resolver
            .resolve(message_id, ApprovalDecision::UndoRejection)
            .await;

        // Assert

        assert!(matches!(
            actual,
            Err(ToolApprovalResolverError::AlreadyResolved)
        ));
    }

    fn tool_call(approval: Option<ToolApproval>) -> ToolCallContent {
        ToolCallContent {
            id: "tc-1".to_string(),
            name: TOOL_NAME.to_string(),
            arguments: json!({ "fail": false }),
            approval,
            invalid: false,
        }
    }

    #[tokio::test]
    async fn describe_call_awaiting_approval_written_by_tool_built_from_saved_context() {
        // Arrange

        let injector = initialize_test_injector(Runs::default()).await;
        let scope = injector.start_scope();
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let call = tool_call(Some(ToolApproval::pending(
            json!({ "elementId": "element-1" }),
        )));

        // Act

        let actual = resolver.describe(&call).await.unwrap();

        // Assert

        assert_eq!(
            Some(ApprovalMarkdown {
                request: r#"Run with {"elementId":"element-1"} (fail: false)"#.to_string(),
                result: None,
            }),
            actual.approval
        );
    }

    #[tokio::test]
    async fn describe_approved_call_added_result_written_from_its_output() {
        // Arrange

        let injector = initialize_test_injector(Runs::default()).await;
        let scope = injector.start_scope();
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let call = tool_call(Some(ToolApproval {
            status: ApprovalStatus::Approved,
            output: Some("Done.".to_string()),
            ..ToolApproval::pending(Value::Null)
        }));

        // Act

        let actual = resolver.describe(&call).await.unwrap();

        // Assert

        assert_eq!(
            Some("It said: Done.".to_string()),
            actual.approval.and_then(|markdown| markdown.result)
        );
    }

    #[tokio::test]
    async fn describe_call_without_approval_returned_default() {
        // Arrange

        let injector = initialize_test_injector(Runs::default()).await;
        let scope = injector.start_scope();
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        // Act

        let actual = resolver.describe(&tool_call(None)).await.unwrap();

        // Assert

        assert_eq!(ToolCallDescription::default(), actual);
    }

    #[tokio::test]
    async fn describe_all_calls_sharing_a_context_built_its_tools_once() {
        // Arrange

        let built = Runs::default();
        let injector = initialize_test_injector_with(TestToolsProvider {
            runs: Runs::default(),
            built: built.clone(),
        })
        .await;
        let scope = injector.start_scope();
        let resolver = scope.resolve::<dyn ToolApprovalResolver>().await;

        let call_in = |context: Value| {
            let call = tool_call(Some(ToolApproval::pending(context)));
            Message::new(None, Uuid::new_v4(), MessageContent::ToolCall(call))
        };
        let messages = [
            call_in(json!(1)),
            Message::new(None, Uuid::new_v4(), MessageContent::Human("Hi".into())),
            call_in(json!(2)),
            call_in(json!(1)),
        ];

        // Act

        let actual = resolver.describe_all(&messages).await.unwrap();

        // Assert

        let requests: Vec<_> = actual
            .into_iter()
            .map(|description| description.approval.map(|markdown| markdown.request))
            .collect();
        let request = |context: i32| Some(format!("Run with {context} (fail: false)"));
        assert_eq!(vec![request(1), None, request(2), request(1)], requests);
        assert_eq!(vec![json!(1), json!(2)], *built.lock().unwrap());
    }
}
