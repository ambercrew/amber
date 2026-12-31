use std::collections::HashSet;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::study::entities::card_review_log::CardReviewLog;

#[async_trait]
pub trait CardReviewLogRepository: Send + Sync {
    async fn create(&self, log: &CardReviewLog) -> Result<(), RepositoryError>;

    /// Reviews of every card that still exists, ordered by card then time.
    async fn get_card_histories(&self) -> Result<Vec<CardReviewLog>, RepositoryError>;

    /// The Unix second of every review, also those of deleted cards.
    async fn get_review_seconds(&self) -> Result<HashSet<i64>, RepositoryError>;

    /// Reviews of `card_ids`, ordered by card then time.
    async fn get_card_histories_of(
        &self,
        card_ids: &[Uuid],
    ) -> Result<Vec<CardReviewLog>, RepositoryError>;

    /// Cards whose first review since they were last reset (or ever) is at or after `since`.
    async fn get_cards_first_reviewed_since(
        &self,
        since: DateTime<Utc>,
    ) -> Result<Vec<Uuid>, RepositoryError>;

    /// `(sibling group, card)` for each card with siblings (same image occlusion, else same parent
    /// extract) reviewed at or after `since`.
    async fn get_sibling_reviews_since(
        &self,
        since: DateTime<Utc>,
    ) -> Result<Vec<(Uuid, Uuid)>, RepositoryError>;

    /// How many cards were reviewed at or after `since` and after the last learning asset or extract was.
    async fn count_cards_since_last_reading(
        &self,
        since: DateTime<Utc>,
    ) -> Result<u32, RepositoryError>;
}
