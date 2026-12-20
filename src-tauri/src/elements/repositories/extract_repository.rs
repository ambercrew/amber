use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::entities::extract::Extract;
use crate::elements::value_objects::lexical_document::LexicalDocument;

#[async_trait]
pub trait ExtractRepository: Send + Sync {
    #[cfg(test)]
    async fn get_all(&self) -> Result<Vec<Extract>, RepositoryError>;
    async fn get_by_id(&self, id: Uuid) -> Result<Extract, RepositoryError>;
    async fn create(&self, extract: Extract) -> Result<(), RepositoryError>;
    async fn update_content(
        &self,
        id: Uuid,
        content: LexicalDocument,
    ) -> Result<(), RepositoryError>;
    async fn update_interval_multiplier(
        &self,
        id: Uuid,
        interval_multiplier: f32,
    ) -> Result<(), RepositoryError>;
}
