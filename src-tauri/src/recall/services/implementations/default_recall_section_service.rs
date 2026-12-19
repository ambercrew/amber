use std::collections::{HashMap, HashSet};
use std::ops::RangeInclusive;
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::recall::entities::recall_section_start::RecallSectionStart;
use crate::recall::repositories::recall_attempt_repository::RecallAttemptRepository;
use crate::recall::repositories::recall_checkpoint_repository::RecallCheckpointRepository;
use crate::recall::repositories::recall_section_repository::RecallSectionRepository;
use crate::recall::services::recall_section_service::RecallSectionService;
use crate::recall::utils::recall_sections::blocks_between;
use crate::recall::utils::section_placement::{place, rematch, sections_from_starts};
use crate::recall::value_objects::recall_checkpoint_status::RecallCheckpointStatus;
use crate::recall::value_objects::recall_section::RecallSection;
use crate::recall::value_objects::recall_section_settings::RecallSectionSettings;
use crate::recall::value_objects::recall_section_update::RecallSectionUpdate;
use crate::recall::value_objects::section_id::SectionId;
use crate::recall::value_objects::section_key::SectionKey;
use crate::study::services::profile_resolution_service::{
    ProfileResolutionError, ProfileResolutionService,
};

#[derive(ScopeInjectable)]
pub struct DefaultRecallSectionService {
    learning_asset_repository: Arc<dyn LearningAssetRepository>,
    recall_section_repository: Arc<dyn RecallSectionRepository>,
    recall_attempt_repository: Arc<dyn RecallAttemptRepository>,
    recall_checkpoint_repository: Arc<dyn RecallCheckpointRepository>,
    profile_resolution_service: Arc<dyn ProfileResolutionService>,
}

impl DefaultRecallSectionService {
    /// Top-level blocks of splits `seqs`, in document order.
    async fn get_blocks(
        &self,
        learning_asset_id: Uuid,
        seqs: RangeInclusive<u32>,
    ) -> Result<Vec<LearningAssetBlock>, RepositoryError> {
        let splits = self
            .learning_asset_repository
            .get_split_contents(learning_asset_id, seqs)
            .await?;
        Ok(splits
            .iter()
            .flat_map(|split| split.content.blocks(split.seq))
            .collect())
    }

    /// Whether the profile has recall on, and its recall settings.
    async fn settings(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<(bool, RecallSectionSettings), ProfileResolutionError> {
        let profile = self
            .profile_resolution_service
            .resolve_profile(Some(ElementId::LearningAsset(learning_asset_id)))
            .await?;
        let settings = RecallSectionSettings {
            heading_level: profile.recall_heading_level,
            min_words: profile.recall_min_words,
        };
        Ok((profile.recall_enabled, settings))
    }

    /// The sections the reader recalled, skipped or removed, which edits and new settings never drop.
    async fn protected_keys(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<HashSet<SectionKey>, RepositoryError> {
        let attempted = self
            .recall_attempt_repository
            .get_attempted_keys(learning_asset_id)
            .await?;
        let decided = self
            .recall_checkpoint_repository
            .get_all(learning_asset_id)
            .await?
            .into_iter()
            .filter(|checkpoint| checkpoint.status != RecallCheckpointStatus::Shown)
            .map(|checkpoint| checkpoint.id.section_key);
        Ok(attempted.into_iter().chain(decided).collect())
    }

    async fn sections(
        &self,
        learning_asset_id: Uuid,
        starts: Vec<RecallSectionStart>,
    ) -> Result<Vec<RecallSection>, RepositoryError> {
        let block_counts = self
            .learning_asset_repository
            .get_block_counts(learning_asset_id)
            .await?;
        Ok(sections_from_starts(starts, &block_counts))
    }

    /// Writes only the starts that moved or are new, and deletes those gone, as each write syncs.
    async fn save_changes(
        &self,
        old: &[RecallSectionStart],
        new: &[RecallSectionStart],
    ) -> Result<(), RepositoryError> {
        let old_by_id: HashMap<&SectionId, &RecallSectionStart> =
            old.iter().map(|start| (&start.id, start)).collect();
        let new_ids: HashSet<&SectionId> = new.iter().map(|start| &start.id).collect();
        let changed: Vec<RecallSectionStart> = new
            .iter()
            .filter(|start| old_by_id.get(&start.id) != Some(start))
            .cloned()
            .collect();
        let gone: Vec<SectionId> = old
            .iter()
            .filter(|start| !new_ids.contains(&start.id))
            .map(|start| start.id.clone())
            .collect();
        self.recall_section_repository.save_starts(&changed).await?;
        self.recall_section_repository.delete_starts(&gone).await
    }
}

#[async_trait]
impl RecallSectionService for DefaultRecallSectionService {
    async fn get_placed_sections(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Option<Vec<RecallSection>>, ProfileResolutionError> {
        let (enabled, settings) = self.settings(learning_asset_id).await?;
        if !enabled {
            return Ok(Some(Vec::new()));
        }
        let repository = &self.recall_section_repository;
        if repository.get_settings(learning_asset_id).await? != Some(settings)
            || !repository
                .get_stale_splits(learning_asset_id)
                .await?
                .is_empty()
        {
            return Ok(None);
        }
        let starts = repository.get_starts(learning_asset_id).await?;
        Ok(Some(self.sections(learning_asset_id, starts).await?))
    }

    async fn prepare_placement(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<RecallSectionUpdate, ProfileResolutionError> {
        let (_, settings) = self.settings(learning_asset_id).await?;
        let repository = &self.recall_section_repository;
        let placed_with = repository.get_settings(learning_asset_id).await?;
        let old = repository.get_starts(learning_asset_id).await?;
        let stale = repository.get_stale_splits(learning_asset_id).await?;
        let edited: Vec<u32> = stale.iter().map(|split| split.seq).collect();
        let protected = self.protected_keys(learning_asset_id).await?;

        let new = if placed_with == Some(settings) {
            let mut blocks = Vec::new();
            for &seq in &edited {
                blocks.extend(self.get_blocks(learning_asset_id, seq..=seq).await?);
            }
            rematch(old.clone(), &edited, &blocks, &protected)
        } else {
            // Brought up to date with the edits first, so the sections kept are where the reader saw them.
            let blocks = self.get_blocks(learning_asset_id, 0..=u32::MAX).await?;
            let edited_blocks: Vec<LearningAssetBlock> = blocks
                .iter()
                .filter(|block| edited.contains(&block.position.split))
                .cloned()
                .collect();
            let current = rematch(old.clone(), &edited, &edited_blocks, &protected);
            place(learning_asset_id, &blocks, settings, current, &protected)
        };
        Ok(RecallSectionUpdate {
            learning_asset_id,
            settings,
            placed_with,
            old,
            stale,
            new,
        })
    }

    async fn save_placement(
        &self,
        update: RecallSectionUpdate,
    ) -> Result<Vec<RecallSection>, ProfileResolutionError> {
        let id = update.learning_asset_id;
        let repository = &self.recall_section_repository;
        // Worked out again, now under the write lock, if another look saved first.
        let update = if repository.get_settings(id).await? == update.placed_with
            && repository.get_starts(id).await? == update.old
        {
            update
        } else {
            self.prepare_placement(id).await?
        };
        self.save_changes(&update.old, &update.new).await?;
        repository.save_settings(id, update.settings).await?;
        repository.clear_stale_splits(id, &update.stale).await?;
        Ok(self.sections(id, update.new).await?)
    }

    async fn get_section_blocks(
        &self,
        learning_asset_id: Uuid,
        start: ReadingPosition,
        end: ReadingPosition,
    ) -> Result<Vec<LearningAssetBlock>, RepositoryError> {
        let blocks = self
            .get_blocks(learning_asset_id, start.split..=end.split)
            .await?;
        Ok(blocks_between(blocks, start, end))
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::lexical_document::LexicalDocument;
    use injector::{injector::Injector, register_scope};

    use super::*;
    use crate::elements::entities::learning_asset_split::LearningAssetSplit;
    use crate::elements::value_objects::reading_position::ReadingPosition;
    use crate::infrastructure::repositories::sqlite::sqlite_recall_checkpoint_repository::tests::{
        create_learning_asset_with_splits, initialize_test_injector,
    };
    use crate::infrastructure::repositories::sqlite::sqlite_study_profile_repository::SqliteStudyProfileRepository;
    use crate::recall::entities::recall_attempt::RecallAttempt;
    use crate::recall::value_objects::recall_attempt_id::RecallAttemptId;
    use crate::recall::value_objects::section_id::SectionId;
    use crate::study::repositories::study_profile_repository::StudyProfileRepository;
    use crate::study::services::implementations::default_profile_resolution_service::DefaultProfileResolutionService;

    async fn injector() -> Injector {
        let mut injector = initialize_test_injector().await;
        register_scope!(
            injector,
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
        );
        register_scope!(
            injector,
            dyn ProfileResolutionService,
            DefaultProfileResolutionService
        );
        register_scope!(
            injector,
            dyn RecallSectionService,
            DefaultRecallSectionService
        );
        injector
    }

    fn heading(text: &str) -> String {
        format!(r#"{{"type":"heading","tag":"h2","children":[{{"type":"text","text":"{text}"}}]}}"#)
    }

    fn paragraph(text: &str) -> String {
        format!(r#"{{"type":"paragraph","children":[{{"type":"text","text":"{text}"}}]}}"#)
    }

    /// A paragraph long enough for a section under the default profile's 400 words.
    fn long_paragraph() -> String {
        paragraph(&"word ".repeat(700))
    }

    fn content(blocks: &[String]) -> LexicalDocument {
        format!(r#"{{"root":{{"children":[{}]}}}}"#, blocks.join(",")).into()
    }

    fn bounds(sections: &[RecallSection]) -> Vec<(String, ReadingPosition, ReadingPosition)> {
        sections
            .iter()
            .map(|section| (section.key.to_string(), section.start, section.end))
            .collect()
    }

    /// The sections as the command gets them: placed ones, or else placed or matched again first.
    async fn sections(service: &Arc<dyn RecallSectionService>, id: Uuid) -> Vec<RecallSection> {
        if let Some(sections) = service.get_placed_sections(id).await.unwrap() {
            return sections;
        }
        let update = service.prepare_placement(id).await.unwrap();
        service.save_placement(update).await.unwrap()
    }

    fn position(split: u32, block: u32) -> ReadingPosition {
        ReadingPosition { split, block }
    }

    #[tokio::test]
    async fn get_sections_paragraph_added_above_after_placing_keeps_sections_on_their_headings() {
        // Arrange

        let injector = injector().await;
        let scope = injector.start_scope();
        let blocks = [
            heading("One"),
            long_paragraph(),
            heading("Two"),
            long_paragraph(),
        ];
        let id = create_learning_asset_with_splits(&scope, &[content(&blocks)]).await;
        let service = scope.resolve::<dyn RecallSectionService>().await;
        sections(&service, id).await;
        let edited = [&[paragraph("A new opening")], &blocks[..]].concat();
        scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .update_content(id, LearningAssetSplit::new(0, content(&edited)))
            .await
            .unwrap();

        // Act

        let actual = sections(&service, id).await;

        // Assert

        assert_eq!(
            vec![
                ("one#0".to_string(), position(0, 1), position(0, 2)),
                ("two#0".to_string(), position(0, 3), position(0, 4)),
            ],
            bounds(&actual)
        );
    }

    #[tokio::test]
    async fn get_sections_first_time_with_attempt_at_joined_section_keeps_its_checkpoint() {
        // Arrange

        let injector = injector().await;
        let scope = injector.start_scope();
        let blocks = [
            heading("One"),
            long_paragraph(),
            heading("Two"),
            paragraph("Short"),
        ];
        let id = create_learning_asset_with_splits(&scope, &[content(&blocks)]).await;
        scope
            .resolve::<dyn RecallAttemptRepository>()
            .await
            .save(&RecallAttempt {
                id: RecallAttemptId {
                    section_id: SectionId {
                        learning_asset_id: id,
                        section_key: SectionKey::try_from("two#0".to_string()).unwrap(),
                    },
                    number: 0,
                },
                text: "Recalled on another device".to_string(),
                finished: true,
                feedback: None,
            })
            .await
            .unwrap();
        let service = scope.resolve::<dyn RecallSectionService>().await;

        // Act

        let actual = sections(&service, id).await;

        // Assert

        assert_eq!(
            vec![
                ("one#0".to_string(), position(0, 0), position(0, 1)),
                ("two#0".to_string(), position(0, 2), position(0, 3)),
            ],
            bounds(&actual)
        );
    }

    #[tokio::test]
    async fn save_placement_split_edited_after_prepare_leaves_it_to_match_again() {
        // Arrange

        let injector = injector().await;
        let scope = injector.start_scope();
        let blocks = [heading("One"), long_paragraph()];
        let id = create_learning_asset_with_splits(&scope, &[content(&blocks)]).await;
        let service = scope.resolve::<dyn RecallSectionService>().await;
        sections(&service, id).await;
        let assets = scope.resolve::<dyn LearningAssetRepository>().await;
        let edited = [&[paragraph("A new opening")], &blocks[..]].concat();
        assets
            .update_content(id, LearningAssetSplit::new(0, content(&edited)))
            .await
            .unwrap();
        let update = service.prepare_placement(id).await.unwrap();
        let edited_again = [&[paragraph("Another")], &edited[..]].concat();
        assets
            .update_content(id, LearningAssetSplit::new(0, content(&edited_again)))
            .await
            .unwrap();

        // Act

        service.save_placement(update).await.unwrap();
        let actual = service.get_placed_sections(id).await.unwrap();

        // Assert

        assert_eq!(None, actual);
    }
}
