use serde::{Deserialize, Serialize};

use crate::settings::dto::ai_account_dto::AiAccountDto;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProviderSettingsDto {
    /// Whether this build can use it, as some can't start other programs.
    pub is_available: bool,
    pub model_name: Option<String>,
    /// Whether an API key is stored; the key itself never leaves the backend.
    pub api_key_is_set: bool,
    /// `None` for a provider without accounts, or while signed out.
    pub account: Option<AiAccountDto>,
}
