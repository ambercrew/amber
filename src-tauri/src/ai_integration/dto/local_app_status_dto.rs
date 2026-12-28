use serde::Serialize;

/// Whether an AI app on this computer is ready to answer.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalAppStatusDto {
    pub is_installed: bool,
    pub is_signed_in: bool,
    /// The plan it says it uses, e.g. `pro`. `None` when it uses something else, like an API key, or doesn't say.
    pub plan: Option<String>,
}
