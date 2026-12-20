use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::dto::create_learning_asset_dto::CreateLearningAssetDto;
use crate::elements::dto::create_meta_dto::CreateMetaDto;
use crate::elements::dto::learning_asset_parts_preview_dto::LearningAssetPartsPreviewRequestDto;
use crate::elements::dto::split_learning_asset_dto::SplitLearningAssetRequestDto;
use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::services::element_creation_service::ElementCreationService;
use crate::elements::services::learning_asset_parts_service::{
    LearningAssetPartsError, LearningAssetPartsService,
};
use crate::elements::services::priority_service::PriorityService;
use crate::elements::utils::build_parts::{build_parts, default_settings, heading_levels};
use crate::elements::utils::chunk_blocks::chunk_blocks;
use crate::elements::utils::part_starts::find_part_starts;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::learning_asset_block::LearningAssetBlock;
use crate::elements::value_objects::learning_asset_part::LearningAssetPart;
use crate::elements::value_objects::learning_asset_parts_preview::LearningAssetPartsPreview;
use crate::elements::value_objects::learning_asset_split_content::LearningAssetSplitContent;
use crate::elements::value_objects::learning_asset_type::LearningAssetType;
use crate::elements::value_objects::lexical_document::LexicalDocument;
use crate::elements::value_objects::origin::Origin;
use crate::study::services::element_status_service::ElementStatusService;
use crate::study::services::profile_resolution_service::ProfileResolutionService;
use crate::study::value_objects::element_status::ElementStatus;

/// Between the original's name and the part's title in a part's name.
const NAME_SEPARATOR: &str = " – ";

#[derive(ScopeInjectable)]
pub struct DefaultLearningAssetPartsService {
    learning_asset_repository: Arc<dyn LearningAssetRepository>,
    meta_repository: Arc<dyn MetaRepository>,
    creation_service: Arc<dyn ElementCreationService>,
    priority_service: Arc<dyn PriorityService>,
    profile_resolution_service: Arc<dyn ProfileResolutionService>,
    status_service: Arc<dyn ElementStatusService>,
}

#[async_trait]
impl LearningAssetPartsService for DefaultLearningAssetPartsService {
    async fn preview(
        &self,
        dto: LearningAssetPartsPreviewRequestDto,
    ) -> Result<LearningAssetPartsPreview, RepositoryError> {
        let splits = self.get_splits(dto.learning_asset_id).await?;
        let starts = find_part_starts(&blocks_of(&splits));
        let settings = dto.settings.unwrap_or_else(|| default_settings(&starts));
        Ok(LearningAssetPartsPreview {
            heading_levels: heading_levels(&starts),
            has_horizontal_rules: starts.iter().any(|start| start.after_horizontal_rule),
            settings,
            parts: build_parts(&starts, settings, &dto.joined),
        })
    }

    async fn split(
        &self,
        dto: SplitLearningAssetRequestDto,
    ) -> Result<(), LearningAssetPartsError> {
        if dto.parts.is_empty() {
            return Err(LearningAssetPartsError::NoParts);
        }
        let original = ElementId::LearningAsset(dto.learning_asset_id);
        let name = self.meta_repository.get_name(original).await?;
        let splits = self.get_splits(dto.learning_asset_id).await?;
        let blocks = blocks_of(&splits);
        let parts = build_parts(&find_part_starts(&blocks), dto.settings, &dto.joined);
        let profile = self
            .profile_resolution_service
            .resolve_profile(Some(original))
            .await?;
        // Each part takes the next position, as an import's items do, so they queue in reading order.
        let first_position = self
            .priority_service
            .get_position_for_new_element(Some(original), profile.priority_inheritance_policy)
            .await?;

        for (position, chosen) in (first_position..).zip(dto.parts) {
            let part = parts
                .iter()
                .find(|part| part.start == chosen.start)
                .ok_or(LearningAssetPartsError::UnknownPart)?;
            self.creation_service
                .create_learning_asset(CreateLearningAssetDto {
                    id: chosen.id,
                    meta: CreateMetaDto {
                        name: Some(format!("{name}{NAME_SEPARATOR}{}", part.title)),
                        parent: Some(original),
                        origin: Origin::Inherited,
                    },
                    r#type: LearningAssetType::Extracted,
                    splits: chunk_blocks(part_blocks(&blocks, part))
                        .into_iter()
                        .map(|chunk| document_of(chunk, &splits))
                        .collect(),
                    initial_priority_position: Some(position),
                    pdf_bytes_base64: None,
                    pdf_page_count: None,
                    tags: None,
                })
                .await?;
        }

        self.status_service
            .set_status_many(vec![original], ElementStatus::Finished)
            .await?;
        Ok(())
    }
}

impl DefaultLearningAssetPartsService {
    async fn get_splits(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<LearningAssetSplitContent>, RepositoryError> {
        self.learning_asset_repository
            .get_split_contents(learning_asset_id, 0..=u32::MAX)
            .await
    }
}

fn blocks_of(splits: &[LearningAssetSplitContent]) -> Vec<LearningAssetBlock> {
    splits
        .iter()
        .flat_map(|split| split.content.blocks(split.seq))
        .collect()
}

/// The part's blocks, without the horizontal rules at its end, which only set the next one apart.
fn part_blocks<'a>(
    blocks: &'a [LearningAssetBlock],
    part: &LearningAssetPart,
) -> &'a [LearningAssetBlock] {
    let start = blocks.partition_point(|block| block.position < part.start);
    let end = part.end.map_or(blocks.len(), |end| {
        blocks.partition_point(|block| block.position < end)
    });
    let blocks = &blocks[start..end];
    let shown = blocks
        .iter()
        .rposition(|block| !block.is_horizontal_rule)
        .map_or(0, |last| last + 1);
    &blocks[..shown]
}

/// A document of consecutive `blocks`, copied from the splits holding them.
fn document_of(
    blocks: &[LearningAssetBlock],
    splits: &[LearningAssetSplitContent],
) -> LexicalDocument {
    LexicalDocument::copy_of_ranges(
        blocks
            .chunk_by(|a, b| a.position.split == b.position.split)
            .filter_map(|run| {
                let (first, last) = (run.first()?.position, run.last()?.position);
                let split = splits.iter().find(|split| split.seq == first.split)?;
                Some((&split.content, first.block..=last.block))
            }),
    )
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use injector::injector_scope::InjectorScope;
    use injector::{injector::Injector, register_scope};

    use crate::common::event_manager::{EventManager, MockEventManager};
    use crate::elements::repositories::card_repository::CardRepository;
    use crate::elements::repositories::extract_repository::ExtractRepository;
    use crate::elements::repositories::folder_repository::FolderRepository;
    use crate::elements::services::element_index_service::ElementIndexService;
    use crate::elements::services::implementations::default_element_creation_service::DefaultElementCreationService;
    use crate::elements::services::implementations::default_element_index_service::DefaultElementIndexService;
    use crate::elements::services::implementations::default_priority_service::DefaultPriorityService;
    use crate::infrastructure::repositories::sqlite::{
        sqlite_card_repository::SqliteCardRepository,
        sqlite_card_review_repository::SqliteCardReviewRepository,
        sqlite_extract_repository::SqliteExtractRepository,
        sqlite_folder_repository::SqliteFolderRepository,
        sqlite_learning_asset_repository::SqliteLearningAssetRepository,
        sqlite_learning_asset_review_log_repository::SqliteLearningAssetReviewLogRepository,
        sqlite_learning_asset_review_repository::SqliteLearningAssetReviewRepository,
        sqlite_meta_repository::SqliteMetaRepository,
        sqlite_study_profile_repository::SqliteStudyProfileRepository,
    };
    use crate::study::entities::study_profile::{
        DEFAULT_LEECH_THRESHOLD, DEFAULT_MAXIMUM_INTERVAL_DAYS, DEFAULT_NEW_CARDS_PER_DAY,
        DEFAULT_RECALL_ENABLED, DEFAULT_RECALL_HEADING_LEVEL, DEFAULT_RECALL_MIN_WORDS,
        StudyProfile,
    };
    use crate::study::repositories::card_review_repository::CardReviewRepository;
    use crate::study::repositories::learning_asset_review_log_repository::LearningAssetReviewLogRepository;
    use crate::study::repositories::learning_asset_review_repository::LearningAssetReviewRepository;
    use crate::study::repositories::study_profile_repository::StudyProfileRepository;
    use crate::study::services::implementations::default_element_status_service::DefaultElementStatusService;
    use crate::study::services::implementations::default_learning_asset_scheduling_service::DefaultLearningAssetSchedulingService;
    use crate::study::services::implementations::default_profile_resolution_service::DefaultProfileResolutionService;
    use crate::study::services::learning_asset_scheduling_service::LearningAssetSchedulingService;
    use crate::study::value_objects::leech_action::LeechAction;
    use crate::study::value_objects::priority_inheritance_policy::{
        Placement, PriorityInheritancePolicy,
    };
    use crate::study::value_objects::reading_schedule::ReadingSchedule;
    use crate::test_utils::create_test_injector;

    use super::*;
    use crate::elements::dto::split_learning_asset_dto::ChosenPartDto;
    use crate::elements::value_objects::learning_asset_part_settings::LearningAssetPartSettings;
    use crate::elements::value_objects::reading_position::ReadingPosition;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        let mut events = MockEventManager::new();
        events.expect_push().returning(|_, _| Box::pin(async {}));
        injector.register_singleton::<dyn EventManager>(Arc::new(events));
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(
            injector,
            dyn LearningAssetReviewRepository,
            SqliteLearningAssetReviewRepository
        );
        register_scope!(
            injector,
            dyn LearningAssetReviewLogRepository,
            SqliteLearningAssetReviewLogRepository
        );
        register_scope!(
            injector,
            dyn CardReviewRepository,
            SqliteCardReviewRepository
        );
        register_scope!(
            injector,
            dyn StudyProfileRepository,
            SqliteStudyProfileRepository
        );
        register_scope!(
            injector,
            dyn ElementIndexService,
            DefaultElementIndexService
        );
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(
            injector,
            dyn ProfileResolutionService,
            DefaultProfileResolutionService
        );
        register_scope!(
            injector,
            dyn LearningAssetSchedulingService,
            DefaultLearningAssetSchedulingService
        );
        register_scope!(
            injector,
            dyn ElementStatusService,
            DefaultElementStatusService
        );
        register_scope!(
            injector,
            dyn ElementCreationService,
            DefaultElementCreationService
        );
        register_scope!(
            injector,
            dyn LearningAssetPartsService,
            DefaultLearningAssetPartsService
        );
        injector
    }

    const INTRO: &str = r#"{"type":"paragraph","children":[{"type":"text","text":"Intro"}]}"#;
    const RULE: &str = r#"{"type":"horizontalrule","version":1}"#;
    const HEADING: &str =
        r#"{"type":"heading","tag":"h1","children":[{"type":"text","text":"One"}]}"#;
    const BODY: &str = r#"{"type":"paragraph","children":[{"type":"highlight","ids":["extract"],"children":[{"type":"text","text":"Body"}]}]}"#;

    /// An asset "Book" of two splits: an intro and a rule, then a heading and its text.
    async fn create_book(scope: &InjectorScope<'_>, placement: Placement) -> Uuid {
        scope
            .resolve::<dyn StudyProfileRepository>()
            .await
            .create(&StudyProfile {
                priority_inheritance_policy: PriorityInheritancePolicy {
                    placement,
                    ..Default::default()
                },
                id: Uuid::new_v4(),
                created_at: Utc::now(),
                modified_at: Utc::now(),
                name: "test".into(),
                is_default: true,
                desired_retention: 0.9,
                fsrs_params: None,
                learning_steps: None,
                relearning_steps: None,
                maximum_interval_days: DEFAULT_MAXIMUM_INTERVAL_DAYS,
                new_cards_per_day: DEFAULT_NEW_CARDS_PER_DAY,
                leech_threshold: DEFAULT_LEECH_THRESHOLD,
                leech_action: LeechAction::TagOnly,
                card_initial_interval_days: 1.0,
                bury_new_siblings: false,
                bury_review_siblings: false,
                learning_asset_schedule: ReadingSchedule::LEARNING_ASSET_DEFAULT,
                extract_schedule: ReadingSchedule::EXTRACT_DEFAULT,
                recall_enabled: DEFAULT_RECALL_ENABLED,
                recall_heading_level: DEFAULT_RECALL_HEADING_LEVEL,
                recall_min_words: DEFAULT_RECALL_MIN_WORDS,
            })
            .await
            .unwrap();
        let document = |blocks: [&str; 2]| {
            LexicalDocument::from(format!(
                r#"{{"root":{{"children":[{}]}}}}"#,
                blocks.join(",")
            ))
        };
        let id = Uuid::new_v4();
        scope
            .resolve::<dyn ElementCreationService>()
            .await
            .create_learning_asset(CreateLearningAssetDto {
                id,
                meta: CreateMetaDto {
                    name: Some("Book".into()),
                    parent: None,
                    origin: Origin::Inherited,
                },
                r#type: LearningAssetType::Extracted,
                splits: vec![document([INTRO, RULE]), document([HEADING, BODY])],
                initial_priority_position: None,
                pdf_bytes_base64: None,
                pdf_page_count: None,
                tags: Some(vec!["tag".into()]),
            })
            .await
            .unwrap();
        id
    }

    const SETTINGS: LearningAssetPartSettings = LearningAssetPartSettings {
        heading_level: Some(1),
        at_horizontal_rules: false,
        min_words: 0,
    };

    fn chosen(split: u32) -> ChosenPartDto {
        ChosenPartDto {
            id: Uuid::new_v4(),
            start: ReadingPosition { split, block: 0 },
        }
    }

    #[tokio::test]
    async fn split_two_parts_creates_them_in_order_under_the_finished_original() {
        for placement in [Placement::AboveParent, Placement::BelowParent] {
            // Arrange

            let injector = initialize_test_injector().await;
            let scope = injector.start_scope();
            let book = create_book(&scope, placement).await;
            let parts = vec![chosen(0), chosen(1)];
            let ids = [parts[0].id, parts[1].id];

            // Act

            scope
                .resolve::<dyn LearningAssetPartsService>()
                .await
                .split(SplitLearningAssetRequestDto {
                    learning_asset_id: book,
                    settings: SETTINGS,
                    joined: Vec::new(),
                    parts,
                })
                .await
                .unwrap();

            // Assert

            let metas = scope.resolve::<dyn MetaRepository>().await;
            let assets = scope.resolve::<dyn LearningAssetRepository>().await;
            let reviews = scope.resolve::<dyn LearningAssetReviewRepository>().await;
            let first = metas.get_by_id(ids[0]).await.unwrap();
            let second = metas.get_by_id(ids[1]).await.unwrap();
            let original = ElementId::LearningAsset(book);
            assert_eq!("Book – Intro", first.name);
            assert_eq!("Book – One", second.name);
            for meta in [&first, &second] {
                assert_eq!(Some(original), meta.parent);
                assert_eq!(Some(original), meta.derived_from);
                assert_eq!(1, metas.get_tags(meta.element_id).await.unwrap().len());
            }
            assert!(first.position < second.position);
            assert!(first.priority < second.priority);

            let texts = assets.get_split_texts(ids[1]).await.unwrap();
            assert_eq!("One\nBody", texts[0].text);
            // The highlight stays the original's, as removing it trashes the extract made from it.
            let copied = assets.get_split_contents(ids[1], 0..=0).await.unwrap();
            assert!(!copied[0].content.contains("highlight"));
            let kept = assets.get_split_contents(book, 1..=1).await.unwrap();
            assert!(kept[0].content.contains("highlight"));
            // The rule that set the intro apart isn't copied.
            assert_eq!(vec![(0, 1)], assets.get_block_counts(ids[0]).await.unwrap());
            assert_eq!(2, assets.get_block_counts(book).await.unwrap().len());

            let finished = |review: Option<
                crate::study::entities::learning_asset_review::LearningAssetReview,
            >| review.unwrap().finished_at.is_some();
            assert!(finished(reviews.get_by_element_id(book).await.unwrap()));
            assert!(!finished(reviews.get_by_element_id(ids[0]).await.unwrap()));
        }
    }

    #[tokio::test]
    async fn split_start_of_no_part_returns_unknown_part_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let book = create_book(&scope, Placement::AboveParent).await;

        // Act

        let actual = scope
            .resolve::<dyn LearningAssetPartsService>()
            .await
            .split(SplitLearningAssetRequestDto {
                learning_asset_id: book,
                settings: SETTINGS,
                joined: Vec::new(),
                parts: vec![chosen(9)],
            })
            .await;

        // Assert

        assert!(matches!(actual, Err(LearningAssetPartsError::UnknownPart)));
    }

    #[tokio::test]
    async fn preview_without_settings_uses_the_defaults_across_stored_splits() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let book = create_book(&scope, Placement::AboveParent).await;

        // Act

        let actual = scope
            .resolve::<dyn LearningAssetPartsService>()
            .await
            .preview(LearningAssetPartsPreviewRequestDto {
                learning_asset_id: book,
                settings: None,
                joined: Vec::new(),
            })
            .await
            .unwrap();

        // Assert

        assert_eq!(vec![1], actual.heading_levels);
        assert!(actual.has_horizontal_rules);
        // One heading isn't enough to split at, so the rule is used; both parts are then too short.
        assert!(actual.settings.at_horizontal_rules);
        assert_eq!(1, actual.parts.len());
    }
}
