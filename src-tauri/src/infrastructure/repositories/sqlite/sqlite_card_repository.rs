use crate::elements::value_objects::lexical_document::LexicalDocument;
#[cfg(test)]
use crate::elements::value_objects::reading_position::ReadingPosition;
use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use injector_derive::ScopeInjectable;
use sqlx::{SqliteConnection, SqlitePool};
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::entities::card::Card;
use crate::elements::repositories::card_repository::CardRepository;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::utils::occlusion_sides::quizzes_an_image;
use crate::elements::value_objects::card_content::CardContent;
use crate::elements::value_objects::card_sides::CardSides;
use crate::elements::value_objects::card_type::CardType;
use crate::infrastructure::repositories::sqlite::sqlite_rows::card_row::CardRow;
use crate::infrastructure::repositories::sqlite::sqlite_rows::stored_card_content::to_stored;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;

#[derive(ScopeInjectable)]
pub struct SqliteCardRepository {
    tx: Arc<DbTransaction>,
    meta_repository: Arc<dyn MetaRepository>,
}

#[async_trait]
impl CardRepository for SqliteCardRepository {
    async fn create(&self, card: Card) -> Result<(), RepositoryError> {
        self.meta_repository.create_meta(&card.meta).await?;

        let uuid = card.meta.element_id.id().hyphenated();
        let card_type = card.content.card_type().as_str();
        let content = to_stored(&card.content);
        let [front_text, back_text] = search_texts(&card.content);
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        // `front` and `back` are only filled by devices not yet updated, and converted (`convert_cards_without_content`).
        sqlx::query!(
            "INSERT INTO cards (id, type, content, front, back, front_text, back_text)
            VALUES ($1, $2, $3, '', '', $4, $5)",
            uuid,
            card_type,
            content,
            front_text,
            back_text,
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn get_all(&self) -> Result<Vec<Card>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            CardRow,
            r#"SELECT
                m.element_id as "id: _",
                m.name,
                m.position as "position: _",
                m.priority as "priority: _",
                m.parent_id as "parent_id: _",
                m.parent_type,
                m.derived_from_id as "derived_from_id: _",
                m.derived_from_type,
                m.study_profile_id as "study_profile_id: _",
                m.bibliographical_source_id as "bibliographical_source_id: _",
                m.created_at as "created_at: _",
                m.modified_at as "modified_at: _",
                m.name_source,
                m.suspended as "suspended: bool",
                coalesce(c.type, 'basic') as "type!: String",
                -- NULL only until a sync's conversion runs, as remote rows are applied before it.
                coalesce(c.content, '') as "content!: String"
            FROM cards c
            INNER JOIN meta m ON c.id = m.element_id
            WHERE m.trashed_at IS NULL
            ORDER BY m.position"#
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows.into_iter().map(|row| row.into()).collect())
    }

    async fn get_by_id(&self, id: Uuid) -> Result<Card, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            CardRow,
            r#"SELECT
                m.element_id as "id: _",
                m.name,
                m.position as "position: _",
                m.priority as "priority: _",
                m.parent_id as "parent_id: _",
                m.parent_type,
                m.derived_from_id as "derived_from_id: _",
                m.derived_from_type,
                m.study_profile_id as "study_profile_id: _",
                m.bibliographical_source_id as "bibliographical_source_id: _",
                m.created_at as "created_at: _",
                m.modified_at as "modified_at: _",
                m.name_source,
                m.suspended as "suspended: bool",
                coalesce(c.type, 'basic') as "type!: String",
                -- NULL only until a sync's conversion runs, as remote rows are applied before it.
                coalesce(c.content, '') as "content!: String"
            FROM cards c
            INNER JOIN meta m ON c.id = m.element_id
            WHERE c.id = $1"#,
            id.hyphenated()
        )
        .fetch_one(&mut *tx)
        .await?;

        Ok(row.into())
    }

    async fn get_newest_text_cards_under(
        &self,
        ancestor_id: Uuid,
        limit: u32,
    ) -> Result<Vec<Card>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        // The ids are cut to `limit` first, so only those cards' content is read.
        let rows = sqlx::query_as!(
            CardRow,
            r#"WITH RECURSIVE subtree(id) AS (
                SELECT $1
                UNION
                SELECT child.element_id
                FROM meta child JOIN subtree ON child.parent_id = subtree.id
                WHERE child.trashed_at IS NULL
            ),
            newest(id) AS (
                SELECT element_id FROM meta
                WHERE element_id IN (SELECT id FROM subtree)
                    AND element_type = 'card' AND trashed_at IS NULL
                    AND NOT EXISTS (
                        SELECT 1 FROM cards
                        WHERE cards.id = meta.element_id AND cards.type = 'imageOcclusion'
                    )
                ORDER BY created_at DESC, element_id
                LIMIT $2
            )
            SELECT
                m.element_id as "id: _",
                m.name,
                m.position as "position: _",
                m.priority as "priority: _",
                m.parent_id as "parent_id: _",
                m.parent_type,
                m.derived_from_id as "derived_from_id: _",
                m.derived_from_type,
                m.study_profile_id as "study_profile_id: _",
                m.bibliographical_source_id as "bibliographical_source_id: _",
                m.created_at as "created_at: _",
                m.modified_at as "modified_at: _",
                m.name_source,
                m.suspended as "suspended: bool",
                coalesce(c.type, 'basic') as "type!: String",
                -- NULL only until a sync's conversion runs, as remote rows are applied before it.
                coalesce(c.content, '') as "content!: String"
            FROM cards c
            INNER JOIN meta m ON c.id = m.element_id
            WHERE c.id IN (SELECT id FROM newest)
            ORDER BY m.created_at DESC, m.element_id"#,
            ancestor_id.hyphenated(),
            limit
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows.into_iter().map(Into::into).collect())
    }

    /// Refuses a card not yet converted, as it reads as empty and its sides are its only copy.
    async fn update_content(&self, id: Uuid, content: &CardContent) -> Result<(), RepositoryError> {
        let [front_text, back_text] = search_texts(content);
        let mut tx = self.tx.lock().await;
        let updated = sqlx::query!(
            "UPDATE cards
            SET type = $1, content = $2, front = '', back = '', front_text = $3, back_text = $4
            WHERE id = $5 AND content IS NOT NULL",
            content.card_type().as_str(),
            to_stored(&content),
            front_text,
            back_text,
            id.hyphenated(),
        )
        .execute(tx.as_mut())
        .await?;
        if updated.rows_affected() == 0 {
            return Err(sqlx::Error::RowNotFound.into());
        }
        Ok(())
    }

    async fn convert_cards_without_content(&self) -> Result<(), RepositoryError> {
        let mut tx = self.tx.lock().await;
        convert_cards_without_content(tx.as_mut()).await?;
        Ok(())
    }

    async fn get_content_modified_at(
        &self,
        id: Uuid,
    ) -> Result<Option<DateTime<Utc>>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let modified = sqlx::query_scalar!(
            r#"SELECT content_modified_at as "modified: DateTime<Utc>" FROM cards WHERE id = $1"#,
            id.hyphenated()
        )
        .fetch_one(tx.as_mut())
        .await?;
        Ok(modified)
    }
}

/// The text search looks in: the main document's, then the other's, as find in page goes through them.
fn search_texts(content: &CardContent) -> [String; 2] {
    let mut texts = content
        .documents()
        .into_iter()
        .map(LexicalDocument::plain_text);
    [(); 2].map(|_| texts.next().unwrap_or_default())
}

/// Gives the cards saved as two sides, before cards had content, their content and the text search finds
/// them by, emptying the sides, and stages them for sync. Keeps when their content last changed, for Anki.
/// Whether any card still waits for `convert_cards_without_content`, answered from its partial index.
pub async fn has_cards_without_content(pool: &SqlitePool) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT EXISTS(SELECT 1 FROM cards INDEXED BY cards_without_content_index WHERE content IS NULL) as "exists!: bool""#
    )
    .fetch_one(pool)
    .await
}

pub async fn convert_cards_without_content(tx: &mut SqliteConnection) -> Result<(), sqlx::Error> {
    let cards = sqlx::query!(
        r#"SELECT c.id as "id!: String", c.front, c.back, c.content_modified_at
        FROM cards c INDEXED BY cards_without_content_index
        WHERE c.content IS NULL"#
    )
    .fetch_all(&mut *tx)
    .await?;
    if cards.is_empty() {
        return Ok(());
    }
    for card in cards {
        let sides = CardSides {
            front: card.front.into(),
            back: card.back.into(),
        };
        // Told by the front itself, as an occlusion's link may not have arrived yet.
        let content = if quizzes_an_image(&sides.front) {
            CardContent::basic(sides.front, sides.back).into_type(CardType::ImageOcclusion)
        } else {
            CardContent::from_sides(sides)
        };
        let [front_text, back_text] = search_texts(&content);
        sqlx::query!(
            "UPDATE cards SET type = $1, content = $2, front = '', back = '', front_text = $3, back_text = $4
            WHERE id = $5",
            content.card_type().as_str(),
            to_stored(&content),
            front_text,
            back_text,
            card.id,
        )
        .execute(&mut *tx)
        .await?;
        sqlx::query!(
            "UPDATE cards SET content_modified_at = $1 WHERE id = $2",
            card.content_modified_at,
            card.id,
        )
        .execute(&mut *tx)
        .await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use crate::elements::value_objects::name_source::NameSource;
    use crate::infrastructure::extensions::unit_of_work::UnitOfWorkExt;
    use crate::infrastructure::repositories::sqlite::data_migrations::run_data_migrations;
    use crate::infrastructure::value_objects::db_pool::DbPool;
    use crate::sync::store::SyncStore;
    use crate::sync::value_objects::granularity::Granularity;
    use chrono::Utc;
    use fractional_index::FractionalIndex;
    use injector::{injector::Injector, register_scope};
    use uuid::Uuid;

    use crate::{
        elements::{
            entities::{card::Card, folder::Folder, learning_asset::LearningAsset},
            repositories::{
                card_repository::CardRepository, extract_repository::ExtractRepository,
                folder_repository::FolderRepository,
                learning_asset_repository::LearningAssetRepository,
                meta_repository::MetaRepository,
            },
            value_objects::{
                element_id::ElementId, learning_asset_content::LearningAssetContent, meta::Meta,
            },
        },
        infrastructure::repositories::sqlite::{
            sqlite_extract_repository::SqliteExtractRepository,
            sqlite_folder_repository::SqliteFolderRepository,
            sqlite_learning_asset_repository::SqliteLearningAssetRepository,
            sqlite_meta_repository::SqliteMetaRepository,
        },
        test_utils::create_test_injector,
    };

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn FolderRepository, SqliteFolderRepository);
        register_scope!(
            injector,
            dyn LearningAssetRepository,
            SqliteLearningAssetRepository
        );
        register_scope!(injector, dyn ExtractRepository, SqliteExtractRepository);
        register_scope!(injector, dyn CardRepository, SqliteCardRepository);
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        injector
    }

    fn make_meta(id: ElementId) -> Meta {
        Meta {
            element_id: id,
            name: "test".into(),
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
        }
    }

    fn folder_meta() -> Meta {
        make_meta(ElementId::Folder(Uuid::new_v4()))
    }
    fn learning_asset_meta() -> Meta {
        make_meta(ElementId::LearningAsset(Uuid::new_v4()))
    }
    fn card_meta() -> Meta {
        make_meta(ElementId::Card(Uuid::new_v4()))
    }

    async fn created_card(scope: &injector::injector_scope::InjectorScope<'_>) -> Uuid {
        let card = Card {
            meta: card_meta(),
            content: Default::default(),
        };
        let id = card.meta.element_id.id();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        card_repo.create(card).await.unwrap();
        id
    }

    /// Saves the card as its two sides, as before cards had a type and content.
    async fn save_as_legacy(
        scope: &injector::injector_scope::InjectorScope<'_>,
        id: Uuid,
        front: &str,
        back: &str,
    ) {
        let tx = scope.resolve::<DbTransaction>().await;
        sqlx::query(
            "UPDATE cards SET type = NULL, content = NULL, content_modified_at = NULL,
                front = $1, back = $2, front_text = 'old', back_text = 'old' WHERE id = $3",
        )
        .bind(front)
        .bind(back)
        .bind(id.hyphenated())
        .execute(tx.lock().await.as_mut())
        .await
        .unwrap();
        sqlx::query("UPDATE cards SET content_modified_at = NULL")
            .execute(tx.lock().await.as_mut())
            .await
            .unwrap();
    }

    const CLOZE_FRONT: &str = r#"{"root":{"children":[{"type":"paragraph","children":[{"type":"cloze-hidden","text":"[...]","hiddenText":"Paris"},{"type":"text","text":" is big"}]}]}}"#;
    const CLOZE_BACK: &str = r#"{"root":{"children":[{"type":"paragraph","children":[{"type":"text","text":"Paris"}]},{"type":"paragraph","children":[{"type":"text","text":"A note"}]}]}}"#;

    #[tokio::test]
    async fn get_newest_text_cards_under_nested_cards_returned_the_newest_live_ones_first() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;
        let root = learning_asset_meta();
        let child = Meta {
            parent: Some(root.element_id),
            ..make_meta(ElementId::Extract(Uuid::new_v4()))
        };
        meta_repo.create_meta(&root).await.unwrap();
        meta_repo.create_meta(&child).await.unwrap();
        let mut ids = Vec::new();
        // The last is the newest, but trashed; the first is outside the learning asset.
        for (age, parent) in [
            (0, None),
            (4, Some(root.element_id)),
            (3, Some(child.element_id)),
            (2, Some(root.element_id)),
            (1, Some(child.element_id)),
        ] {
            let meta = Meta {
                parent,
                created_at: Utc::now() - chrono::Duration::hours(age),
                ..card_meta()
            };
            ids.push(meta.element_id.id());
            let content = Default::default();
            card_repo.create(Card { meta, content }).await.unwrap();
        }
        let tx = scope.resolve::<DbTransaction>().await;
        sqlx::query("UPDATE meta SET trashed_at = created_at WHERE element_id = $1")
            .bind(ids[4].hyphenated())
            .execute(tx.lock().await.as_mut())
            .await
            .unwrap();

        let occlusion = Card {
            meta: Meta {
                parent: Some(root.element_id),
                ..card_meta()
            },
            content: CardContent::ImageOcclusion {
                text: Default::default(),
                extra: None,
            },
        };
        card_repo.create(occlusion).await.unwrap();

        // Act

        let actual = card_repo
            .get_newest_text_cards_under(root.element_id.id(), 2)
            .await
            .unwrap();

        // Assert

        let actual: Vec<_> = actual
            .iter()
            .map(|card| card.meta.element_id.id())
            .collect();
        assert_eq!(vec![ids[3], ids[2]], actual);
    }

    #[tokio::test]
    async fn convert_cards_without_content_cards_saved_as_two_sides_get_their_content_staged() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let basic = created_card(&scope).await;
        save_as_legacy(&scope, basic, "front", "back").await;
        scope
            .resolve::<dyn SyncStore>()
            .await
            .register_table("cards", Granularity::Row, &[])
            .await
            .unwrap();
        let cloze = created_card(&scope).await;
        save_as_legacy(&scope, cloze, CLOZE_FRONT, CLOZE_BACK).await;

        // Act

        card_repo.convert_cards_without_content().await.unwrap();

        // Assert

        assert_eq!(
            CardContent::basic("front", "back"),
            card_repo.get_by_id(basic).await.unwrap().content
        );
        let cloze_content = card_repo.get_by_id(cloze).await.unwrap().content;
        assert_eq!(CardType::Cloze, cloze_content.card_type());
        let tx = scope.resolve::<DbTransaction>().await;
        let (sides, front_text, back_text, staged): (String, String, String, i64) = sqlx::query_as(
            "SELECT front || back, front_text, back_text,
                    (SELECT COUNT(*) FROM sync_cells WHERE tbl = 'cards' AND is_remote = 0)
                FROM cards WHERE id = $1",
        )
        .bind(cloze.hyphenated())
        .fetch_one(tx.lock().await.as_mut())
        .await
        .unwrap();
        assert_eq!("", sides);
        assert_eq!(
            ("{{Paris}} is big", "A note"),
            (front_text.as_str(), back_text.as_str())
        );
        assert_eq!(2, staged);
        assert_eq!(
            None,
            card_repo.get_content_modified_at(cloze).await.unwrap()
        );
    }

    #[tokio::test]
    async fn run_data_migrations_sync_triggers_missing_stages_the_conversion() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card = created_card(&scope).await;
        save_as_legacy(&scope, card, "front", "back").await;
        scope.save_changes().await.unwrap();
        let pool = scope.resolve::<DbPool>().await.pool().await.clone();

        // Act

        run_data_migrations(&pool).await.unwrap();

        // Assert

        let (converted, staged): (bool, i64) = sqlx::query_as(
            "SELECT content IS NOT NULL,
                    (SELECT COUNT(*) FROM sync_cells WHERE tbl = 'cards' AND is_remote = 0)
                FROM cards WHERE id = $1",
        )
        .bind(card.hyphenated())
        .fetch_one(&pool)
        .await
        .unwrap();
        assert!(converted);
        assert!(staged > 0);
    }

    #[tokio::test]
    async fn convert_cards_without_content_occlusion_front_before_its_link_becomes_occlusion() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let card = created_card(&scope).await;
        let front = r#"{"root":{"children":[{"type":"paragraph","children":[{"type":"image","src":"amber-asset:a","occlusionTarget":{"targetKey":"a","revealed":false}}]}]}}"#;
        save_as_legacy(&scope, card, front, "").await;

        // Act

        card_repo.convert_cards_without_content().await.unwrap();

        // Assert

        let content = card_repo.get_by_id(card).await.unwrap().content;
        assert_eq!(CardType::ImageOcclusion, content.card_type());
    }

    #[tokio::test]
    async fn update_content_card_not_yet_converted_fails_and_keeps_its_sides() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let card = created_card(&scope).await;
        save_as_legacy(&scope, card, "front", "back").await;

        // Act

        let result = card_repo
            .update_content(card, &CardContent::default())
            .await;

        // Assert

        assert!(result.is_err());
        card_repo.convert_cards_without_content().await.unwrap();
        assert_eq!(
            CardContent::basic("front", "back"),
            card_repo.get_by_id(card).await.unwrap().content
        );
    }

    #[tokio::test]
    async fn update_content_cloze_and_occlusion_searchable_by_their_text_and_extra() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let document = |children: &str| -> LexicalDocument {
            format!(r#"{{"root":{{"children":[{{"type":"paragraph","children":[{children}]}}]}}}}"#)
                .into()
        };
        let note = document(r#"{"type":"text","text":"A note"}"#);
        let cloze = CardContent::Cloze {
            text: document(
                r#"{"type":"text","text":"{{Paris::city}}"},{"type":"text","text":" is big"}"#,
            ),
            extra: Some(note.clone()),
        };
        let occlusion = CardContent::ImageOcclusion {
            text: document(
                r#"{"type":"image","src":"amber-asset:a","occlusionId":"o","occlusionTarget":{"targetKey":"a","revealed":false}},{"type":"text","text":"Heart"}"#,
            ),
            extra: Some(note),
        };
        let ids = [created_card(&scope).await, created_card(&scope).await];

        // Act

        card_repo.update_content(ids[0], &cloze).await.unwrap();
        card_repo.update_content(ids[1], &occlusion).await.unwrap();

        // Assert

        let tx = scope.resolve::<DbTransaction>().await;
        let mut texts = Vec::new();
        for id in ids {
            let row: (String, String) =
                sqlx::query_as("SELECT front_text, back_text FROM cards WHERE id = $1")
                    .bind(id.hyphenated())
                    .fetch_one(tx.lock().await.as_mut())
                    .await
                    .unwrap();
            texts.push(row);
        }
        let expected = [("{{Paris::city}} is big", "A note"), ("Heart", "A note")]
            .map(|(front, back)| (front.to_string(), back.to_string()));
        assert_eq!(expected.to_vec(), texts);
    }

    #[tokio::test]
    async fn update_content_images_in_any_field_are_referenced() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let id = created_card(&scope).await;
        let image = |asset: &str| -> LexicalDocument {
            format!(r#"{{"root":{{"children":[{{"type":"image","src":"amber-asset:{asset}"}}]}}}}"#)
                .into()
        };
        let content = CardContent::Cloze {
            text: image("a"),
            extra: Some(image("b")),
        };

        // Act

        card_repo.update_content(id, &content).await.unwrap();

        // Assert

        let tx = scope.resolve::<DbTransaction>().await;
        let assets: Vec<String> =
            sqlx::query_scalar("SELECT asset_id FROM element_assets ORDER BY asset_id")
                .fetch_all(tx.lock().await.as_mut())
                .await
                .unwrap();
        assert_eq!(vec!["a", "b"], assets);
    }

    #[tokio::test]
    async fn update_content_changed_front_records_when_it_was_saved() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = created_card(&scope).await;
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let before = Utc::now() - chrono::Duration::seconds(1);

        // Act

        card_repo
            .update_content(id, &CardContent::basic("front", ""))
            .await
            .unwrap();

        // Assert

        let saved = card_repo.get_content_modified_at(id).await.unwrap();
        assert!(saved.is_some_and(|saved| saved >= before));
    }

    #[tokio::test]
    async fn update_content_while_cloud_sync_applies_leaves_saved_time_alone() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let id = created_card(&scope).await;
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let tx = scope.resolve::<DbTransaction>().await;
        sqlx::query("INSERT INTO sync_applying(x) VALUES (1)")
            .execute(tx.lock().await.as_mut())
            .await
            .unwrap();

        // Act

        card_repo
            .update_content(id, &CardContent::basic("front", ""))
            .await
            .unwrap();

        // Assert

        assert_eq!(None, card_repo.get_content_modified_at(id).await.unwrap());
    }

    #[tokio::test]
    async fn delete_card_valid_id_removes_card() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let learning_asset_repo = scope.resolve::<dyn LearningAssetRepository>().await;
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;

        let folder = Folder {
            meta: folder_meta(),
        };
        let learning_asset = LearningAsset {
            r#type: Default::default(),
            interval_multiplier: 1.2,
            meta: Meta {
                parent: Some(folder.meta.element_id),
                ..learning_asset_meta()
            },
            read_point: ReadingPosition::default(),
        };
        let card = Card {
            meta: Meta {
                parent: Some(learning_asset.meta.element_id),
                ..card_meta()
            },
            content: Default::default(),
        };
        folder_repo.create(folder).await.unwrap();
        learning_asset_repo
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();
        card_repo.create(card.clone()).await.unwrap();

        // Act

        meta_repo.delete(card.meta.element_id).await.unwrap();

        // Assert

        let remaining = card_repo.get_all().await.unwrap();
        assert!(
            !remaining
                .iter()
                .any(|c| c.meta.element_id == card.meta.element_id)
        );
    }

    #[tokio::test]
    async fn rename_card_valid_name_updates_name() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let learning_asset_repo = scope.resolve::<dyn LearningAssetRepository>().await;
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;

        let folder = Folder {
            meta: folder_meta(),
        };
        let learning_asset = LearningAsset {
            r#type: Default::default(),
            interval_multiplier: 1.2,
            meta: Meta {
                parent: Some(folder.meta.element_id),
                ..learning_asset_meta()
            },
            read_point: ReadingPosition::default(),
        };
        let card = Card {
            meta: Meta {
                parent: Some(learning_asset.meta.element_id),
                ..card_meta()
            },
            content: Default::default(),
        };
        folder_repo.create(folder).await.unwrap();
        learning_asset_repo
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();
        card_repo.create(card.clone()).await.unwrap();

        // Act

        meta_repo
            .rename(card.meta.element_id, "renamed".into())
            .await
            .unwrap();

        // Assert

        let remaining = card_repo.get_all().await.unwrap();
        let updated = remaining
            .iter()
            .find(|c| c.meta.element_id == card.meta.element_id)
            .unwrap();
        assert_eq!("renamed", updated.meta.name);
    }

    #[tokio::test]
    async fn exists_card_present_returns_true() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let folder_repo = scope.resolve::<dyn FolderRepository>().await;
        let learning_asset_repo = scope.resolve::<dyn LearningAssetRepository>().await;
        let card_repo = scope.resolve::<dyn CardRepository>().await;
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;

        let folder = Folder {
            meta: folder_meta(),
        };
        let learning_asset = LearningAsset {
            r#type: Default::default(),
            interval_multiplier: 1.2,
            meta: Meta {
                parent: Some(folder.meta.element_id),
                ..learning_asset_meta()
            },
            read_point: ReadingPosition::default(),
        };
        let card = Card {
            meta: Meta {
                parent: Some(learning_asset.meta.element_id),
                ..card_meta()
            },
            content: Default::default(),
        };
        folder_repo.create(folder).await.unwrap();
        learning_asset_repo
            .create(learning_asset, LearningAssetContent::Extracted(Vec::new()))
            .await
            .unwrap();
        card_repo.create(card.clone()).await.unwrap();

        // Act

        let actual = meta_repo.exists(card.meta.element_id).await.unwrap();

        // Assert

        assert!(actual);
    }

    #[tokio::test]
    async fn exists_card_absent_returns_false() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let meta_repo = scope.resolve::<dyn MetaRepository>().await;

        // Act

        let actual = meta_repo
            .exists(ElementId::Card(Uuid::new_v4()))
            .await
            .unwrap();

        // Assert

        assert!(!actual);
    }
}
