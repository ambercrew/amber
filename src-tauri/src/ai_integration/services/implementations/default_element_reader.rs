use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::ai_integration::dto::stream_ai_request_dto::ViewedBlocks;
use crate::ai_integration::services::element_reader::{
    BlockHeading, BlockOffset, ElementReader, ElementReaderError, ElementText, MAX_HEADINGS,
    ReadingPlace,
};
use crate::ai_integration::utils::card_text::card_blocks;
use crate::ai_integration::utils::match_location::locate_match;
use crate::ai_integration::utils::text_page::TextPage;
use crate::common::repository_error::RepositoryError;
use crate::elements::repositories::card_repository::CardRepository;
use crate::elements::repositories::extract_repository::ExtractRepository;
use crate::elements::repositories::learning_asset_repository::LearningAssetRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::lexical_document::LexicalDocument;
use crate::elements::value_objects::reading_position::ReadingPosition;
use crate::search::entities::content_search_results::ContentMatch;
use crate::search::value_objects::content_part::ContentPart;

#[derive(ScopeInjectable)]
pub struct DefaultElementReader {
    meta_repository: Arc<dyn MetaRepository>,
    learning_asset_repository: Arc<dyn LearningAssetRepository>,
    extract_repository: Arc<dyn ExtractRepository>,
    card_repository: Arc<dyn CardRepository>,
}

/// Each split's `seq` and number of blocks, in order.
struct Splits(Vec<(u32, u32)>);

impl Splits {
    fn block_count(&self) -> u32 {
        self.0.iter().map(|(_, count)| count).sum()
    }

    /// Each split's `seq` with its first and past-the-last block, counted through the whole learning asset.
    fn ranges(&self) -> impl Iterator<Item = (u32, u32, u32)> {
        self.0.iter().scan(0, |first, (seq, count)| {
            let start = *first;
            *first += count;
            Some((*seq, start, *first))
        })
    }

    fn block_at(&self, position: ReadingPosition) -> Option<u32> {
        self.ranges()
            .find(|(seq, ..)| *seq == position.split)
            .map(|(_, start, _)| start + position.block)
    }
}

/// The highest-level `MAX_HEADINGS` headings, the first ones of the level that doesn't fit whole, and how many
/// are left out.
fn outline(headings: Vec<BlockHeading>) -> (Vec<BlockHeading>, u32) {
    let left_out = headings.len().saturating_sub(MAX_HEADINGS) as u32;
    let mut kept = headings;
    // Stable, so each level stays in reading order.
    kept.sort_by_key(|heading| heading.level);
    kept.truncate(MAX_HEADINGS);
    kept.sort_by_key(|heading| heading.block);
    (kept, left_out)
}

/// The page starting at `from`, and the number of blocks.
fn read_blocks(
    blocks: &[String],
    from: BlockOffset,
) -> Result<(TextPage, u32), ElementReaderError> {
    let block_count = blocks.len() as u32;
    check_start(from, block_count)?;
    let mut page = TextPage::starting_at(from);
    for block in &blocks[from.block as usize..] {
        if !page.push(block) {
            break;
        }
    }
    Ok((page, block_count))
}

fn check_start(from: BlockOffset, block_count: u32) -> Result<(), ElementReaderError> {
    if block_count == 0 {
        return Err(ElementReaderError::NoText);
    }
    if from.block >= block_count {
        return Err(ElementReaderError::PastEnd(block_count));
    }
    Ok(())
}

#[async_trait]
impl ElementReader for DefaultElementReader {
    async fn get_reading_place(
        &self,
        element_id: ElementId,
        viewed_blocks: Option<ViewedBlocks>,
    ) -> Result<Option<ReadingPlace>, RepositoryError> {
        let place = match element_id {
            ElementId::Folder(_) => return Ok(None),
            ElementId::LearningAsset(id) => {
                let splits = self.get_splits(id).await?;
                if splits.block_count() == 0 {
                    return Ok(None);
                }
                ReadingPlace {
                    block_count: splits.block_count(),
                    viewed_blocks: viewed_blocks.and_then(|viewed| {
                        Some((
                            splits.block_at(viewed.first)?,
                            splits.block_at(viewed.last)?,
                        ))
                    }),
                }
            }
            ElementId::Extract(id) => ReadingPlace {
                block_count: self
                    .extract_repository
                    .get_by_id(id)
                    .await?
                    .content
                    .top_level_block_count(),
                viewed_blocks: None,
            },
            ElementId::Card(id) => ReadingPlace {
                block_count: card_blocks(&self.card_repository.get_by_id(id).await?.content).len()
                    as u32,
                viewed_blocks: None,
            },
        };
        Ok(Some(place).filter(|place| place.block_count > 0))
    }

    async fn locate_matches(
        &self,
        element_id: ElementId,
        matches: &[ContentMatch],
    ) -> Result<Vec<Option<BlockOffset>>, RepositoryError> {
        let mut located = Vec::with_capacity(matches.len());
        // Matches come part by part, so each part is loaded once.
        for in_part in matches.chunk_by(|a, b| a.part == b.part) {
            let (first_block, document) = self.get_part(element_id.id(), in_part[0].part).await?;
            located.extend(in_part.iter().map(|found| {
                let nth = found.index_in_part as usize;
                let at = locate_match(&document, &found.snippet.text, nth)?;
                Some(BlockOffset {
                    block: first_block + at.block,
                    ..at
                })
            }));
        }
        Ok(located)
    }

    async fn read(&self, id: Uuid, from: BlockOffset) -> Result<ElementText, ElementReaderError> {
        let meta = match self.meta_repository.get_by_id(id).await {
            Ok(meta) => meta,
            Err(RepositoryError::NotFound(_)) => return Err(ElementReaderError::NotFound),
            Err(error) => return Err(error.into()),
        };
        let (page, block_count) = match meta.element_id {
            ElementId::Folder(_) => return Err(ElementReaderError::NoText),
            ElementId::LearningAsset(id) => self.read_learning_asset(id, from).await?,
            ElementId::Extract(id) => {
                let content = self.extract_repository.get_by_id(id).await?.content;
                read_blocks(&content.block_markdowns(), from)?
            }
            ElementId::Card(id) => {
                let content = self.card_repository.get_by_id(id).await?.content;
                read_blocks(&card_blocks(&content), from)?
            }
        };
        let next = Some(page.next).filter(|next| next.block < block_count);
        let (headings, headings_left_out) = match meta.element_id {
            ElementId::LearningAsset(id) if from == BlockOffset::default() && next.is_some() => {
                self.get_outline(id).await?
            }
            _ => (Vec::new(), 0),
        };
        Ok(ElementText {
            element_id: meta.element_id,
            name: meta.name,
            text: page.text,
            first_block: from.block,
            next,
            block_count,
            headings,
            headings_left_out,
        })
    }
}

impl DefaultElementReader {
    async fn get_splits(&self, id: Uuid) -> Result<Splits, RepositoryError> {
        Ok(Splits(
            self.learning_asset_repository.get_block_counts(id).await?,
        ))
    }

    async fn get_split(&self, id: Uuid, seq: u32) -> Result<LexicalDocument, RepositoryError> {
        let split = self
            .learning_asset_repository
            .get_split_contents(id, seq..=seq)
            .await?
            .pop();
        Ok(split.map(|split| split.content).unwrap_or_default())
    }

    /// A part of an element's text, and its first block, counted through the whole element.
    async fn get_part(
        &self,
        id: Uuid,
        part: ContentPart,
    ) -> Result<(u32, LexicalDocument), RepositoryError> {
        let field = match part {
            ContentPart::LearningAssetSplit(split) => {
                let start = ReadingPosition { split, block: 0 };
                let first_block = self.get_splits(id).await?.block_at(start);
                return Ok((
                    first_block.unwrap_or_default(),
                    self.get_split(id, split).await?,
                ));
            }
            ContentPart::Extract => {
                return Ok((0, self.extract_repository.get_by_id(id).await?.content));
            }
            ContentPart::CardFront => 0,
            ContentPart::CardBack => 1,
        };
        let content = self.card_repository.get_by_id(id).await?.content;
        let mut fields = content.documents().into_iter();
        // Blank fields are left out, as in `card_blocks`.
        let first_block = fields
            .by_ref()
            .take(field)
            .filter(|document| !document.markdown().is_empty())
            .map(LexicalDocument::top_level_block_count)
            .sum();
        Ok((first_block, fields.next().cloned().unwrap_or_default()))
    }

    /// Like `read_blocks`, but loading only the splits the page takes, as a book has many.
    async fn read_learning_asset(
        &self,
        id: Uuid,
        from: BlockOffset,
    ) -> Result<(TextPage, u32), ElementReaderError> {
        let splits = self.get_splits(id).await?;
        let block_count = splits.block_count();
        check_start(from, block_count)?;

        let mut page = TextPage::starting_at(from);
        for (seq, start, _) in splits.ranges().filter(|(.., end)| *end > from.block) {
            let blocks = self.get_split(id, seq).await?.block_markdowns();
            let skipped = from.block.saturating_sub(start) as usize;
            if !blocks.iter().skip(skipped).all(|block| page.push(block)) {
                break;
            }
        }
        Ok((page, block_count))
    }

    async fn get_outline(&self, id: Uuid) -> Result<(Vec<BlockHeading>, u32), RepositoryError> {
        let splits = self.get_splits(id).await?;
        let headings = self.learning_asset_repository.get_headings(id).await?;
        let headings = headings
            .into_iter()
            .filter_map(|heading| {
                Some(BlockHeading {
                    block: splits.block_at(ReadingPosition {
                        split: heading.seq,
                        block: heading.block,
                    })?,
                    level: heading.level,
                    text: heading.text,
                })
            })
            .collect();
        Ok(outline(headings))
    }
}

#[cfg(test)]
pub(in crate::ai_integration) mod tests {
    use injector::{injector::Injector, injector_scope::InjectorScope, register_scope};

    use crate::elements::entities::card::Card;
    use crate::elements::value_objects::meta::Meta;
    use crate::infrastructure::repositories::sqlite::sqlite_card_repository::SqliteCardRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_extract_repository::SqliteExtractRepository;
    use crate::infrastructure::repositories::sqlite::sqlite_recall_checkpoint_repository::tests::{
        create_learning_asset_with_splits, initialize_test_injector as initialize_recall_injector,
    };
    use crate::infrastructure::value_objects::db_transaction::DbTransaction;
    use crate::search::utils::text_matches::Snippet;

    use crate::ai_integration::services::element_reader::MAX_READ_CHARS;
    use crate::elements::value_objects::card_content::CardContent;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = initialize_recall_injector().await;
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn ElementReader, DefaultElementReader);
        injector
    }

    /// A split of blocks, a heading for each starting with `# `.
    fn split(blocks: &[&str]) -> LexicalDocument {
        let blocks = blocks
            .iter()
            .map(|block| {
                let text = block.trim_start_matches("# ");
                let children = serde_json::json!([{ "type": "text", "text": text }]);
                if text == *block {
                    serde_json::json!({ "type": "paragraph", "children": children })
                } else {
                    serde_json::json!({ "type": "heading", "tag": "h1", "children": children })
                }
            })
            .collect();
        LexicalDocument::from_blocks(blocks)
    }

    fn at(block: u32) -> BlockOffset {
        BlockOffset { block, offset: 0 }
    }

    async fn read(
        scope: &InjectorScope<'_>,
        id: Uuid,
        from: BlockOffset,
    ) -> Result<ElementText, ElementReaderError> {
        scope
            .resolve::<dyn ElementReader>()
            .await
            .read(id, from)
            .await
    }

    async fn create_card(scope: &InjectorScope<'_>, content: CardContent) -> Uuid {
        let id = Uuid::new_v4();
        let parent = create_learning_asset_with_splits(scope, &[]).await;
        let meta = scope
            .resolve::<dyn MetaRepository>()
            .await
            .get_by_id(parent)
            .await
            .unwrap();
        let meta = Meta {
            element_id: ElementId::Card(id),
            ..meta
        };
        scope
            .resolve::<dyn CardRepository>()
            .await
            .create(Card { meta, content })
            .await
            .unwrap();
        id
    }

    #[tokio::test]
    async fn read_long_learning_asset_continued_across_splits_without_gaps() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let long = "a".repeat(MAX_READ_CHARS / 2);
        let splits = [split(&["# One", &long]), split(&[&long, "# Two", "End"])];
        let id = create_learning_asset_with_splits(&scope, &splits).await;

        // Act

        let first = read(&scope, id, at(0)).await.unwrap();
        let second = read(&scope, id, first.next.unwrap()).await.unwrap();

        // Assert

        assert_eq!(format!("# One\n\n{long}"), first.text);
        assert_eq!((Some(at(2)), 5), (first.next, first.block_count));
        let headings: Vec<_> = first
            .headings
            .iter()
            .map(|heading| (heading.block, heading.text.as_str()))
            .collect();
        assert_eq!(vec![(0, "One"), (3, "Two")], headings);
        assert_eq!(format!("{long}\n\n# Two\n\nEnd"), second.text);
        assert_eq!((2, None), (second.first_block, second.next));
        assert!(second.headings.is_empty());
    }

    #[tokio::test]
    async fn read_long_card_continued_through_its_back() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let long = "a".repeat(MAX_READ_CHARS / 2);
        let content = CardContent::basic(split(&[&long]), split(&[&long, "Last words"]));
        let id = create_card(&scope, content).await;

        // Act

        let first = read(&scope, id, at(0)).await.unwrap();
        let second = read(&scope, id, at(1)).await.unwrap();

        // Assert

        assert_eq!(format!("Front:\n{long}"), first.text);
        assert_eq!((Some(at(1)), 3), (first.next, first.block_count));
        assert_eq!(format!("Back:\n{long}\n\nLast words"), second.text);
        assert_eq!((1, None), (second.first_block, second.next));
    }

    #[tokio::test]
    async fn read_unreadable_start_or_element_returned_why() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_learning_asset_with_splits(&scope, &[split(&["One"])]).await;
        let empty = create_learning_asset_with_splits(&scope, &[]).await;

        // Act

        let past_end = read(&scope, id, at(1)).await;
        let without_text = read(&scope, empty, at(0)).await;
        let unknown = read(&scope, Uuid::new_v4(), at(0)).await;

        // Assert

        assert!(matches!(past_end, Err(ElementReaderError::PastEnd(1))));
        assert!(matches!(without_text, Err(ElementReaderError::NoText)));
        assert!(matches!(unknown, Err(ElementReaderError::NotFound)));
    }

    #[tokio::test]
    async fn get_reading_place_viewed_blocks_across_splits_counted_through_the_learning_asset() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let splits = [split(&["One", "Two"]), split(&["Three", "Four"])];
        let id = create_learning_asset_with_splits(&scope, &splits).await;
        let viewed = ViewedBlocks {
            first: ReadingPosition { split: 0, block: 1 },
            last: ReadingPosition { split: 1, block: 0 },
        };

        // Act

        let actual = scope
            .resolve::<dyn ElementReader>()
            .await
            .get_reading_place(ElementId::LearningAsset(id), Some(viewed))
            .await
            .unwrap();

        // Assert

        let expected = ReadingPlace {
            block_count: 4,
            viewed_blocks: Some((1, 2)),
        };
        assert_eq!(Some(expected), actual);
    }

    #[tokio::test]
    async fn read_trashed_card_returned_its_text() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = create_card(&scope, CardContent::basic(split(&["Q"]), split(&["A"]))).await;
        let tx = scope.resolve::<DbTransaction>().await;
        sqlx::query("UPDATE meta SET trashed_at = created_at WHERE element_id = $1")
            .bind(id.hyphenated())
            .execute(tx.lock().await.as_mut())
            .await
            .unwrap();

        // Act

        let actual = read(&scope, id, at(0)).await;

        // Assert

        assert_eq!("Front:\nQ\n\nBack:\nA", actual.unwrap().text);
    }

    #[tokio::test]
    async fn locate_matches_later_split_and_card_back_counted_through_the_element() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let reader = scope.resolve::<dyn ElementReader>().await;
        let splits = [split(&["One", "Two"]), split(&["Cell cell", "A cell"])];
        let asset = create_learning_asset_with_splits(&scope, &splits).await;
        let content = CardContent::basic(split(&["Q", "R"]), split(&["Cell"]));
        let card = create_card(&scope, content).await;
        let found = |part, index_in_part| ContentMatch {
            index: 0,
            part,
            index_in_part,
            snippet: Snippet {
                before: String::new(),
                text: "Cell".into(),
                after: String::new(),
            },
        };
        let second = ContentPart::LearningAssetSplit(1);

        // Act

        let in_asset = reader
            .locate_matches(
                ElementId::LearningAsset(asset),
                &[found(second, 1), found(second, 2), found(second, 3)],
            )
            .await
            .unwrap();
        let in_card = reader
            .locate_matches(ElementId::Card(card), &[found(ContentPart::CardBack, 0)])
            .await
            .unwrap();

        // Assert

        assert_eq!(vec![Some(at(2)), Some(at(3)), None], in_asset);
        assert_eq!(vec![Some(at(2))], in_card);
    }

    #[test]
    fn outline_too_many_headings_left_out_the_last_of_the_deepest_level() {
        // Arrange

        let heading = |block: u32, level: u8| BlockHeading {
            block,
            level,
            text: String::new(),
        };
        let count = MAX_HEADINGS as u32 + 2;
        let level = |block: u32| {
            if block == 0 || block == count - 1 {
                1
            } else {
                2
            }
        };
        let headings = (0..count)
            .map(|block| heading(block, level(block)))
            .collect();

        // Act

        let (actual, left_out) = outline(headings);

        // Assert

        assert_eq!((MAX_HEADINGS, 2), (actual.len(), left_out));
        assert_eq!(heading(1, 2), actual[1]);
        assert_eq!(Some(&heading(count - 1, 1)), actual.last());
    }
}
