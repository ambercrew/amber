use async_trait::async_trait;
use thiserror::Error;

use crate::common::repository_error::RepositoryError;
use crate::study::services::profile_resolution_service::ProfileResolutionError;
use crate::study::value_objects::card_weights::{CardScope, CardWeights};

/// Rebuilds cards' memory states when their FSRS weights change, as Anki does: a state from other
/// weights, above all another version's, means something else.
#[async_trait]
pub trait CardMemoryStateService: Send + Sync {
    /// Each reviewed card's effective weights in `scope`, to take before a change that can move them.
    async fn card_weights(&self, scope: CardScope) -> Result<CardWeights, CardMemoryStateError>;

    /// Replays the history since its last reset of each card in `before`'s scope whose weights differ
    /// from `before`, saving the memory states that change. Due dates stay; other cards aren't touched.
    /// Returns how many it saved.
    async fn rebuild_changed(&self, before: CardWeights) -> Result<usize, CardMemoryStateError>;
}

#[derive(Debug, Error)]
pub enum CardMemoryStateError {
    #[error(transparent)]
    Repository(#[from] RepositoryError),

    #[error(transparent)]
    ProfileResolution(#[from] ProfileResolutionError),
}
