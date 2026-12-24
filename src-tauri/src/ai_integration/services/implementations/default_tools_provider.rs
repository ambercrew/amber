use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::ai_integration::services::document_search_service::DocumentSearchService;
use crate::ai_integration::services::element_reader::ElementReader;
use crate::ai_integration::services::tools_provider::{ToolsProvider, ToolsProviderError};
use crate::ai_integration::tools::app_tools::AppTools;
use crate::ai_integration::tools::card_images::CardImages;
use crate::ai_integration::tools::card_tool::CardCreator;
use crate::ai_integration::tools::clear_leech::ClearLeech;
use crate::ai_integration::tools::create_card::CreateCard;
use crate::ai_integration::tools::create_cloze_card::CreateClozeCard;
use crate::ai_integration::tools::finish_extract::FinishExtract;
use crate::ai_integration::tools::read_element::ReadElement;
use crate::ai_integration::tools::search_documents::SearchDocuments;
use crate::ai_integration::tools::search_library::SearchLibrary;
use crate::ai_integration::tools::search_open_element::SearchOpenElement;
use crate::ai_integration::tools::update_card::{CardRewriter, UpdateCard};
use crate::ai_integration::tools::update_cloze_card::UpdateClozeCard;
use crate::common::event_manager::EventManager;
use crate::common::services::lexical_json_converter::LexicalJsonConverter;
use crate::elements::repositories::card_repository::CardRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::services::element_content_service::ElementContentService;
use crate::elements::services::element_creation_service::ElementCreationService;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::lexical_document::LexicalDocument;
use crate::image_occlusion::repositories::image_occlusion_repository::ImageOcclusionRepository;
use crate::search::services::content_search_service::ContentSearchService;
use crate::study::services::learning_asset_scheduling_service::LearningAssetSchedulingService;
use crate::study::services::leech_service::LeechService;

/// What the tools need from the conversation they were given in.
#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ToolsContext {
    chat_id: Uuid,
    element_id: Option<ElementId>,
    /// The open cloze's extra, as approving one rewrite can turn the card into another type before the next.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    extra: Option<LexicalDocument>,
    /// The open card's images, as numbered for the model, as a rewrite approved before the next can move them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    images: Vec<Value>,
}

#[derive(ScopeInjectable)]
pub struct DefaultToolsProvider {
    document_search_service: Arc<dyn DocumentSearchService>,
    meta_repository: Arc<dyn MetaRepository>,
    element_creation_service: Arc<dyn ElementCreationService>,
    lexical_json_converter: Arc<dyn LexicalJsonConverter>,
    learning_asset_scheduling_service: Arc<dyn LearningAssetSchedulingService>,
    content_search_service: Arc<dyn ContentSearchService>,
    element_content_service: Arc<dyn ElementContentService>,
    leech_service: Arc<dyn LeechService>,
    event_manager: Arc<dyn EventManager>,
    image_occlusion_repository: Arc<dyn ImageOcclusionRepository>,
    card_repository: Arc<dyn CardRepository>,
    element_reader: Arc<dyn ElementReader>,
}

#[async_trait]
impl ToolsProvider for DefaultToolsProvider {
    async fn capture_context(
        &self,
        chat_id: Uuid,
        element_id: Option<ElementId>,
    ) -> Result<Value, ToolsProviderError> {
        let element = existing_element(self.meta_repository.as_ref(), element_id).await?;
        Ok(serde_json::to_value(ToolsContext {
            chat_id,
            element_id,
            extra: extra_to_keep(self.card_repository.as_ref(), element, None).await?,
            images: open_card_content(self.card_repository.as_ref(), element)
                .await?
                .documents()
                .into_iter()
                .flat_map(LexicalDocument::images)
                .collect(),
        })?)
    }

    async fn open_element(&self, context: &Value) -> Result<Option<ElementId>, ToolsProviderError> {
        let context: ToolsContext = serde_json::from_value(context.clone())?;
        existing_element(self.meta_repository.as_ref(), context.element_id).await
    }

    async fn get_tools(&self, context: &Value) -> Result<AppTools, ToolsProviderError> {
        let context: ToolsContext = serde_json::from_value(context.clone())?;

        let element = existing_element(self.meta_repository.as_ref(), context.element_id).await?;
        let new_card_parent = new_card_parent(self.meta_repository.as_ref(), element).await?;
        let rewritable_card =
            rewritable_card(self.image_occlusion_repository.as_ref(), element).await?;
        let extra = extra_to_keep(
            self.card_repository.as_ref(),
            rewritable_card,
            context.extra,
        )
        .await?;
        let images = CardImages::new(
            &open_card_content(self.card_repository.as_ref(), rewritable_card).await?,
            context.images,
        );
        let creator = CardCreator::new(
            self.element_creation_service.clone(),
            self.lexical_json_converter.clone(),
            new_card_parent,
        );
        let rewriter = || {
            CardRewriter::new(
                self.element_content_service.clone(),
                self.event_manager.clone(),
                self.lexical_json_converter.clone(),
                rewritable_card,
                extra.clone(),
                images.clone(),
            )
        };

        Ok(AppTools::default()
            .tool(CreateCard::new(creator.clone()))
            .tool(CreateClozeCard::new(creator))
            .tool(UpdateCard::new(rewriter()))
            .tool(UpdateClozeCard::new(rewriter()))
            .tool(
                ClearLeech::new(
                    self.leech_service.clone(),
                    self.event_manager.clone(),
                    element,
                )
                .await?,
            )
            .tool(FinishExtract::new(
                self.learning_asset_scheduling_service.clone(),
                element,
            ))
            .tool(SearchDocuments::new(
                self.document_search_service.clone(),
                context.chat_id,
            ))
            .tool(ReadElement::new(self.element_reader.clone(), element))
            .tool(SearchLibrary::new(
                self.content_search_service.clone(),
                self.element_reader.clone(),
            ))
            .tool(
                SearchOpenElement::new(
                    self.content_search_service.clone(),
                    self.element_reader.clone(),
                    element,
                )
                .await?,
            ))
    }
}

/// Where new cards go: in the open element, or beside it when it's a card, as when splitting a card up.
async fn new_card_parent(
    meta_repository: &dyn MetaRepository,
    element: Option<ElementId>,
) -> Result<Option<ElementId>, ToolsProviderError> {
    match element {
        Some(ElementId::Card(id)) => Ok(meta_repository.get_by_id(id).await?.parent),
        other => Ok(other),
    }
}

/// The open card, unless an occlusion builds it from its image and masks, which a text rewrite would replace.
async fn rewritable_card(
    image_occlusion_repository: &dyn ImageOcclusionRepository,
    element: Option<ElementId>,
) -> Result<Option<ElementId>, ToolsProviderError> {
    match element {
        Some(ElementId::Card(id)) if !image_occlusion_repository.is_card_linked(id).await? => {
            Ok(element)
        }
        _ => Ok(None),
    }
}

/// What the open card holds; nothing when `element` isn't one.
async fn open_card_content(
    card_repository: &dyn CardRepository,
    element: Option<ElementId>,
) -> Result<CardContent, ToolsProviderError> {
    Ok(match element {
        Some(ElementId::Card(id)) => card_repository.get_by_id(id).await?.content,
        _ => CardContent::default(),
    })
}

/// The extra a rewrite of `element` keeps: a cloze's own, or for a basic card `captured`, which it had when
/// the call was made.
async fn extra_to_keep(
    card_repository: &dyn CardRepository,
    element: Option<ElementId>,
    captured: Option<LexicalDocument>,
) -> Result<Option<LexicalDocument>, ToolsProviderError> {
    let Some(ElementId::Card(id)) = element else {
        return Ok(None);
    };
    Ok(match card_repository.get_by_id(id).await?.content {
        CardContent::Cloze { extra, .. } => extra,
        CardContent::Basic { .. } => captured,
        CardContent::ImageOcclusion { .. } => None,
    })
}

/// An element deleted since the context was captured leaves the tools without one.
async fn existing_element(
    meta_repository: &dyn MetaRepository,
    element_id: Option<ElementId>,
) -> Result<Option<ElementId>, ToolsProviderError> {
    match element_id {
        Some(element_id) if meta_repository.exists(element_id).await? => Ok(Some(element_id)),
        _ => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::name_source::NameSource;
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::{
        elements::entities::{card::Card, folder::Folder},
        elements::repositories::folder_repository::FolderRepository,
        elements::value_objects::meta::Meta,
        infrastructure::repositories::sqlite::{
            sqlite_card_repository::SqliteCardRepository,
            sqlite_folder_repository::SqliteFolderRepository,
            sqlite_meta_repository::SqliteMetaRepository,
        },
        test_utils::create_test_injector,
    };

    use super::*;
    use crate::image_occlusion::repositories::image_occlusion_repository::MockImageOcclusionRepository;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;

        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);

        injector
    }

    fn make_meta(element_id: ElementId) -> Meta {
        Meta {
            element_id,
            name: "My Learning Asset".into(),
            name_source: NameSource::Manual,
            suspended: false,
            parent: None,
            position: FractionalIndex::default(),
            priority: FractionalIndex::default(),
            derived_from: None,
            study_profile_id: None,
            bibliographical_source_id: None,
            created_at: Utc::now(),
            modified_at: Utc::now(),
        }
    }

    #[tokio::test]
    async fn existing_element_existing_element_returned_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;

        let element_id = ElementId::Folder(Uuid::new_v4());
        scope
            .resolve::<dyn FolderRepository>()
            .await
            .create(Folder {
                meta: make_meta(element_id),
            })
            .await
            .unwrap();

        // Act

        let actual = existing_element(meta_repository.as_ref(), Some(element_id))
            .await
            .unwrap();

        // Assert

        assert_eq!(Some(element_id), actual);
    }

    #[tokio::test]
    async fn existing_element_deleted_element_returned_none() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;

        let element_id = ElementId::LearningAsset(Uuid::new_v4());

        // Act

        let actual = existing_element(meta_repository.as_ref(), Some(element_id))
            .await
            .unwrap();

        // Assert

        assert_eq!(None, actual);
    }

    #[tokio::test]
    async fn new_card_parent_open_card_returns_its_parent() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let extract = ElementId::Extract(Uuid::new_v4());
        let card = ElementId::Card(Uuid::new_v4());
        meta_repository
            .create_meta(&make_meta(extract))
            .await
            .unwrap();
        meta_repository
            .create_meta(&Meta {
                parent: Some(extract),
                ..make_meta(card)
            })
            .await
            .unwrap();

        // Act

        let actual = new_card_parent(meta_repository.as_ref(), Some(card))
            .await
            .unwrap();

        // Assert

        assert_eq!(Some(extract), actual);
    }

    #[tokio::test]
    async fn rewritable_card_occlusion_card_returns_none() {
        // Arrange

        let mut repository = MockImageOcclusionRepository::new();
        repository
            .expect_is_card_linked()
            .returning(|_| Box::pin(async { Ok(true) }));
        let card = ElementId::Card(Uuid::new_v4());

        // Act

        let actual = rewritable_card(&repository, Some(card)).await.unwrap();

        // Assert

        assert_eq!(None, actual);
    }

    #[tokio::test]
    async fn rewritable_card_text_card_returns_the_card() {
        // Arrange

        let mut repository = MockImageOcclusionRepository::new();
        repository
            .expect_is_card_linked()
            .returning(|_| Box::pin(async { Ok(false) }));
        let card = ElementId::Card(Uuid::new_v4());

        // Act

        let actual = rewritable_card(&repository, Some(card)).await.unwrap();

        // Assert

        assert_eq!(Some(card), actual);
    }

    #[tokio::test]
    async fn new_card_parent_open_extract_returns_the_extract() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repository = scope.resolve::<dyn MetaRepository>().await;
        let extract = ElementId::Extract(Uuid::new_v4());

        // Act

        let actual = new_card_parent(meta_repository.as_ref(), Some(extract))
            .await
            .unwrap();

        // Assert

        assert_eq!(Some(extract), actual);
    }

    #[tokio::test]
    async fn extra_to_keep_card_rewritten_since_returned_the_captured_one() {
        // Arrange

        let mut injector = initialize_test_injector().await;
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        let scope = injector.start_scope();
        let repository = scope.resolve::<dyn CardRepository>().await;
        let id = Uuid::new_v4();
        let element = Some(ElementId::Card(id));
        let cloze = |extra: Option<&str>| CardContent::Cloze {
            text: "{{T}}".into(),
            extra: extra.map(Into::into),
        };
        let card = Card {
            meta: make_meta(ElementId::Card(id)),
            content: cloze(Some("Note")),
        };
        repository.create(card).await.unwrap();

        // Act

        let captured = extra_to_keep(repository.as_ref(), element, None)
            .await
            .unwrap();
        let mut kept = Vec::new();
        for content in [CardContent::basic("Q", "A"), cloze(None)] {
            repository.update_content(id, &content).await.unwrap();
            kept.push(
                extra_to_keep(repository.as_ref(), element, captured.clone())
                    .await
                    .unwrap(),
            );
        }

        // Assert

        // A cloze whose extra the user removed since stays without one.
        assert_eq!(Some("Note".into()), captured);
        assert_eq!(vec![captured, None], kept);
    }
}
