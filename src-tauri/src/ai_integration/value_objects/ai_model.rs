use serde::{Deserialize, Serialize};

/// A model the user's subscription offers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModel {
    /// What requests name it by.
    pub id: String,
    pub name: String,
}
