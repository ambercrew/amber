use async_trait::async_trait;
use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;

#[async_trait]
pub trait LearningAssetDeferralRepository: Send + Sync {
    /// Records that the element was deferred at `deferred_at`, replacing any earlier deferral.
    async fn record_deferral(
        &self,
        element_id: Uuid,
        deferred_at: DateTime<Utc>,
    ) -> Result<(), RepositoryError>;

    /// Elements deferred at or after `since`, earliest deferral first.
    async fn get_deferred_since(&self, since: DateTime<Utc>) -> Result<Vec<Uuid>, RepositoryError>;
}
