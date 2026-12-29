use crate::elements::value_objects::lexical_document::LexicalDocument;
use crate::elements::value_objects::reading_position::ReadingPosition;
use std::sync::Arc;

use async_trait::async_trait;
use base64::{Engine as _, engine::general_purpose};
use chrono::{DateTime, Utc};
use fractional_index::FractionalIndex;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::assets::services::asset_service::AssetService;
use crate::common::event_manager::EventManager;
use crate::common::utils::day_boundary::{due_in_days, start_of_day_utc};
use crate::elements::dto::create_card_dto::CreateCardDto;
use crate::elements::dto::create_extract_dto::CreateExtractDto;
use crate::elements::dto::create_folder_dto::CreateFolderDto;
use crate::elements::dto::create_learning_asset_dto::CreateLearningAssetDto;
use crate::elements::dto::tree_dto::MetaNodeDto;
use crate::elements::entities::card::Card;
use crate::elements::entities::extract::Extract;
use crate::elements::entities::folder::Folder;
use crate::elements::entities::learning_asset::LearningAsset;
use crate::elements::entities::learning_asset_split::LearningAssetSplit;
use crate::elements::entities::traits::Element;
use crate::elements::events::element_created_event::{
    ELEMENT_CREATED_EVENT, ElementCreatedEventDto,
};
use crate::elements::repositories::card_repository::CardRepository;
use crate::elements::repositories::extract_repository::ExtractRepository;
use crate::elements::repositories::folder_repository::FolderRepository;
use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::services::element_creation_service::{
    ElementCreationError, ElementCreationService,
};
use crate::elements::services::element_index_service::ElementIndexService;
use crate::elements::services::priority_service::PriorityService;
use crate::elements::utils::auto_name::auto_name;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::learning_asset_content::LearningAssetContent;
use crate::elements::value_objects::learning_asset_type::LearningAssetType;
use crate::elements::value_objects::meta::Meta;
use crate::elements::value_objects::name_source::NameSource;
use crate::elements::value_objects::new_card_due::NewCardDue;
use crate::elements::value_objects::origin::Origin;
use crate::study::entities::card_review::CardReview;
use crate::study::entities::learning_asset_review::LearningAssetReview;
use crate::study::entities::study_profile::StudyProfile;
use crate::study::repositories::card_review_repository::CardReviewRepository;
use crate::study::repositories::learning_asset_review_repository::LearningAssetReviewRepository;
use crate::study::services::profile_resolution_service::ProfileResolutionService;

/// Where a new element comes from, with an inherited origin resolved from its parent.
struct ResolvedOrigin {
    derived_from: Option<ElementId>,
    bibliographical_source_id: Option<Uuid>,
}

#[derive(ScopeInjectable)]
pub struct DefaultElementCreationService {
    folder_repository: Arc<dyn FolderRepository>,
    learning_asset_repository: Arc<dyn LearningAssetRepository>,
    extract_repository: Arc<dyn ExtractRepository>,
    card_repository: Arc<dyn CardRepository>,
    index_service: Arc<dyn ElementIndexService>,
    priority_service: Arc<dyn PriorityService>,
    learning_asset_review_repository: Arc<dyn LearningAssetReviewRepository>,
    card_review_repository: Arc<dyn CardReviewRepository>,
    profile_resolution_service: Arc<dyn ProfileResolutionService>,
    meta_repository: Arc<dyn MetaRepository>,
    event_manager: Arc<dyn EventManager>,
    asset_service: Arc<dyn AssetService>,
}

#[async_trait]
impl ElementCreationService for DefaultElementCreationService {
    async fn create_folder(&self, dto: CreateFolderDto) -> Result<(), ElementCreationError> {
        let parent = dto.meta.parent;
        let position = self.index_service.get_new_last_index(parent).await?;
        let now = Utc::now();
        let ResolvedOrigin {
            derived_from,
            bibliographical_source_id,
        } = self.resolve_origin(parent, dto.meta.origin).await?;
        let profile = self
            .profile_resolution_service
            .resolve_profile(parent)
            .await?;
        let priority = self
            .resolve_priority(derived_from, parent, &profile)
            .await?;

        let element_id = ElementId::Folder(dto.id);
        let (name, name_source) = resolve_name(dto.meta.name, &[], now);

        let folder = Folder {
            meta: Meta {
                element_id,
                name,
                name_source,
                suspended: false,
                parent,
                position,
                priority,
                study_profile_id: None,
                bibliographical_source_id,
                derived_from,
                created_at: now,
                modified_at: now,
            },
        };
        let element = MetaNodeDto::from(folder.meta());
        self.folder_repository.create(folder).await?;
        self.set_initial_tags(parent, element_id, dto.tags).await?;
        self.emit_element_created(parent, element).await;
        Ok(())
    }

    async fn create_learning_asset(
        &self,
        dto: CreateLearningAssetDto,
    ) -> Result<(), ElementCreationError> {
        let element_id = ElementId::LearningAsset(dto.id);
        let parent = dto.meta.parent;
        let position = self.index_service.get_new_last_index(parent).await?;
        let ResolvedOrigin {
            derived_from,
            bibliographical_source_id,
        } = self.resolve_origin(parent, dto.meta.origin).await?;
        let now = Utc::now();
        let profile = self
            .profile_resolution_service
            .resolve_profile(parent)
            .await?;
        let priority = match dto.initial_priority_position {
            Some(position) => {
                self.priority_service
                    .get_priority_for_position(position)
                    .await?
            }
            None => {
                self.resolve_priority(derived_from, parent, &profile)
                    .await?
            }
        };

        let first_split = dto.splits.first();
        let (name, name_source) = resolve_name(dto.meta.name, first_split.as_slice(), now);

        let learning_asset = LearningAsset {
            r#type: dto.r#type,
            meta: Meta {
                element_id,
                name,
                name_source,
                suspended: false,
                parent,
                position,
                priority,
                study_profile_id: None,
                bibliographical_source_id,
                derived_from,
                created_at: now,
                modified_at: now,
            },
            read_point: ReadingPosition::default(),
            interval_multiplier: profile.learning_asset_schedule.initial_interval_multiplier,
        };
        let content = match dto.r#type {
            LearningAssetType::Pdf => {
                let bytes = dto
                    .pdf_bytes_base64
                    .as_deref()
                    .and_then(|b| general_purpose::STANDARD.decode(b).ok())
                    .ok_or(ElementCreationError::InvalidPdfBytes)?;
                let page_count = dto
                    .pdf_page_count
                    .filter(|&count| count > 0)
                    .ok_or(ElementCreationError::InvalidPdfPageCount)?;
                LearningAssetContent::Pdf { bytes, page_count }
            }
            LearningAssetType::Extracted => {
                let mut splits = Vec::with_capacity(dto.splits.len());
                for (seq, content) in dto.splits.into_iter().enumerate() {
                    splits.push(LearningAssetSplit::new(
                        seq as u32,
                        self.asset_service.ingest_content(content).await?,
                    ));
                }
                LearningAssetContent::Extracted(splits)
            }
        };
        let element = MetaNodeDto::from(learning_asset.meta());
        self.learning_asset_repository
            .create(learning_asset, content)
            .await?;
        self.ensure_learning_asset_review(element_id, profile)
            .await?;
        self.set_initial_tags(parent, element_id, dto.tags).await?;
        self.emit_element_created(parent, element).await;
        Ok(())
    }

    async fn create_extract(&self, dto: CreateExtractDto) -> Result<(), ElementCreationError> {
        let element_id = ElementId::Extract(dto.id);
        let parent = dto.meta.parent;
        let position = self.index_service.get_new_last_index(parent).await?;
        let ResolvedOrigin {
            derived_from,
            bibliographical_source_id,
        } = self.resolve_origin(parent, dto.meta.origin).await?;
        let now = Utc::now();
        let profile = self
            .profile_resolution_service
            .resolve_profile(parent)
            .await?;
        let priority = self
            .resolve_priority(derived_from, parent, &profile)
            .await?;

        let (name, name_source) = resolve_name(dto.meta.name, &[&dto.content], now);

        let extract = Extract {
            meta: Meta {
                element_id,
                name,
                name_source,
                suspended: false,
                parent,
                position,
                priority,
                study_profile_id: None,
                bibliographical_source_id,
                derived_from,
                created_at: now,
                modified_at: now,
            },
            content: self.asset_service.ingest_content(dto.content).await?,
            interval_multiplier: profile.extract_schedule.initial_interval_multiplier,
        };
        let element = MetaNodeDto::from(extract.meta());
        self.extract_repository.create(extract).await?;
        // Extracts are reviewed like learning_assets.
        self.ensure_learning_asset_review(element_id, profile)
            .await?;
        self.copy_parent_tags(parent, element_id).await?;
        self.emit_element_created(parent, element).await;
        Ok(())
    }

    async fn create_card(&self, dto: CreateCardDto) -> Result<(), ElementCreationError> {
        self.create_cards(vec![dto], NewCardDue::FromProfile).await
    }

    async fn create_cards(
        &self,
        dtos: Vec<CreateCardDto>,
        due: NewCardDue,
    ) -> Result<(), ElementCreationError> {
        let mut resolved = Vec::with_capacity(dtos.len());
        for dto in dtos {
            let origin = self
                .resolve_origin(dto.meta.parent, dto.meta.origin.clone())
                .await?;
            resolved.push((dto, origin));
        }
        // Consecutive cards sharing a parent and an origin element take one slot in the queue.
        let mut resolved = resolved.into_iter().peekable();
        while let Some(first) = resolved.next() {
            let (dto, origin) = &first;
            let key = (dto.meta.parent, origin.derived_from);
            let mut siblings = vec![first];
            while let Some(next) =
                resolved.next_if(|(dto, origin)| (dto.meta.parent, origin.derived_from) == key)
            {
                siblings.push(next);
            }
            self.create_sibling_cards(key.0, key.1, siblings, due)
                .await?;
        }
        Ok(())
    }
}

/// The given name, else one derived from `contents`.
fn resolve_name(
    name: Option<String>,
    contents: &[&LexicalDocument],
    created_at: DateTime<Utc>,
) -> (String, NameSource) {
    match name {
        Some(name) => (name, NameSource::Manual),
        None => (auto_name(contents, created_at), NameSource::Automatic),
    }
}

impl DefaultElementCreationService {
    /// Cards under `parent` derived from `derived_from`, each with its resolved origin.
    async fn create_sibling_cards(
        &self,
        parent: Option<ElementId>,
        derived_from: Option<ElementId>,
        cards: Vec<(CreateCardDto, ResolvedOrigin)>,
        due: NewCardDue,
    ) -> Result<(), ElementCreationError> {
        // A new card has no profile of its own, so it studies with its parent's.
        let profile = self
            .profile_resolution_service
            .resolve_profile(parent)
            .await?;
        let priorities = self
            .priority_service
            .get_priorities_for_new_elements(
                derived_from.or(parent),
                profile.priority_inheritance_policy,
                cards.len(),
            )
            .await?;
        let tags = self.parent_tag_names(parent).await?;
        let mut position = self.index_service.get_new_last_index(parent).await?;

        for ((dto, origin), priority) in cards.into_iter().zip(priorities) {
            let ResolvedOrigin {
                derived_from,
                bibliographical_source_id,
            } = origin;
            let element_id = ElementId::Card(dto.id);
            let now = Utc::now();
            let content = dto.content.normalized();
            let (name, name_source) = resolve_name(dto.meta.name, &content.documents(), now);
            let content = self.asset_service.ingest_card(content).await?;
            let next_position = FractionalIndex::new_after(&position);
            let card = Card {
                meta: Meta {
                    element_id,
                    name,
                    name_source,
                    suspended: false,
                    parent,
                    position,
                    priority,
                    study_profile_id: None,
                    bibliographical_source_id,
                    derived_from,
                    created_at: now,
                    modified_at: now,
                },
                content,
            };
            position = next_position;
            let element = MetaNodeDto::from(card.meta());
            self.card_repository.create(card).await?;
            self.ensure_card_review(dto.id, &profile, due).await?;
            if !tags.is_empty() {
                self.meta_repository
                    .add_tags(element_id, tags.clone())
                    .await?;
            }
            self.emit_element_created(parent, element).await;
        }
        Ok(())
    }

    async fn emit_element_created(&self, parent: Option<ElementId>, element: MetaNodeDto) {
        let body = serde_json::to_value(ElementCreatedEventDto {
            parent_id: parent.map(|parent_id| parent_id.id()),
            element,
        })
        .expect("ElementCreatedEventDto always serializes");
        self.event_manager.push(ELEMENT_CREATED_EVENT, body).await;
    }

    async fn resolve_origin(
        &self,
        parent: Option<ElementId>,
        origin: Origin,
    ) -> Result<ResolvedOrigin, ElementCreationError> {
        let source = match origin {
            Origin::Custom {
                derived_from,
                bibliographical_source_id,
            } => {
                return Ok(ResolvedOrigin {
                    derived_from,
                    bibliographical_source_id,
                });
            }
            Origin::Inherited => parent,
            Origin::InheritedFrom { element } => Some(element),
        };
        let bibliographical_source_id = match source {
            Some(source) => {
                self.meta_repository
                    .get_by_id(source.id())
                    .await?
                    .bibliographical_source_id
            }
            None => None,
        };
        Ok(ResolvedOrigin {
            derived_from: source,
            bibliographical_source_id,
        })
    }

    /// Places a new element relative to what it was derived from (else its tree parent), so it needn't be
    /// triaged again, following the effective profile's priority inheritance.
    async fn resolve_priority(
        &self,
        derived_from: Option<ElementId>,
        parent: Option<ElementId>,
        profile: &StudyProfile,
    ) -> Result<FractionalIndex, ElementCreationError> {
        let priority = self
            .priority_service
            .get_priority_for_new_element(
                derived_from.or(parent),
                profile.priority_inheritance_policy,
            )
            .await?;
        Ok(priority)
    }

    /// `None` copies the parent's tags; `Some` (even empty) is used instead of them.
    async fn set_initial_tags(
        &self,
        parent: Option<ElementId>,
        element_id: ElementId,
        tags: Option<Vec<String>>,
    ) -> Result<(), ElementCreationError> {
        match tags {
            None => self.copy_parent_tags(parent, element_id).await,
            Some(tags) if tags.is_empty() => Ok(()),
            Some(tags) => Ok(self.meta_repository.add_tags(element_id, tags).await?),
        }
    }

    async fn copy_parent_tags(
        &self,
        parent: Option<ElementId>,
        element_id: ElementId,
    ) -> Result<(), ElementCreationError> {
        let tag_names = self.parent_tag_names(parent).await?;
        if tag_names.is_empty() {
            return Ok(());
        }
        self.meta_repository.add_tags(element_id, tag_names).await?;
        Ok(())
    }

    async fn parent_tag_names(
        &self,
        parent: Option<ElementId>,
    ) -> Result<Vec<String>, ElementCreationError> {
        let Some(parent_id) = parent else {
            return Ok(Vec::new());
        };
        let tags = self.meta_repository.get_tags(parent_id).await?;
        Ok(tags.into_iter().map(|tag| tag.name).collect())
    }

    async fn ensure_learning_asset_review(
        &self,
        element_id: ElementId,
        profile: StudyProfile,
    ) -> Result<(), ElementCreationError> {
        let exists = self
            .learning_asset_review_repository
            .get_by_element_id(element_id.id())
            .await?
            .is_some();
        if exists {
            return Ok(());
        }

        let review = LearningAssetReview {
            element_id,
            due: due_in_days(profile.reading_schedule(element_id).initial_interval_days),
            interval_days: 0.0,
            last_reviewed: None,
            finished_at: None,
        };
        self.learning_asset_review_repository
            .upsert(&review)
            .await?;
        Ok(())
    }

    async fn ensure_card_review(
        &self,
        card_id: Uuid,
        profile: &StudyProfile,
        due: NewCardDue,
    ) -> Result<(), ElementCreationError> {
        let exists = self
            .card_review_repository
            .get_by_card_id(card_id)
            .await?
            .is_some();
        if exists {
            return Ok(());
        }

        let review = CardReview::new_for_profile(card_id, profile);
        let review = match due {
            NewCardDue::FromProfile => review,
            NewCardDue::On(date) => CardReview {
                due: start_of_day_utc(date),
                ..review
            },
        };
        self.card_review_repository.upsert(&review).await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use crate::bibliographical_sources::entities::bibliographical_source::BibliographicalSource;
    use crate::bibliographical_sources::repositories::bibliographical_source_repository::BibliographicalSourceRepository;
    use crate::bibliographical_sources::value_objects::bibliographical_source_type::BibliographicalSourceType;
    use crate::elements::dto::create_meta_dto::CreateMetaDto;
    use crate::infrastructure::repositories::sqlite::sqlite_bibliographical_source_repository::SqliteBibliographicalSourceRepository;
    use crate::study::value_objects::priority_inheritance_policy::{
        Placement, PriorityInheritancePolicy,
    };
    use crate::study::value_objects::reading_schedule::ReadingSchedule;
    use chrono::Days;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::{
        common::event_manager::{EventManager, MockEventManager},
        common::utils::day_boundary::today,
        elements::repositories::meta_repository::MetaRepository,
        elements::services::implementations::default_element_index_service::DefaultElementIndexService,
        elements::services::implementations::default_priority_service::DefaultPriorityService,
        infrastructure::repositories::sqlite::{
            sqlite_card_repository::SqliteCardRepository,
            sqlite_card_review_repository::SqliteCardReviewRepository,
            sqlite_extract_repository::SqliteExtractRepository,
            sqlite_folder_repository::SqliteFolderRepository,
            sqlite_learning_asset_repository::SqliteLearningAssetRepository,
            sqlite_learning_asset_review_repository::SqliteLearningAssetReviewRepository,
            sqlite_meta_repository::SqliteMetaRepository,
            sqlite_study_profile_repository::SqliteStudyProfileRepository,
        },
        study::entities::study_profile::StudyProfile,
        study::repositories::study_profile_repository::StudyProfileRepository,
        study::services::implementations::default_profile_resolution_service::DefaultProfileResolutionService,
        study::value_objects::card_state::CardState,
        test_utils::create_test_injector,
    };

    use super::*;

    fn permissive_event_manager() -> Arc<dyn EventManager> {
        let mut mock = MockEventManager::new();
        mock.expect_push().returning(|_, _| Box::pin(async {}));
        Arc::new(mock)
    }

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        injector.register_singleton::<dyn EventManager>(permissive_event_manager());
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn ElementIndexService,
            DefaultElementIndexService
        );
        register_scope!(injector, dyn PriorityService, DefaultPriorityService);
        register_scope!(
            injector,
            dyn LearningAssetReviewRepository,
            SqliteLearningAssetReviewRepository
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
            dyn ProfileResolutionService,
            DefaultProfileResolutionService
        );
        register_scope!(
            injector,
            dyn ElementCreationService,
            DefaultElementCreationService
        );
        injector
    }

    async fn create_service(
        scope: &injector::injector_scope::InjectorScope<'_>,
    ) -> Arc<dyn ElementCreationService> {
        scope.resolve::<dyn ElementCreationService>().await
    }

    async fn create_tagged_parent_folder(
        scope: &injector::injector_scope::InjectorScope<'_>,
        tags: Vec<String>,
    ) -> ElementId {
        let element_id = ElementId::Folder(Uuid::new_v4());
        let folder = Folder {
            meta: Meta {
                element_id,
                name: "parent".into(),
                name_source: NameSource::Manual,
                suspended: false,
                parent: None,
                position: FractionalIndex::default(),
                priority: FractionalIndex::default(),
                study_profile_id: None,
                bibliographical_source_id: None,
                derived_from: None,
                created_at: Utc::now(),
                modified_at: Utc::now(),
            },
        };
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(folder)
            .await
            .unwrap();
        scope
            .resolve::<dyn MetaRepository>()
            .await
            .update_tags(element_id, tags)
            .await
            .unwrap();
        element_id
    }

    fn dto_meta(parent: Option<ElementId>) -> crate::elements::dto::create_meta_dto::CreateMetaDto {
        crate::elements::dto::create_meta_dto::CreateMetaDto {
            name: Some("test".into()),
            parent,
            origin: Origin::Custom {
                derived_from: None,
                bibliographical_source_id: None,
            },
        }
    }

    async fn create_test_profile(
        scope: &injector::injector_scope::InjectorScope<'_>,
        initial_interval_days: f32,
    ) -> Uuid {
        create_test_profile_with_intervals(scope, initial_interval_days, initial_interval_days)
            .await
    }

    async fn create_test_profile_with_intervals(
        scope: &injector::injector_scope::InjectorScope<'_>,
        initial_interval_days: f32,
        card_initial_interval_days: f32,
    ) -> Uuid {
        let profile_repo = scope.resolve::<dyn StudyProfileRepository>().await;
        let profile = StudyProfile {
            id: Uuid::new_v4(),
            created_at: Utc::now(),
            modified_at: Utc::now(),
            name: "test".into(),
            is_default: true,
            desired_retention: 0.9,
            fsrs_params: None,
            learning_steps: None,
            relearning_steps: None,
            learning_asset_schedule: ReadingSchedule {
                initial_interval_days,
                ..ReadingSchedule::LEARNING_ASSET_DEFAULT
            },
            extract_schedule: ReadingSchedule {
                initial_interval_days,
                ..ReadingSchedule::EXTRACT_DEFAULT
            },
            maximum_interval_days:
                crate::study::entities::study_profile::DEFAULT_MAXIMUM_INTERVAL_DAYS,
            new_cards_per_day: crate::study::entities::study_profile::DEFAULT_NEW_CARDS_PER_DAY,
            leech_threshold: crate::study::entities::study_profile::DEFAULT_LEECH_THRESHOLD,
            leech_action: crate::study::value_objects::leech_action::LeechAction::TagOnly,
            card_initial_interval_days,
            bury_new_siblings: false,
            bury_review_siblings: false,
            recall_enabled: true,
            recall_heading_level: 2,
            recall_min_words: 200,
            priority_inheritance_policy: PriorityInheritancePolicy::default(),
        };
        profile_repo.create(&profile).await.unwrap();
        profile.id
    }

    async fn create_test_profile_with_policy(
        scope: &injector::injector_scope::InjectorScope<'_>,
        priority_inheritance_policy: PriorityInheritancePolicy,
    ) -> Uuid {
        let profile_repo = scope.resolve::<dyn StudyProfileRepository>().await;
        let profile = StudyProfile {
            id: Uuid::new_v4(),
            created_at: Utc::now(),
            modified_at: Utc::now(),
            name: "test".into(),
            is_default: true,
            desired_retention: 0.9,
            fsrs_params: None,
            learning_steps: None,
            relearning_steps: None,
            learning_asset_schedule: ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule: ReadingSchedule::EXTRACT_DEFAULT,
            maximum_interval_days:
                crate::study::entities::study_profile::DEFAULT_MAXIMUM_INTERVAL_DAYS,
            new_cards_per_day: crate::study::entities::study_profile::DEFAULT_NEW_CARDS_PER_DAY,
            leech_threshold: crate::study::entities::study_profile::DEFAULT_LEECH_THRESHOLD,
            leech_action: crate::study::value_objects::leech_action::LeechAction::TagOnly,
            card_initial_interval_days: 1.0,
            bury_new_siblings: false,
            bury_review_siblings: false,
            recall_enabled: true,
            recall_heading_level: 2,
            recall_min_words: 200,
            priority_inheritance_policy,
        };
        profile_repo.create(&profile).await.unwrap();
        profile.id
    }

    #[tokio::test]
    async fn create_learning_asset_fractional_initial_interval_is_due_from_the_start_of_the_day() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 3.5).await;
        let service = create_service(&scope).await;
        let dto = CreateLearningAssetDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            r#type: LearningAssetType::Extracted,
            pdf_bytes_base64: None,
            pdf_page_count: None,
            splits: Vec::new(),
            initial_priority_position: None,
            tags: None,
        };
        let element_id = ElementId::LearningAsset(dto.id);

        // Act

        service.create_learning_asset(dto).await.unwrap();

        // Assert

        let review = scope
            .resolve::<dyn LearningAssetReviewRepository>()
            .await
            .get_by_element_id(element_id.id())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(start_of_day_utc(today() + Days::new(3)), review.due);
    }

    #[tokio::test]
    async fn create_learning_asset_pdf_with_zero_page_count_returns_invalid_pdf_page_count_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let service = create_service(&scope).await;
        let dto = CreateLearningAssetDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            r#type: LearningAssetType::Pdf,
            pdf_bytes_base64: Some(general_purpose::STANDARD.encode(b"%PDF-1.4")),
            pdf_page_count: Some(0),
            splits: Vec::new(),
            initial_priority_position: None,
            tags: None,
        };

        // Act

        let result = service.create_learning_asset(dto).await;

        // Assert

        assert!(matches!(
            result,
            Err(ElementCreationError::InvalidPdfPageCount)
        ));
    }

    #[tokio::test]
    async fn create_learning_asset_with_initial_priority_position_does_not_take_the_front() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let service = create_service(&scope).await;
        let priority_service = scope.resolve::<dyn PriorityService>().await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;

        // An existing element already sits at the front of the queue.
        let existing_dto = CreateLearningAssetDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            r#type: LearningAssetType::Extracted,
            pdf_bytes_base64: None,
            pdf_page_count: None,
            splits: Vec::new(),
            initial_priority_position: None,
            tags: None,
        };
        service.create_learning_asset(existing_dto).await.unwrap();

        let dto = CreateLearningAssetDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            r#type: LearningAssetType::Extracted,
            pdf_bytes_base64: None,
            pdf_page_count: None,
            splits: Vec::new(),
            initial_priority_position: Some(2),
            tags: None,
        };
        let element_id = ElementId::LearningAsset(dto.id);

        // Act — position 2 of the resulting 2 elements, i.e. the back.

        service.create_learning_asset(dto).await.unwrap();

        // Assert

        let created = meta_repository.get_by_id(element_id.id()).await.unwrap();
        let front = priority_service.get_priority_for_position(1).await.unwrap();
        assert!(created.priority > front);
    }

    #[tokio::test]
    async fn create_card_creates_review_due_today_plus_card_initial_interval() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile_with_intervals(&scope, 5.0, 2.0).await;
        let service = create_service(&scope).await;
        let dto = CreateCardDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            content: Default::default(),
        };
        let card_id = dto.id;

        // Act

        service.create_card(dto).await.unwrap();

        // Assert

        let review = scope
            .resolve::<dyn CardReviewRepository>()
            .await
            .get_by_card_id(card_id)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(due_in_days(2.0), review.due);
        assert_eq!(CardState::New, review.state);
    }

    #[tokio::test]
    async fn create_extract_creates_learning_asset_review() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let service = create_service(&scope).await;
        let dto = CreateExtractDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            content: String::new().into(),
            pdf_regions: Vec::new(),
        };
        let element_id = ElementId::Extract(dto.id);

        // Act

        service.create_extract(dto).await.unwrap();

        // Assert

        let review = scope
            .resolve::<dyn LearningAssetReviewRepository>()
            .await
            .get_by_element_id(element_id.id())
            .await
            .unwrap();
        assert!(review.is_some());
    }

    #[tokio::test]
    async fn create_extract_no_name_names_it_automatically_after_content() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let service = create_service(&scope).await;
        let dto = CreateExtractDto {
            id: Uuid::new_v4(),
            meta: crate::elements::dto::create_meta_dto::CreateMetaDto {
                name: None,
                ..dto_meta(None)
            },
            content: r#"{"root":{"children":[{"type":"paragraph","children":[{"type":"text","text":"Cell biology"}]}]}}"#.into(),
            pdf_regions: Vec::new(),
        };
        let element_id = ElementId::Extract(dto.id);

        // Act

        service.create_extract(dto).await.unwrap();

        // Assert

        let meta = scope
            .resolve::<dyn MetaRepository>()
            .await
            .get_by_id(element_id.id())
            .await
            .unwrap();
        assert_eq!("Cell biology", meta.name);
        assert_eq!(NameSource::Automatic, meta.name_source);
    }

    #[tokio::test]
    async fn create_extract_given_name_keeps_it_manual() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let service = create_service(&scope).await;
        let dto = CreateExtractDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            content: String::new().into(),
            pdf_regions: Vec::new(),
        };
        let element_id = ElementId::Extract(dto.id);

        // Act

        service.create_extract(dto).await.unwrap();

        // Assert

        let meta = scope
            .resolve::<dyn MetaRepository>()
            .await
            .get_by_id(element_id.id())
            .await
            .unwrap();
        assert_eq!(NameSource::Manual, meta.name_source);
    }

    async fn create_test_profile_with_schedules(
        scope: &injector::injector_scope::InjectorScope<'_>,
        learning_asset_schedule: ReadingSchedule,
        extract_schedule: ReadingSchedule,
    ) -> Uuid {
        let profile_repo = scope.resolve::<dyn StudyProfileRepository>().await;
        let profile = StudyProfile {
            id: Uuid::new_v4(),
            created_at: Utc::now(),
            modified_at: Utc::now(),
            name: "test".into(),
            is_default: true,
            desired_retention: 0.9,
            fsrs_params: None,
            learning_steps: None,
            relearning_steps: None,
            learning_asset_schedule,
            extract_schedule,
            maximum_interval_days:
                crate::study::entities::study_profile::DEFAULT_MAXIMUM_INTERVAL_DAYS,
            new_cards_per_day: crate::study::entities::study_profile::DEFAULT_NEW_CARDS_PER_DAY,
            leech_threshold: crate::study::entities::study_profile::DEFAULT_LEECH_THRESHOLD,
            leech_action: crate::study::value_objects::leech_action::LeechAction::TagOnly,
            card_initial_interval_days: 1.0,
            bury_new_siblings: false,
            bury_review_siblings: false,
            recall_enabled: true,
            recall_heading_level: 2,
            recall_min_words: 200,
            priority_inheritance_policy: PriorityInheritancePolicy::default(),
        };
        profile_repo.create(&profile).await.unwrap();
        profile.id
    }

    #[tokio::test]
    async fn create_learning_asset_valid_dto_seeds_interval_multiplier_from_profile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let learning_asset_schedule = ReadingSchedule {
            initial_interval_multiplier: 1.5,
            ..ReadingSchedule::LEARNING_ASSET_DEFAULT
        };
        create_test_profile_with_schedules(
            &scope,
            learning_asset_schedule,
            ReadingSchedule::EXTRACT_DEFAULT,
        )
        .await;
        let service = create_service(&scope).await;
        let dto = CreateLearningAssetDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            r#type: LearningAssetType::Extracted,
            pdf_bytes_base64: None,
            pdf_page_count: None,
            splits: Vec::new(),
            initial_priority_position: None,
            tags: None,
        };
        let learning_asset_id = dto.id;

        // Act

        service.create_learning_asset(dto).await.unwrap();

        // Assert

        let learning_asset = scope
            .resolve::<dyn LearningAssetRepository>()
            .await
            .get_by_id(learning_asset_id)
            .await
            .unwrap();
        assert_eq!(1.5, learning_asset.interval_multiplier);
    }

    #[tokio::test]
    async fn create_extract_valid_dto_seeds_interval_multiplier_from_extract_schedule() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let extract_schedule = ReadingSchedule {
            initial_interval_multiplier: 1.5,
            ..ReadingSchedule::EXTRACT_DEFAULT
        };
        create_test_profile_with_schedules(
            &scope,
            ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule,
        )
        .await;
        let service = create_service(&scope).await;
        let dto = CreateExtractDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            content: String::new().into(),
            pdf_regions: Vec::new(),
        };
        let extract_id = dto.id;

        // Act

        service.create_extract(dto).await.unwrap();

        // Assert

        let extract = scope
            .resolve::<dyn ExtractRepository>()
            .await
            .get_by_id(extract_id)
            .await
            .unwrap();
        assert_eq!(1.5, extract.interval_multiplier);
    }

    #[tokio::test]
    async fn create_extract_creates_review_due_today_plus_extract_initial_interval() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let extract_schedule = ReadingSchedule {
            initial_interval_days: 4.0,
            ..ReadingSchedule::EXTRACT_DEFAULT
        };
        create_test_profile_with_schedules(
            &scope,
            ReadingSchedule::LEARNING_ASSET_DEFAULT,
            extract_schedule,
        )
        .await;
        let service = create_service(&scope).await;
        let dto = CreateExtractDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            content: String::new().into(),
            pdf_regions: Vec::new(),
        };
        let element_id = ElementId::Extract(dto.id);

        // Act

        service.create_extract(dto).await.unwrap();

        // Assert

        let review = scope
            .resolve::<dyn LearningAssetReviewRepository>()
            .await
            .get_by_element_id(element_id.id())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(due_in_days(4.0), review.due);
    }

    #[tokio::test]
    async fn create_cards_siblings_keep_their_order_with_reviews_and_parent_tags() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let parent_id = create_tagged_parent_folder(&scope, vec!["a".into()]).await;
        let service = create_service(&scope).await;
        let dtos: Vec<CreateCardDto> = (0..3)
            .map(|_| CreateCardDto {
                id: Uuid::new_v4(),
                meta: dto_meta(Some(parent_id)),
                content: Default::default(),
            })
            .collect();
        let ids: Vec<Uuid> = dtos.iter().map(|dto| dto.id).collect();

        // Act

        service
            .create_cards(dtos, NewCardDue::FromProfile)
            .await
            .unwrap();

        // Assert

        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let children = meta_repository
            .get_children_ordered(Some(parent_id))
            .await
            .unwrap();
        let child_ids: Vec<Uuid> = children.iter().map(|meta| meta.element_id.id()).collect();
        assert_eq!(ids, child_ids);
        assert!(
            children
                .windows(2)
                .all(|pair| pair[0].priority < pair[1].priority)
        );
        let review_repository = scope.resolve::<dyn CardReviewRepository>().await;
        for id in ids {
            assert!(
                review_repository
                    .get_by_card_id(id)
                    .await
                    .unwrap()
                    .is_some()
            );
            let tags = meta_repository.get_tags(ElementId::Card(id)).await.unwrap();
            assert_eq!(
                vec!["a".to_string()],
                tags.into_iter().map(|tag| tag.name).collect::<Vec<_>>()
            );
        }
    }

    #[tokio::test]
    async fn create_cards_due_on_a_date_due_from_its_start() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 3.0).await;
        let service = create_service(&scope).await;
        let id = Uuid::new_v4();
        let date = chrono::NaiveDate::from_ymd_opt(2027, 3, 4).unwrap();
        let dto = CreateCardDto {
            id,
            meta: dto_meta(None),
            content: Default::default(),
        };

        // Act

        service
            .create_cards(vec![dto], NewCardDue::On(date))
            .await
            .unwrap();

        // Assert

        let review_repository = scope.resolve::<dyn CardReviewRepository>().await;
        let review = review_repository.get_by_card_id(id).await.unwrap().unwrap();
        assert_eq!(start_of_day_utc(date), review.due);
        assert_eq!(CardState::New, review.state);
    }

    #[tokio::test]
    async fn create_folder_parent_has_tags_copies_tags_to_folder() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let parent_id = create_tagged_parent_folder(&scope, vec!["a".into(), "b".into()]).await;
        let service = create_service(&scope).await;
        let dto = CreateFolderDto {
            id: Uuid::new_v4(),
            meta: dto_meta(Some(parent_id)),
            tags: None,
        };

        // Act

        service.create_folder(dto).await.unwrap();

        // Assert

        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let child = meta_repository
            .get_children_ordered(Some(parent_id))
            .await
            .unwrap()
            .into_iter()
            .next()
            .unwrap();
        let tags = meta_repository.get_tags(child.element_id).await.unwrap();
        let tag_names: Vec<String> = tags.into_iter().map(|tag| tag.name).collect();
        assert_eq!(vec!["a".to_string(), "b".to_string()], tag_names);
    }

    #[tokio::test]
    async fn create_folder_with_empty_tags_skips_parent_tags() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let parent_id = create_tagged_parent_folder(&scope, vec!["a".into()]).await;
        let service = create_service(&scope).await;
        let dto = CreateFolderDto {
            id: Uuid::new_v4(),
            meta: dto_meta(Some(parent_id)),
            tags: Some(Vec::new()),
        };
        let element_id = ElementId::Folder(dto.id);

        // Act

        service.create_folder(dto).await.unwrap();

        // Assert

        let tags = scope
            .resolve::<dyn MetaRepository>()
            .await
            .get_tags(element_id)
            .await
            .unwrap();
        assert!(tags.is_empty());
    }

    #[tokio::test]
    async fn create_learning_asset_parent_has_tags_copies_tags_to_learning_asset() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let parent_id = create_tagged_parent_folder(&scope, vec!["a".into(), "b".into()]).await;
        let service = create_service(&scope).await;
        let dto = CreateLearningAssetDto {
            id: Uuid::new_v4(),
            meta: dto_meta(Some(parent_id)),
            r#type: LearningAssetType::Extracted,
            pdf_bytes_base64: None,
            pdf_page_count: None,
            splits: Vec::new(),
            initial_priority_position: None,
            tags: None,
        };
        let element_id = ElementId::LearningAsset(dto.id);

        // Act

        service.create_learning_asset(dto).await.unwrap();

        // Assert

        let tags = scope
            .resolve::<dyn MetaRepository>()
            .await
            .get_tags(element_id)
            .await
            .unwrap();
        let tag_names: Vec<String> = tags.into_iter().map(|tag| tag.name).collect();
        assert_eq!(vec!["a".to_string(), "b".to_string()], tag_names);
    }

    #[tokio::test]
    async fn create_learning_asset_with_tags_uses_them_instead_of_parent_tags() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let parent_id = create_tagged_parent_folder(&scope, vec!["a".into(), "c".into()]).await;
        let service = create_service(&scope).await;
        let dto = CreateLearningAssetDto {
            id: Uuid::new_v4(),
            meta: dto_meta(Some(parent_id)),
            r#type: LearningAssetType::Extracted,
            pdf_bytes_base64: None,
            pdf_page_count: None,
            splits: Vec::new(),
            initial_priority_position: None,
            tags: Some(vec!["a".into(), "b".into()]),
        };
        let element_id = ElementId::LearningAsset(dto.id);

        // Act

        service.create_learning_asset(dto).await.unwrap();

        // Assert

        let tags = scope
            .resolve::<dyn MetaRepository>()
            .await
            .get_tags(element_id)
            .await
            .unwrap();
        let tag_names: Vec<String> = tags.into_iter().map(|tag| tag.name).collect();
        assert_eq!(vec!["a".to_string(), "b".to_string()], tag_names);
    }

    #[tokio::test]
    async fn create_extract_parent_has_tags_copies_tags_to_extract() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let parent_id = create_tagged_parent_folder(&scope, vec!["a".into(), "b".into()]).await;
        let service = create_service(&scope).await;
        let dto = CreateExtractDto {
            id: Uuid::new_v4(),
            meta: dto_meta(Some(parent_id)),
            content: String::new().into(),
            pdf_regions: Vec::new(),
        };
        let element_id = ElementId::Extract(dto.id);

        // Act

        service.create_extract(dto).await.unwrap();

        // Assert

        let tags = scope
            .resolve::<dyn MetaRepository>()
            .await
            .get_tags(element_id)
            .await
            .unwrap();
        let tag_names: Vec<String> = tags.into_iter().map(|tag| tag.name).collect();
        assert_eq!(vec!["a".to_string(), "b".to_string()], tag_names);
    }

    #[tokio::test]
    async fn create_card_parent_has_tags_copies_tags_to_card() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let parent_id = create_tagged_parent_folder(&scope, vec!["a".into(), "b".into()]).await;
        let service = create_service(&scope).await;
        let dto = CreateCardDto {
            id: Uuid::new_v4(),
            meta: dto_meta(Some(parent_id)),
            content: Default::default(),
        };
        let element_id = ElementId::Card(dto.id);

        // Act

        service.create_card(dto).await.unwrap();

        // Assert

        let tags = scope
            .resolve::<dyn MetaRepository>()
            .await
            .get_tags(element_id)
            .await
            .unwrap();
        let tag_names: Vec<String> = tags.into_iter().map(|tag| tag.name).collect();
        assert_eq!(vec!["a".to_string(), "b".to_string()], tag_names);
    }

    #[tokio::test]
    async fn create_card_inherited_from_another_element_takes_its_origin_and_the_parents_tags() {
        // Arrange

        let mut injector = initialize_test_injector().await;
        register_scope!(
            injector,
            dyn BibliographicalSourceRepository,
            SqliteBibliographicalSourceRepository
        );
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let source = BibliographicalSource {
            id: Uuid::new_v4(),
            title: "Book".into(),
            authors: None,
            publication_date: None,
            source_type: BibliographicalSourceType::File,
            location: None,
            created_at: Utc::now(),
            modified_at: Utc::now(),
        };
        scope
            .resolve::<dyn BibliographicalSourceRepository>()
            .await
            .create(&source)
            .await
            .unwrap();
        let origin_id = create_tagged_parent_folder(&scope, vec!["origin".into()]).await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        meta_repository
            .set_bibliographical_source(origin_id, Some(source.id))
            .await
            .unwrap();
        let parent_id = create_tagged_parent_folder(&scope, vec!["parent".into()]).await;
        let service = create_service(&scope).await;
        let dto = CreateCardDto {
            id: Uuid::new_v4(),
            meta: CreateMetaDto {
                origin: Origin::InheritedFrom { element: origin_id },
                ..dto_meta(Some(parent_id))
            },
            content: Default::default(),
        };
        let element_id = ElementId::Card(dto.id);

        // Act

        service.create_card(dto).await.unwrap();

        // Assert

        let created = meta_repository.get_by_id(element_id.id()).await.unwrap();
        assert_eq!(Some(parent_id), created.parent);
        assert_eq!(Some(origin_id), created.derived_from);
        assert_eq!(Some(source.id), created.bibliographical_source_id);
        let tags = meta_repository.get_tags(element_id).await.unwrap();
        let tag_names: Vec<String> = tags.into_iter().map(|tag| tag.name).collect();
        assert_eq!(vec!["parent".to_string()], tag_names);
    }

    #[tokio::test]
    async fn create_folder_any_folder_pushes_created_event_with_its_node() {
        // Arrange

        let pushed = Arc::new(std::sync::Mutex::new(Vec::new()));
        let recorded = pushed.clone();
        let mut event_manager = MockEventManager::new();
        event_manager.expect_push().returning(move |name, body| {
            recorded.lock().unwrap().push((name.to_string(), body));
            Box::pin(async {})
        });
        let mut injector = initialize_test_injector().await;
        injector.register_singleton::<dyn EventManager>(Arc::new(event_manager));
        let scope = injector.start_scope();
        let service = create_service(&scope).await;
        let id = Uuid::new_v4();
        let dto = CreateFolderDto {
            id,
            meta: crate::elements::dto::create_meta_dto::CreateMetaDto {
                name: Some("Science".to_string()),
                ..dto_meta(None)
            },
            tags: None,
        };

        // Act

        service.create_folder(dto).await.unwrap();

        // Assert

        let pushed = pushed.lock().unwrap();
        let (name, body) = &pushed[0];
        assert_eq!(ELEMENT_CREATED_EVENT, name);
        assert_eq!(id.to_string(), body["element"]["elementId"]["id"]);
        assert_eq!("Science", body["element"]["name"]);
    }

    #[tokio::test]
    async fn create_folder_no_parent_does_not_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = create_service(&scope).await;
        let dto = CreateFolderDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            tags: None,
        };

        // Act

        let result = service.create_folder(dto).await;

        // Assert

        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn create_card_with_parent_inherits_parent_priority() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile(&scope, 1.0).await;
        let parent_id = create_tagged_parent_folder(&scope, Vec::new()).await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let parent_priority = meta_repository
            .get_by_id(parent_id.id())
            .await
            .unwrap()
            .priority;
        // Another element sits at the front, ahead of the parent.
        let front = make_root_folder(FractionalIndex::new_before(&parent_priority));
        let front_priority = front.meta.priority.clone();
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(front)
            .await
            .unwrap();
        let service = create_service(&scope).await;
        let dto = CreateCardDto {
            id: Uuid::new_v4(),
            meta: dto_meta(Some(parent_id)),
            content: Default::default(),
        };
        let element_id = ElementId::Card(dto.id);

        // Act

        service.create_card(dto).await.unwrap();

        // Assert

        let created = meta_repository.get_by_id(element_id.id()).await.unwrap();
        assert!(front_priority < created.priority);
        assert!(created.priority < parent_priority);
    }

    #[tokio::test]
    async fn create_card_with_below_parent_policy_places_card_behind_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        create_test_profile_with_policy(
            &scope,
            PriorityInheritancePolicy {
                placement: Placement::BelowParent,
                ceiling_percentile: None,
            },
        )
        .await;
        let parent_id = create_tagged_parent_folder(&scope, Vec::new()).await;
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let parent_priority = meta_repository
            .get_by_id(parent_id.id())
            .await
            .unwrap()
            .priority;
        // Another element sits behind the parent, so the card has to land
        // between the two rather than at the very back.
        let back = make_root_folder(FractionalIndex::new_after(&parent_priority));
        let back_priority = back.meta.priority.clone();
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(back)
            .await
            .unwrap();
        let service = create_service(&scope).await;
        let dto = CreateCardDto {
            id: Uuid::new_v4(),
            meta: dto_meta(Some(parent_id)),
            content: Default::default(),
        };
        let element_id = ElementId::Card(dto.id);

        // Act

        service.create_card(dto).await.unwrap();

        // Assert

        let created = meta_repository.get_by_id(element_id.id()).await.unwrap();
        assert!(parent_priority < created.priority);
        assert!(created.priority < back_priority);
    }

    #[tokio::test]
    async fn create_folder_without_parent_lands_in_middle_of_queue() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repository = scope.resolve::<dyn FolderRepository>().await;
        let mut priorities = vec![FractionalIndex::default()];
        for _ in 0..2 {
            priorities.push(FractionalIndex::new_after(priorities.last().unwrap()));
        }
        for priority in &priorities {
            folder_repository
                .create(make_root_folder(priority.clone()))
                .await
                .unwrap();
        }
        let service = create_service(&scope).await;
        let dto = CreateFolderDto {
            id: Uuid::new_v4(),
            meta: dto_meta(None),
            tags: None,
        };

        // Act

        service.create_folder(dto).await.unwrap();

        // Assert

        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let created = meta_repository
            .get_at_priority_offset(None, 2)
            .await
            .unwrap()
            .unwrap();
        assert!(priorities[1] < created.priority);
        assert!(created.priority < priorities[2]);
    }

    fn make_root_folder(priority: FractionalIndex) -> Folder {
        Folder {
            meta: Meta {
                element_id: ElementId::Folder(Uuid::new_v4()),
                name: "root".into(),
                name_source: NameSource::Manual,
                suspended: false,
                parent: None,
                position: FractionalIndex::default(),
                priority,
                study_profile_id: None,
                bibliographical_source_id: None,
                derived_from: None,
                created_at: Utc::now(),
                modified_at: Utc::now(),
            },
        }
    }
}
