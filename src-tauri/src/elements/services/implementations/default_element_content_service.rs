use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::assets::services::asset_service::AssetService;
use crate::common::repository_error::RepositoryError;
use crate::elements::dto::set_card_type_dto::SetCardTypeDto;
use crate::elements::dto::update_card_dto::UpdateCardDto;
use crate::elements::dto::update_extract_dto::UpdateExtractDto;
use crate::elements::dto::update_learning_asset_dto::UpdateLearningAssetDto;
use crate::elements::entities::learning_asset_split::LearningAssetSplit;
use crate::elements::repositories::card_repository::CardRepository;
use crate::elements::repositories::extract_repository::ExtractRepository;
use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::services::element_content_service::ElementContentService;
use crate::elements::services::element_naming_service::ElementNamingService;
use crate::elements::services::update_card_error::UpdateCardError;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::learning_asset_split_id::LearningAssetSplitId;
use crate::elements::value_objects::lexical_document::LexicalDocument;

#[derive(ScopeInjectable)]
pub struct DefaultElementContentService {
    learning_asset_repository: Arc<dyn LearningAssetRepository>,
    extract_repository: Arc<dyn ExtractRepository>,
    card_repository: Arc<dyn CardRepository>,
    asset_service: Arc<dyn AssetService>,
    naming_service: Arc<dyn ElementNamingService>,
}

#[async_trait]
impl ElementContentService for DefaultElementContentService {
    async fn update_learning_asset(
        &self,
        dto: UpdateLearningAssetDto,
    ) -> Result<(), RepositoryError> {
        let content = self.asset_service.ingest_content(dto.content).await?;
        let split_id: LearningAssetSplitId = dto.split_id.into();
        // Only the first split's opening words name the learning asset.
        if split_id.seq == 0 {
            self.naming_service
                .rename_from_content(
                    ElementId::LearningAsset(split_id.learning_asset_id),
                    &[&content],
                )
                .await?;
        }
        self.learning_asset_repository
            .update_content(
                split_id.learning_asset_id,
                LearningAssetSplit::new(split_id.seq, content),
            )
            .await
    }

    async fn update_extract(&self, dto: UpdateExtractDto) -> Result<(), RepositoryError> {
        let content = self.asset_service.ingest_content(dto.content).await?;
        self.naming_service
            .rename_from_content(ElementId::Extract(dto.id), &[&content])
            .await?;
        self.extract_repository
            .update_content(dto.id, content)
            .await
    }

    async fn update_card(&self, dto: UpdateCardDto) -> Result<(), UpdateCardError> {
        let current = self.card_repository.get_by_id(dto.id).await?.content;
        self.save_card(dto.id, &current, dto.content).await?;
        Ok(())
    }

    async fn update_cloze_text(
        &self,
        id: Uuid,
        text: LexicalDocument,
    ) -> Result<(), UpdateCardError> {
        let current = self.card_repository.get_by_id(id).await?.content;
        let extra = match &current {
            CardContent::Cloze { extra, .. } => extra.clone(),
            _ => None,
        };
        self.save_card(id, &current, CardContent::Cloze { text, extra })
            .await?;
        Ok(())
    }

    async fn set_card_type(&self, dto: SetCardTypeDto) -> Result<CardContent, UpdateCardError> {
        let current = self.card_repository.get_by_id(dto.id).await?.content;
        let content = current.clone().into_type(dto.r#type);
        self.save_card(dto.id, &current, content).await
    }
}

impl DefaultElementContentService {
    async fn save_card(
        &self,
        id: Uuid,
        current: &CardContent,
        content: CardContent,
    ) -> Result<CardContent, UpdateCardError> {
        if !current.card_type().can_become(content.card_type()) {
            return Err(UpdateCardError::ImageOcclusion);
        }
        let content = self.asset_service.ingest_card(content.normalized()).await?;
        self.naming_service
            .rename_from_content(ElementId::Card(id), &content.documents())
            .await?;
        self.card_repository.update_content(id, &content).await?;
        Ok(content)
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, injector_scope::InjectorScope, register_scope};
    use uuid::Uuid;

    use crate::assets::services::asset_service::MockAssetService;
    use crate::assets::value_objects::asset_id::AssetId;
    use crate::common::event_manager::{EventManager, MockEventManager};
    use crate::elements::entities::card::Card;
    use crate::elements::repositories::meta_repository::MetaRepository;
    use crate::elements::services::implementations::default_element_naming_service::DefaultElementNamingService;
    use crate::elements::value_objects::card_type::CardType;
    use crate::elements::value_objects::meta::Meta;
    use crate::elements::value_objects::name_source::NameSource;
    use crate::image_occlusion::entities::image_occlusion::ImageOcclusion;
    use crate::image_occlusion::entities::image_occlusion_card_link::ImageOcclusionCardLink;
    use crate::image_occlusion::repositories::image_occlusion_repository::ImageOcclusionRepository;
    use crate::image_occlusion::value_objects::occlusion_mode::OcclusionMode;
    use crate::infrastructure::repositories::sqlite::{
        sqlite_card_repository::SqliteCardRepository,
        sqlite_extract_repository::SqliteExtractRepository,
        sqlite_image_occlusion_repository::SqliteImageOcclusionRepository,
        sqlite_learning_asset_repository::SqliteLearningAssetRepository,
        sqlite_meta_repository::SqliteMetaRepository,
    };
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        injector.register_singleton::<dyn EventManager>(Arc::new(MockEventManager::new()));
        let mut asset_service = MockAssetService::new();
        asset_service
            .expect_ingest_content()
            .returning(|content| Box::pin(async move { Ok(content) }));
        asset_service
            .expect_ingest_card()
            .returning(|content| Box::pin(async move { Ok(content) }));
        injector.register_singleton::<dyn AssetService>(Arc::new(asset_service));
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(
            injector,
            dyn ImageOcclusionRepository,
            SqliteImageOcclusionRepository
        );
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(
            injector,
            dyn ElementNamingService,
            DefaultElementNamingService
        );
        register_scope!(
            injector,
            dyn ElementContentService,
            DefaultElementContentService
        );
        injector
    }

    async fn link_to_mask(scope: &InjectorScope<'_>, card_id: Uuid) {
        let repository = scope.resolve::<dyn ImageOcclusionRepository>().await;
        let occlusion_id = Uuid::new_v4();
        repository
            .create(&ImageOcclusion {
                id: occlusion_id,
                name: "Heart".into(),
                image_asset_id: AssetId::from_bytes(b"image"),
                image_width: 100,
                image_height: 100,
                shapes: Vec::new(),
                mode: OcclusionMode::HideAllGuessOne,
                parent_id: None,
            })
            .await
            .unwrap();
        repository
            .link_card(&ImageOcclusionCardLink {
                card_id,
                occlusion_id,
                target_key: "a".into(),
            })
            .await
            .unwrap();
    }

    async fn create_card(scope: &InjectorScope<'_>, content: CardContent) -> Uuid {
        let id = Uuid::new_v4();
        scope
            .resolve::<dyn CardRepository>()
            .await
            .create(Card {
                meta: Meta {
                    element_id: ElementId::Card(id),
                    name: "Card".into(),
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
                content,
            })
            .await
            .unwrap();
        id
    }

    /// Changes a card of type `from` to `to`, returning the result and the type it's left with.
    async fn change_type(
        from: CardType,
        to: CardType,
    ) -> (Result<CardContent, UpdateCardError>, CardType) {
        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn CardRepository>().await;
        let id = create_card(&scope, CardContent::default().into_type(from)).await;
        if from == CardType::ImageOcclusion {
            link_to_mask(&scope, id).await;
        }

        let result = scope
            .resolve::<dyn ElementContentService>()
            .await
            .set_card_type(SetCardTypeDto { id, r#type: to })
            .await;
        (
            result,
            repository.get_by_id(id).await.unwrap().content.card_type(),
        )
    }

    #[tokio::test]
    async fn update_cloze_text_cloze_with_an_extra_keeps_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let cloze = |text: &str| CardContent::Cloze {
            text: text.into(),
            extra: Some("extra".into()),
        };
        let id = create_card(&scope, cloze("old")).await;

        // Act

        scope
            .resolve::<dyn ElementContentService>()
            .await
            .update_cloze_text(id, "new".into())
            .await
            .unwrap();

        // Assert

        let repository = scope.resolve::<dyn CardRepository>().await;
        let actual = repository.get_by_id(id).await.unwrap().content;
        assert_eq!(cloze("new"), actual);
    }

    #[tokio::test]
    async fn set_card_type_basic_card_changes_it() {
        // Arrange & Act

        let (result, actual) = change_type(CardType::Basic, CardType::Cloze).await;

        // Assert

        assert!(result.is_ok());
        assert_eq!(CardType::Cloze, actual);
    }

    #[tokio::test]
    async fn set_card_type_to_or_from_image_occlusion_returns_error_and_keeps_it() {
        // Arrange & Act

        let (from_result, from_actual) =
            change_type(CardType::ImageOcclusion, CardType::Basic).await;
        let (to_result, to_actual) = change_type(CardType::Basic, CardType::ImageOcclusion).await;

        // Assert

        assert!(matches!(from_result, Err(UpdateCardError::ImageOcclusion)));
        assert!(matches!(to_result, Err(UpdateCardError::ImageOcclusion)));
        assert_eq!(
            [CardType::ImageOcclusion, CardType::Basic],
            [from_actual, to_actual]
        );
    }
}
