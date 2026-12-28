use chrono::{DateTime, TimeDelta, Utc};
use serde::{Deserialize, Serialize};

/// Enough for a request started now to be accepted.
const RENEWAL_MARGIN: TimeDelta = TimeDelta::minutes(5);

/// What requests on a ChatGPT plan are sent with. No `Debug`, so they're never logged.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatGptTokens {
    pub access_token: String,
    /// Works once: each renewal replaces it.
    pub refresh_token: String,
    pub expires_at: DateTime<Utc>,
}

impl ChatGptTokens {
    pub fn needs_renewal(&self) -> bool {
        self.expires_at - RENEWAL_MARGIN <= Utc::now()
    }
}
