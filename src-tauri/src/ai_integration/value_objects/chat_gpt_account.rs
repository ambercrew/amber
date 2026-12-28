use serde::{Deserialize, Serialize};

use crate::ai_integration::value_objects::chat_gpt_tokens::ChatGptTokens;
use crate::secrets::repositories::secrets_repository::{SecretsRepository, SecretsRepositoryError};

const SECRET: &str = "chatgpt_account";

/// The ChatGPT account signed in to last. Kept when its sign-in ends or fails, as OpenAI has the next one
/// reuse the client id it gave, and forgotten on signing out.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatGptAccount {
    pub client_id: String,
    pub email: Option<String>,
    /// `None` when signed out.
    pub tokens: Option<ChatGptTokens>,
    /// Whether the user signed in without letting Amber use their plan, so the next sign-in has to ask again.
    #[serde(default)]
    pub plan_declined: bool,
}

impl ChatGptAccount {
    /// An account still to sign in to, with the client id OpenAI already gave for it.
    pub fn registered(client_id: String) -> Self {
        Self {
            client_id,
            email: None,
            tokens: None,
            plan_declined: false,
        }
    }

    pub async fn load(secrets: &dyn SecretsRepository) -> Option<Self> {
        serde_json::from_str(&secrets.get_secret(SECRET).await?).ok()
    }

    pub async fn save(
        &self,
        secrets: &dyn SecretsRepository,
    ) -> Result<(), SecretsRepositoryError> {
        let json = serde_json::to_string(self)
            .map_err(|error| SecretsRepositoryError::CannotSave(Box::new(error)))?;
        secrets.set_secret(SECRET, &json).await
    }

    pub async fn forget(secrets: &dyn SecretsRepository) -> Result<(), SecretsRepositoryError> {
        secrets.set_secret(SECRET, "").await
    }
}
