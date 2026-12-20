use std::ops::RangeInclusive;

use async_trait::async_trait;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::entities::learning_asset::LearningAsset;
use crate::elements::entities::learning_asset_split::LearningAssetSplit;
use crate::elements::value_objects::learning_asset_content::LearningAssetContent;
use crate::elements::value_objects::learning_asset_heading::LearningAssetHeading;
use crate::elements::value_objects::learning_asset_split_content::LearningAssetSplitContent;
use crate::elements::value_objects::learning_asset_split_id::LearningAssetSplitId;
use crate::elements::value_objects::learning_asset_split_meta::LearningAssetSplitMeta;
use crate::elements::value_objects::learning_asset_split_text::LearningAssetSplitText;
use crate::elements::value_objects::lexical_document::LexicalDocument;
use crate::elements::value_objects::reading_position::ReadingPosition;

#[async_trait]
pub trait LearningAssetRepository: Send + Sync {
    #[cfg(test)]
    async fn get_all(&self) -> Result<Vec<LearningAsset>, RepositoryError>;
    async fn get_by_id(&self, id: Uuid) -> Result<LearningAsset, RepositoryError>;
    async fn create(
        &self,
        learning_asset: LearningAsset,
        content: LearningAssetContent,
    ) -> Result<(), RepositoryError>;
    /// Lightweight per-split metadata (`seq` + content length), ordered by `seq`.
    /// Does not load split content — used to lay out the learning asset view.
    async fn get_split_manifest(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<LearningAssetSplitMeta>, RepositoryError>;
    /// Content of a single split, loaded on demand as it is about to be mounted.
    async fn get_split_content(
        &self,
        split_id: LearningAssetSplitId,
    ) -> Result<LexicalDocument, RepositoryError>;
    /// Plain-text content of every split, ordered by `seq`. Used by find-in-page to
    /// search splits that aren't currently mounted (and so have no live editor).
    async fn get_split_texts(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<LearningAssetSplitText>, RepositoryError>;
    /// Top-level headings of every split, in document order. Used for the table of
    /// contents, which lists headings in splits that aren't mounted.
    async fn get_headings(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<LearningAssetHeading>, RepositoryError>;
    /// Each split's `(seq, block_count)`, ordered by `seq`, without reading its content.
    async fn get_block_counts(
        &self,
        learning_asset_id: Uuid,
    ) -> Result<Vec<(u32, u32)>, RepositoryError>;
    /// Content of the splits in `seqs`, ordered by `seq`.
    async fn get_split_contents(
        &self,
        learning_asset_id: Uuid,
        seqs: RangeInclusive<u32>,
    ) -> Result<Vec<LearningAssetSplitContent>, RepositoryError>;
    /// Where the highlights of `element_id`, an extract or card made from this learning asset, are: the
    /// first block in each split holding one, ordered by `seq`.
    async fn find_highlights(
        &self,
        learning_asset_id: Uuid,
        element_id: Uuid,
    ) -> Result<Vec<ReadingPosition>, RepositoryError>;
    /// Where the block an imported in-document link points to is: the first block holding a node whose
    /// `anchors` node state lists `anchor`, in the lowest `seq` holding one.
    async fn find_anchor(
        &self,
        learning_asset_id: Uuid,
        anchor: &str,
    ) -> Result<Option<ReadingPosition>, RepositoryError>;
    async fn update_content(
        &self,
        learning_asset_id: Uuid,
        split: LearningAssetSplit,
    ) -> Result<(), RepositoryError>;
    async fn update_read_point(
        &self,
        learning_asset_id: Uuid,
        read_point: ReadingPosition,
    ) -> Result<(), RepositoryError>;
    async fn update_interval_multiplier(
        &self,
        learning_asset_id: Uuid,
        interval_multiplier: f32,
    ) -> Result<(), RepositoryError>;
    async fn get_pdf_bytes(&self, learning_asset_id: Uuid) -> Result<Vec<u8>, RepositoryError>;
    async fn get_pdf_highlights(&self, learning_asset_id: Uuid) -> Result<String, RepositoryError>;
    async fn update_pdf_highlights(
        &self,
        learning_asset_id: Uuid,
        highlights: String,
    ) -> Result<(), RepositoryError>;
}
