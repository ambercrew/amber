use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::recall::entities::recall_attempt::RecallAttempt;
use crate::recall::entities::recall_checkpoint::RecallCheckpoint;
use crate::recall::repositories::recall_attempt_repository::RecallAttemptRepository;
use crate::recall::repositories::recall_checkpoint_repository::RecallCheckpointRepository;
use crate::recall::services::recall_checkpoint_service::RecallCheckpointService;
use crate::recall::value_objects::recall_checkpoint_status::RecallCheckpointStatus;
use crate::recall::value_objects::section_id::SectionId;

#[derive(ScopeInjectable)]
pub struct DefaultRecallCheckpointService {
    recall_checkpoint_repository: Arc<dyn RecallCheckpointRepository>,
    recall_attempt_repository: Arc<dyn RecallAttemptRepository>,
}

#[async_trait]
impl RecallCheckpointService for DefaultRecallCheckpointService {
    async fn get_checkpoints(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<(RecallCheckpoint, Vec<RecallAttempt>)>, RepositoryError> {
        let checkpoints = self
            .recall_checkpoint_repository
            .get_all(learning_asset_id)
            .await?;
        let mut attempts: HashMap<SectionId, Vec<RecallAttempt>> = HashMap::new();
        for attempt in self
            .recall_attempt_repository
            .get_all(learning_asset_id)
            .await?
        {
            attempts
                .entry(attempt.id.section_id.clone())
                .or_default()
                .push(attempt);
        }
        let mut joined: Vec<_> = checkpoints
            .into_iter()
            .map(|checkpoint| {
                let its_attempts = attempts.remove(&checkpoint.id).unwrap_or_default();
                (checkpoint, its_attempts)
            })
            .collect();
        // Attempts synced before their checkpoint's row belong to a shown one.
        joined.extend(attempts.into_iter().map(|(id, its_attempts)| {
            let checkpoint = RecallCheckpoint {
                id,
                status: RecallCheckpointStatus::default(),
            };
            (checkpoint, its_attempts)
        }));
        Ok(joined)
    }

    async fn save(
        &self,
        checkpoint: &RecallCheckpoint,
        changed_attempts: &[RecallAttempt],
        attempt_count: u32,
    ) -> Result<(), RepositoryError> {
        self.recall_checkpoint_repository.save(checkpoint).await?;
        for attempt in changed_attempts {
            self.recall_attempt_repository.save(attempt).await?;
        }
        self.recall_attempt_repository
            .delete_from(&checkpoint.id, attempt_count)
            .await
    }
}

#[cfg(test)]
mod tests {
    use injector::register_scope;

    use super::*;
    use crate::infrastructure::repositories::sqlite::sqlite_recall_checkpoint_repository::tests::{
        checkpoint, create_learning_asset, initialize_test_injector,
    };
    use crate::recall::value_objects::recall_attempt_id::RecallAttemptId;

    #[tokio::test]
    async fn get_checkpoints_attempt_without_checkpoint_row_returns_it_shown() {
        // Arrange

        let mut injector = initialize_test_injector().await;
        register_scope!(
            injector,
            dyn RecallCheckpointService,
            DefaultRecallCheckpointService
        );
        let scope = injector.start_scope();
        let asset_id = create_learning_asset(&scope).await;
        let expected = checkpoint(asset_id, "intro#0", RecallCheckpointStatus::Shown);
        let attempt = RecallAttempt {
            id: RecallAttemptId {
                section_id: expected.id.clone(),
                number: 0,
            },
            text: "Synced before its checkpoint".to_string(),
            finished: false,
            feedback: None,
        };
        scope
            .resolve::<dyn RecallAttemptRepository>()
            .await
            .save(&attempt)
            .await
            .unwrap();
        let service = scope.resolve::<dyn RecallCheckpointService>().await;

        // Act

        let actual = service.get_checkpoints(asset_id).await.unwrap();

        // Assert

        assert_eq!(vec![(expected, vec![attempt])], actual);
    }
}
