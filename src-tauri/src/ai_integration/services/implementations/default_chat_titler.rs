use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::ai_integration::entities::chat::Chat;
use crate::ai_integration::entities::message::MessageContent;
use crate::ai_integration::json_schemas::generate_title::GenerateTitle;
use crate::ai_integration::repositories::ai_repository::AiRepository;
use crate::ai_integration::services::ai_client_provider::{
    AiClientProvider, AiClientProviderError,
};
use crate::ai_integration::services::chat_titler::{ChatTitleJob, ChatTitler, ChatTitlerError};

const PREAMBLE: &str = "\
You are a chat naming assistant for the **Amber** app. Your task is to \
generate a title for a conversation based on the user's first message, so the \
user can recognize it later in a list of chats. Keep it short and specific \
(at most 6 words), name its subject rather than describe the request, and \
write it in the language of the user's message. Don't use quotes, emoji or \
trailing punctuation.";

#[derive(ScopeInjectable)]
pub struct DefaultChatTitler {
    ai_client_provider: Arc<dyn AiClientProvider>,
    ai_repository: Arc<dyn AiRepository>,
}

#[async_trait]
impl ChatTitler for DefaultChatTitler {
    async fn prepare_title(&self, chat_id: Uuid) -> Result<Option<ChatTitleJob>, ChatTitlerError> {
        let messages = self
            .ai_repository
            .get_chat_messages_ordered(chat_id)
            .await?;
        let mut prompts = messages
            .iter()
            .filter_map(|message| match message.content() {
                // One with only pictures has nothing to title the chat from.
                MessageContent::Human(prompt) if !prompt.trim().is_empty() => Some(prompt),
                _ => None,
            });
        let (Some(prompt), None) = (prompts.next(), prompts.next()) else {
            return Ok(None);
        };
        let chat = self.ai_repository.get_chat_by_id(chat_id).await?;
        if !chat.is_titled_from(prompt) {
            return Ok(None);
        }
        let client = match self.ai_client_provider.get_client().await {
            // It keeps the first words of the prompt as its title.
            Err(AiClientProviderError::ChatOnly(_)) => return Ok(None),
            client => client?,
        };
        Ok(Some(ChatTitleJob {
            chat_id,
            client,
            model: self.ai_client_provider.get_completion_model_name().await?,
            prompt: prompt.clone(),
        }))
    }

    async fn save_title(&self, job: &ChatTitleJob, title: &str) -> Result<bool, ChatTitlerError> {
        let mut chat: Chat = self.ai_repository.get_chat_by_id(job.chat_id).await?;
        if title.is_empty() || !chat.is_titled_from(&job.prompt) {
            return Ok(false);
        }
        chat.set_title(title.to_string());
        self.ai_repository.upsert_chat(&chat).await?;
        Ok(true)
    }
}

impl ChatTitleJob {
    /// Asks the model for the title.
    pub async fn run(&self) -> Result<String, ChatTitlerError> {
        let prompt = format!("User message: {}", self.prompt);
        let answer: GenerateTitle = self
            .client
            .extract(&self.model, PREAMBLE, &prompt, 0)
            .await?;
        Ok(answer.title.trim().to_string())
    }
}

#[cfg(test)]
mod tests {
    use injector::{injector::Injector, register_scope};
    use rig::message::{AssistantContent, Message as RigMessage, ToolName, UserContent};
    use tokio::sync::Mutex;

    use crate::{
        ai_integration::{
            clients::mock_client::MockClient, entities::message::Message,
            services::implementations::default_ai_client_provider::DefaultAiClientProvider,
        },
        infrastructure::repositories::{
            disk::disk_settings_repository::DiskSettingsRepository,
            sqlite::sqlite_ai_repository::SqliteAiRepository,
        },
        settings::{
            entities::settings::Settings, repositories::settings_repository::SettingsRepository,
            value_objects::settings_profile::SettingsProfile,
        },
        test_utils::{create_temp_directory, create_test_injector},
    };

    use super::*;

    const PROMPT: &str = "User prompt";

    /// An app whose AI titles a chat starting with `PROMPT` "Chat title".
    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;

        let mut settings = Settings::new(create_temp_directory().await, SettingsProfile::Default);
        settings.enable_ai = true;
        let mock_client = MockClient {
            completion_fn: Arc::new(Some(Box::new(|request| {
                let instructions = request.system_instructions().unwrap_or_default();
                assert!(instructions.contains(PREAMBLE));
                let Some(RigMessage::User { content }) =
                    request.chat_history.last().map(Arc::as_ref)
                else {
                    panic!("Expected the user's message");
                };
                assert!(matches!(
                    content.last(),
                    Some(UserContent::Text(text)) if text.text() == "User message: User prompt"
                ));
                vec![AssistantContent::tool_call(
                    "id",
                    ToolName::new("submit").unwrap(),
                    serde_json::to_value(GenerateTitle {
                        title: "Chat title".to_string(),
                    })
                    .unwrap(),
                )]
            }))),
            ..Default::default()
        };

        injector.register_singleton(Arc::new(Mutex::new(settings)));
        injector.register_singleton(Arc::new(mock_client));
        register_scope!(injector, dyn SettingsRepository, DiskSettingsRepository);
        register_scope!(injector, dyn AiClientProvider, DefaultAiClientProvider);
        register_scope!(injector, dyn AiRepository, SqliteAiRepository);
        register_scope!(injector, dyn ChatTitler, DefaultChatTitler);

        injector
    }

    /// Saves `chat` with `prompts` as its messages.
    async fn save_chat(repository: &dyn AiRepository, chat: &Chat, prompts: &[&str]) {
        repository.upsert_chat(chat).await.unwrap();
        for prompt in prompts {
            let content = MessageContent::Human(prompt.to_string());
            repository
                .upsert_message(&Message::new(None, chat.id(), content))
                .await
                .unwrap();
        }
    }

    #[tokio::test]
    async fn save_title_chat_named_after_its_prompt_saved_the_generated_title() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn AiRepository>().await;
        let service = scope.resolve::<dyn ChatTitler>().await;
        let chat = Chat::from_prompt(PROMPT);
        save_chat(repository.as_ref(), &chat, &[PROMPT]).await;

        // Act

        let job = service.prepare_title(chat.id()).await.unwrap().unwrap();
        let title = job.run().await.unwrap();
        let actual = service.save_title(&job, &title).await.unwrap();

        // Assert

        assert!(actual);
        let saved = repository.get_chat_by_id(chat.id()).await.unwrap();
        assert_eq!("Chat title", saved.title());
    }

    #[tokio::test]
    async fn save_title_chat_renamed_meanwhile_kept_the_users_title() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn AiRepository>().await;
        let service = scope.resolve::<dyn ChatTitler>().await;
        let mut chat = Chat::from_prompt(PROMPT);
        save_chat(repository.as_ref(), &chat, &[PROMPT]).await;
        let job = service.prepare_title(chat.id()).await.unwrap().unwrap();
        chat.set_title("Mine".to_string());
        repository.upsert_chat(&chat).await.unwrap();

        // Act

        let actual = service.save_title(&job, "Chat title").await.unwrap();

        // Assert

        assert!(!actual);
        let saved = repository.get_chat_by_id(chat.id()).await.unwrap();
        assert_eq!("Mine", saved.title());
    }

    #[tokio::test]
    async fn prepare_title_first_text_after_only_pictures_returned_a_job_for_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn AiRepository>().await;
        let service = scope.resolve::<dyn ChatTitler>().await;
        let chat = Chat::from_prompt(PROMPT);
        save_chat(repository.as_ref(), &chat, &["", PROMPT]).await;

        // Act

        let actual = service.prepare_title(chat.id()).await.unwrap();

        // Assert

        assert_eq!(PROMPT, actual.unwrap().prompt);
    }

    #[tokio::test]
    async fn prepare_title_titled_or_later_or_empty_chat_returned_none() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn AiRepository>().await;
        let service = scope.resolve::<dyn ChatTitler>().await;
        let titled = Chat::new(None, "file.pdf".to_string());
        let later = Chat::from_prompt(PROMPT);
        let empty = Chat::from_prompt(PROMPT);
        save_chat(repository.as_ref(), &titled, &[PROMPT]).await;
        save_chat(repository.as_ref(), &later, &[PROMPT, "Another"]).await;
        save_chat(repository.as_ref(), &empty, &[]).await;

        // Act

        let mut actual = Vec::new();
        for chat in [titled, later, empty] {
            actual.push(service.prepare_title(chat.id()).await.unwrap().is_none());
        }

        // Assert

        assert_eq!(vec![true, true, true], actual);
    }
}
