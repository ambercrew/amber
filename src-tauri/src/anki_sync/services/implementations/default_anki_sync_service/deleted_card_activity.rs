use std::collections::{BTreeMap, HashSet};

use chrono::{DateTime, NaiveDate};

use super::DefaultAnkiSyncService;
use crate::anki_sync::clients::anki_connect::{
    AnkiConnectError, AnkiLoggedReview, find_cards, logged_reviews,
};
use crate::anki_sync::services::anki_sync_service::AnkiSyncError;
use crate::anki_sync::services::sync_frontend::AnkiSyncStage;
use crate::common::utils::day_boundary::local_date;
use crate::statistics::value_objects::daily_activity::{
    DailyActivity, MAX_COUNTED_REVIEW_DURATION_MS,
};

const EVERY_CARD_QUERY: &str = "";

/// What Anki's log tells about the cards Anki deleted.
struct DeletedCardReviews {
    /// The oldest review in the whole log, which stands for the collection.
    first_review_id: i64,
    reviews: Vec<AnkiLoggedReview>,
    /// Collections saved earlier whose oldest review is in this log too: this one, before it got older reviews.
    superseded: Vec<i64>,
}

impl DefaultAnkiSyncService {
    /// Saves how much was reviewed each day on cards Anki deleted before Amber held them. Only the statistics
    /// need it, so a failure or a cancel leaves the finished sync as it is, and the next one tries again.
    pub(super) async fn save_deleted_card_activity(&self) {
        if let Err(error) = self.try_save_deleted_card_activity().await {
            log::warn!("Couldn't save the reviews of cards deleted in Anki: {error}");
        }
    }

    async fn try_save_deleted_card_activity(&self) -> Result<(), AnkiSyncError> {
        self.sync_frontend
            .report_progress(AnkiSyncStage::Reviews, 0, 0);
        let saved = self
            .anki_sync_repository
            .get_deleted_card_activity_collections()
            .await?;
        // Committed so Anki's slow answers don't hold the transaction open.
        self.commit().await?;
        let Some(mut deleted) = self.deleted_card_reviews(&saved).await? else {
            return Ok(());
        };
        let answered = self.anki_sync_repository.get_answered_reviews().await?;
        let in_amber = self.card_review_log_repository.get_review_seconds().await?;
        // Committed so the save starts with a write, which waits for another one instead of failing.
        self.commit().await?;
        deleted.reviews.retain(|review| {
            let second = answered
                .get(&review.id)
                .copied()
                .unwrap_or_else(|| review.second());
            !in_amber.contains(&second)
        });
        self.anki_sync_repository
            .replace_deleted_card_activity(
                deleted.first_review_id,
                &deleted.superseded,
                &daily_activity(&deleted.reviews),
            )
            .await?;
        Ok(())
    }

    /// `None` when Anki has no reviews, or the add-on is too old to list those of deleted cards.
    async fn deleted_card_reviews(
        &self,
        saved_collections: &[i64],
    ) -> Result<Option<DeletedCardReviews>, AnkiSyncError> {
        let cards = find_cards(self.client(), EVERY_CARD_QUERY).await?;
        let cards: HashSet<i64> = cards.into_iter().map(|card| card.0).collect();
        let mut first_review_id = None;
        let mut reviews = Vec::new();
        let mut superseded = Vec::new();
        let mut cursor = None;
        loop {
            self.check_cancelled()?;
            let page = match logged_reviews(self.client(), cursor.as_deref()).await {
                Err(AnkiConnectError::Outdated) => return Ok(None),
                page => page?,
            };
            for review in page.items {
                let first = *first_review_id.get_or_insert(review.id);
                if review.id != first && saved_collections.contains(&review.id) {
                    superseded.push(review.id);
                }
                if review.is_answer() && !cards.contains(&review.card_id) {
                    reviews.push(review);
                }
            }
            cursor = page.next_cursor;
            if cursor.is_none() {
                break;
            }
        }
        Ok(first_review_id.map(|first_review_id| DeletedCardReviews {
            first_review_id,
            reviews,
            superseded,
        }))
    }
}

fn daily_activity(reviews: &[AnkiLoggedReview]) -> Vec<DailyActivity> {
    let mut days: BTreeMap<NaiveDate, DailyActivity> = BTreeMap::new();
    for review in reviews {
        let Some(reviewed_at) = DateTime::from_timestamp(review.second(), 0) else {
            continue;
        };
        let date = local_date(reviewed_at);
        let day = days.entry(date).or_insert(DailyActivity {
            date,
            reviews: 0,
            duration_ms: 0,
        });
        day.reviews += 1;
        // Capped here, as the statistics can't cap single reviews of a day's total.
        day.duration_ms += u64::try_from(review.elapsed_ms)
            .unwrap_or(0)
            .min(MAX_COUNTED_REVIEW_DURATION_MS);
    }
    days.into_values().collect()
}
