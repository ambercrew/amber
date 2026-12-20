use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;

use crate::assets::entities::asset::Asset;
use crate::assets::repositories::asset_repository::AssetRepository;
use crate::assets::services::asset_service::{ASSET_GC_GRACE_DAYS, AssetService};
use crate::assets::utils::asset_src::{
    collect_embedded_image_srcs, decode_image_data_uri, may_contain_embedded_images, replace_srcs,
};
use crate::assets::value_objects::asset_id::AssetId;
use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::lexical_document::LexicalDocument;

#[derive(ScopeInjectable)]
pub struct DefaultAssetService {
    asset_repository: Arc<dyn AssetRepository>,
}

#[async_trait]
impl AssetService for DefaultAssetService {
    async fn store(&self, asset: &Asset) -> Result<(), RepositoryError> {
        self.asset_repository.insert_if_missing(asset).await
    }

    async fn create_from_data_uri(
        &self,
        data_uri: &str,
    ) -> Result<Option<AssetId>, RepositoryError> {
        let Some((mime_type, data)) = decode_image_data_uri(data_uri) else {
            return Ok(None);
        };
        let asset = Asset {
            id: AssetId::from_bytes(&data),
            mime_type,
            data,
        };
        self.store(&asset).await?;
        Ok(Some(asset.id))
    }

    async fn ingest_card(&self, mut content: CardContent) -> Result<CardContent, RepositoryError> {
        for document in content.documents_mut() {
            *document = self.ingest_content(std::mem::take(document)).await?;
        }
        Ok(content)
    }

    async fn ingest_content(
        &self,
        content: LexicalDocument,
    ) -> Result<LexicalDocument, RepositoryError> {
        if !may_contain_embedded_images(&content) {
            return Ok(content);
        }
        let Some(mut document) = content.parse() else {
            return Ok(content);
        };

        let mut replacements = HashMap::new();
        for src in collect_embedded_image_srcs(&document) {
            if let Some(id) = self.create_from_data_uri(&src).await? {
                replacements.insert(src, id.src());
            }
        }
        if replacements.is_empty() {
            return Ok(content);
        }

        replace_srcs(&mut document, &replacements);
        Ok(document.to_string().into())
    }

    async fn sweep_unreferenced(&self) -> Result<u64, RepositoryError> {
        self.asset_repository
            .sweep_unreferenced(ASSET_GC_GRACE_DAYS)
            .await
    }
}

#[cfg(test)]
mod tests {
    use injector::injector::Injector;

    use crate::test_utils::create_test_injector;

    use super::*;

    const PNG_DATA_URI: &str = "data:image/png;base64,iVBORw0KGgo=";

    async fn initialize_test_injector() -> Injector {
        create_test_injector().await
    }

    #[tokio::test]
    async fn ingest_content_embedded_images_rewrites_srcs_to_one_asset() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AssetService>().await;
        let content = format!(
            r#"{{"root":{{"children":[{{"type":"image","src":"{PNG_DATA_URI}"}},{{"type":"image","src":"{PNG_DATA_URI}"}}]}}}}"#
        );

        // Act

        let ingested = service.ingest_content(content.into()).await.unwrap();

        // Assert

        let id = AssetId::from_bytes(&decode_image_data_uri(PNG_DATA_URI).unwrap().1);
        let expected_src = id.src();
        assert!(!ingested.contains("data:image/"));
        assert_eq!(ingested.matches(&expected_src).count(), 2);
        assert!(
            scope
                .resolve::<dyn AssetRepository>()
                .await
                .get(&id)
                .await
                .unwrap()
                .is_some()
        );
    }

    #[tokio::test]
    async fn ingest_content_already_ingested_returns_content_unchanged() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AssetService>().await;
        let content = format!(r#"{{"src":"{PNG_DATA_URI}"}}"#);
        let ingested = service.ingest_content(content.into()).await.unwrap();

        // Act

        let reingested = service.ingest_content(ingested.clone()).await.unwrap();

        // Assert

        assert_eq!(reingested, ingested);
    }

    #[tokio::test]
    async fn ingest_content_invalid_json_returns_content_unchanged() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let service = scope.resolve::<dyn AssetService>().await;
        let content = format!("not json {PNG_DATA_URI}");

        // Act

        let ingested = service
            .ingest_content(content.clone().into())
            .await
            .unwrap();

        // Assert

        assert_eq!(ingested, content.into());
    }
}
