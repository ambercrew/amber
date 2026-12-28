use serde::{Deserialize, Serialize};

/// The account a subscription is signed in to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAccountDto {
    pub email: Option<String>,
}
