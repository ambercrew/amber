use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::services::pdf_highlights_service::{PdfHighlightsError, PdfHighlightsService};
use crate::elements::value_objects::element_id::ElementId;

#[derive(ScopeInjectable)]
pub struct DefaultPdfHighlightsService {
    learning_asset_repository: Arc<dyn LearningAssetRepository>,
}

#[async_trait]
impl PdfHighlightsService for DefaultPdfHighlightsService {
    async fn add_capture_regions(
        &self,
        extract_parent: Option<ElementId>,
        regions: Vec<Value>,
    ) -> Result<(), PdfHighlightsError> {
        if regions.is_empty() {
            return Ok(());
        }
        let Some(ElementId::LearningAsset(id)) = extract_parent else {
            return Err(PdfHighlightsError::ParentNotLearningAsset);
        };
        let stored = self
            .learning_asset_repository
            .get_pdf_highlights(id)
            .await?;
        let mut highlights = stored_highlights(&stored)?;
        highlights.extend(
            regions
                .into_iter()
                .map(|region| json!({ "annotation": region })),
        );
        self.learning_asset_repository
            .update_pdf_highlights(id, serde_json::to_string(&highlights)?)
            .await?;
        Ok(())
    }

    async fn save(
        &self,
        learning_asset_id: Uuid,
        highlights_json: String,
        previous_highlights_json: Option<String>,
    ) -> Result<(), PdfHighlightsError> {
        let highlights_json = match previous_highlights_json {
            Some(previous) => {
                let stored = self
                    .learning_asset_repository
                    .get_pdf_highlights(learning_asset_id)
                    .await?;
                merge_pdf_highlights(&stored, &previous, &highlights_json)?
            }
            None => highlights_json,
        };
        self.learning_asset_repository
            .update_pdf_highlights(learning_asset_id, highlights_json)
            .await?;
        Ok(())
    }
}

/// The stored list; any other JSON counts as empty, as the PDF view shows it, so saving can replace it.
fn stored_highlights(json: &str) -> Result<Vec<Value>, serde_json::Error> {
    Ok(match serde_json::from_str(json)? {
        Value::Array(items) => items,
        _ => Vec::new(),
    })
}

fn annotation_id(item: &Value) -> Option<&str> {
    item.get("annotation")?.get("id")?.as_str()
}

fn by_id(items: &[Value]) -> HashMap<&str, &Value> {
    items
        .iter()
        .filter_map(|item| annotation_id(item).map(|id| (id, item)))
        .collect()
}

/// Applies to `stored` only what the view changed between `previous` (the list it last saved or
/// loaded) and `updated`, so highlights saved meanwhile by other requests survive its stale list.
fn merge_pdf_highlights(
    stored: &str,
    previous: &str,
    updated: &str,
) -> Result<String, serde_json::Error> {
    let mut stored = stored_highlights(stored)?;
    let previous: Vec<Value> = serde_json::from_str(previous)?;
    let updated: Vec<Value> = serde_json::from_str(updated)?;
    let previous_by_id = by_id(&previous);
    let updated_by_id = by_id(&updated);

    // Added or edited by the view: in `updated` but not identical in `previous`.
    let written: Vec<&Value> = updated
        .iter()
        .filter(|item| {
            annotation_id(item).is_some_and(|id| previous_by_id.get(id).copied() != Some(*item))
        })
        .collect();
    let written_ids: HashSet<&str> = written
        .iter()
        .filter_map(|item| annotation_id(item))
        .collect();
    // Deleted by the view: in `previous` but gone from `updated`.
    let deleted_ids: HashSet<&str> = previous_by_id
        .keys()
        .filter(|id| !updated_by_id.contains_key(*id))
        .copied()
        .collect();

    stored.retain(|item| {
        annotation_id(item).is_none_or(|id| !written_ids.contains(id) && !deleted_ids.contains(id))
    });
    stored.extend(written.into_iter().cloned());
    serde_json::to_string(&stored)
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};

    use crate::elements::entities::learning_asset::LearningAsset;
    use crate::elements::repositories::meta_repository::MetaRepository;
    use crate::elements::value_objects::learning_asset_content::LearningAssetContent;
    use crate::elements::value_objects::learning_asset_type::LearningAssetType;
    use crate::elements::value_objects::meta::Meta;
    use crate::elements::value_objects::name_source::NameSource;
    use crate::elements::value_objects::reading_position::ReadingPosition;
    use crate::infrastructure::repositories::sqlite::sqlite_learning_asset_repository::SqliteLearningAssetRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_meta_repository::SqliteMetaRepository;
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(
            injector,
            dyn PdfHighlightsService,
            DefaultPdfHighlightsService
        );
        injector
    }

    async fn create_pdf(repo: &Arc<dyn LearningAssetRepository>, highlights: Value) -> Uuid {
        let id = Uuid::new_v4();
        let meta = Meta {
            element_id: ElementId::LearningAsset(id),
            name: "Paper".into(),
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
        };
        let learning_asset = LearningAsset {
            meta,
            r#type: LearningAssetType::Pdf,
            read_point: ReadingPosition::default(),
            interval_multiplier: 1.0,
        };
        let content = LearningAssetContent::Pdf {
            bytes: vec![1, 2, 3],
            page_count: 1,
        };
        repo.create(learning_asset, content).await.unwrap();
        repo.update_pdf_highlights(id, highlights.to_string())
            .await
            .unwrap();
        id
    }

    async fn stored(repo: &Arc<dyn LearningAssetRepository>, id: Uuid) -> Value {
        serde_json::from_str(&repo.get_pdf_highlights(id).await.unwrap()).unwrap()
    }

    fn highlight(id: &str) -> Value {
        json!({ "annotation": { "id": id } })
    }

    #[tokio::test]
    async fn add_capture_regions_learning_asset_parent_appends_wrapped_regions() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn LearningAssetRepository>().await;
        let id = create_pdf(&repo, json!([highlight("old")])).await;
        let service = scope.resolve::<dyn PdfHighlightsService>().await;

        // Act

        service
            .add_capture_regions(
                Some(ElementId::LearningAsset(id)),
                vec![json!({ "id": "a" }), json!({ "id": "b" })],
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(
            json!([highlight("old"), highlight("a"), highlight("b")]),
            stored(&repo, id).await
        );
    }

    #[tokio::test]
    async fn add_capture_regions_extract_parent_returns_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PdfHighlightsService>().await;

        // Act

        let result = service
            .add_capture_regions(
                Some(ElementId::Extract(Uuid::new_v4())),
                vec![json!({ "id": "a" })],
            )
            .await;

        // Assert

        assert!(matches!(
            result,
            Err(PdfHighlightsError::ParentNotLearningAsset)
        ));
    }

    #[tokio::test]
    async fn add_capture_regions_no_regions_writes_nothing() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn PdfHighlightsService>().await;

        // Act

        let result = service.add_capture_regions(None, Vec::new()).await;

        // Assert

        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn save_without_previous_overwrites_stored_highlights() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn LearningAssetRepository>().await;
        let id = create_pdf(&repo, json!([highlight("old")])).await;
        let service = scope.resolve::<dyn PdfHighlightsService>().await;

        // Act

        service
            .save(id, json!([highlight("new")]).to_string(), None)
            .await
            .unwrap();

        // Assert

        assert_eq!(json!([highlight("new")]), stored(&repo, id).await);
    }

    #[tokio::test]
    async fn save_stale_list_keeps_capture_saved_meanwhile() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn LearningAssetRepository>().await;
        let id = create_pdf(&repo, json!([highlight("old")])).await;
        let service = scope.resolve::<dyn PdfHighlightsService>().await;
        service
            .add_capture_regions(
                Some(ElementId::LearningAsset(id)),
                vec![json!({ "id": "capture" })],
            )
            .await
            .unwrap();

        // Act

        service
            .save(
                id,
                json!([highlight("old"), highlight("selection")]).to_string(),
                Some(json!([highlight("old")]).to_string()),
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(
            json!([
                highlight("old"),
                highlight("capture"),
                highlight("selection")
            ]),
            stored(&repo, id).await
        );
    }

    #[test]
    fn merge_pdf_highlights_stale_save_preserves_new_capture() {
        // Arrange

        let stored = json!([highlight("old"), highlight("capture")]).to_string();
        let previous = json!([highlight("old")]).to_string();
        let updated = json!([highlight("old"), highlight("selection")]).to_string();

        // Act

        let result = merge_pdf_highlights(&stored, &previous, &updated).unwrap();

        // Assert

        assert_eq!(
            json!([
                highlight("old"),
                highlight("capture"),
                highlight("selection")
            ]),
            serde_json::from_str::<Value>(&result).unwrap()
        );
    }

    #[test]
    fn merge_pdf_highlights_removal_preserves_other_writers_and_unknown_items() {
        // Arrange

        let stored =
            json!([highlight("removed"), highlight("capture"), {"legacy": true}]).to_string();
        let previous = json!([highlight("removed")]).to_string();

        // Act

        let result = merge_pdf_highlights(&stored, &previous, "[]").unwrap();

        // Assert

        assert_eq!(
            json!([highlight("capture"), {"legacy": true}]),
            serde_json::from_str::<Value>(&result).unwrap()
        );
    }

    #[test]
    fn merge_pdf_highlights_already_saved_capture_is_not_duplicated() {
        // Arrange

        let stored = json!([highlight("capture")]).to_string();

        // Act

        let result = merge_pdf_highlights(&stored, "[]", &stored).unwrap();

        // Assert

        assert_eq!(stored, result);
    }

    #[test]
    fn merge_pdf_highlights_remote_removal_is_not_resurrected_by_unchanged_item() {
        // Arrange

        let previous = json!([highlight("removed")]).to_string();

        // Act

        let result = merge_pdf_highlights("[]", &previous, &previous).unwrap();

        // Assert

        assert_eq!("[]", result);
    }

    #[test]
    fn merge_pdf_highlights_edited_highlight_replaces_stored_copy() {
        // Arrange

        let old = json!({ "annotation": { "id": "a", "color": "yellow" } });
        let edited = json!({ "annotation": { "id": "a", "color": "green" } });
        let stored = json!([old, highlight("capture")]).to_string();
        let previous = json!([old]).to_string();
        let updated = json!([edited]).to_string();

        // Act

        let result = merge_pdf_highlights(&stored, &previous, &updated).unwrap();

        // Assert

        assert_eq!(
            json!([highlight("capture"), edited]),
            serde_json::from_str::<Value>(&result).unwrap()
        );
    }

    #[test]
    fn merge_pdf_highlights_stored_value_not_a_list_is_treated_as_empty() {
        // Arrange

        let updated = json!([highlight("new")]).to_string();

        // Act

        let result = merge_pdf_highlights("{}", "[]", &updated).unwrap();

        // Assert

        assert_eq!(updated, result);
    }

    #[tokio::test]
    async fn add_capture_regions_stored_value_not_a_list_saves_the_regions() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn LearningAssetRepository>().await;
        let id = create_pdf(&repo, json!({})).await;
        let service = scope.resolve::<dyn PdfHighlightsService>().await;

        // Act

        service
            .add_capture_regions(
                Some(ElementId::LearningAsset(id)),
                vec![json!({ "id": "capture" })],
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(json!([highlight("capture")]), stored(&repo, id).await);
    }
}
