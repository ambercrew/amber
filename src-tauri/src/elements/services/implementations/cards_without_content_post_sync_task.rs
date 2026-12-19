use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;

use crate::elements::repositories::card_repository::CardRepository;
use crate::sync::post_sync_task::{PostSyncTask, PostSyncTaskError};

/// Converts the cards pulled as two sides, from devices not yet updated or rows synced before cards had
/// content, as opening a database converts the ones already in it, staging them to be pushed.
#[derive(ScopeInjectable)]
pub struct CardsWithoutContentPostSyncTask {
    card_repository: Arc<dyn CardRepository>,
}

#[async_trait]
impl PostSyncTask for CardsWithoutContentPostSyncTask {
    fn name(&self) -> &'static str {
        "cards without content"
    }

    async fn run(&self) -> Result<(), PostSyncTaskError> {
        self.card_repository.convert_cards_without_content().await?;
        Ok(())
    }
}
