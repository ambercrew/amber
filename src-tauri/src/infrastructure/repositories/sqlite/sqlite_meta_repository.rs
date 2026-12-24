use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use fractional_index::FractionalIndex;
use injector_derive::ScopeInjectable;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::entities::tag::Tag;
use crate::elements::extensions::into_element_id_ext::IntoElementIdExt;
use crate::elements::repositories::meta_repository::MetaRepository;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::meta::Meta;
use crate::elements::value_objects::name_source::NameSource;
use crate::elements::value_objects::tree_entry::TreeEntry;
use crate::infrastructure::repositories::sqlite::ids_json::ids_json;
use crate::infrastructure::repositories::sqlite::json_rows::parse_json_rows;
use crate::infrastructure::repositories::sqlite::sqlite_rows::meta_row::MetaRow;
use crate::infrastructure::repositories::sqlite::sqlite_rows::tag_row::TagRow;
use crate::infrastructure::repositories::sqlite::sqlite_rows::tree_entry_row::TreeEntryRow;
use crate::infrastructure::value_objects::db_transaction::DbTransaction;

#[derive(ScopeInjectable)]
pub struct SqliteMetaRepository {
    tx: Arc<DbTransaction>,
}

#[async_trait]
impl MetaRepository for SqliteMetaRepository {
    async fn create_meta(&self, meta: &Meta) -> Result<(), RepositoryError> {
        let uuid = meta.element_id.id().hyphenated();
        let element_type = meta.element_id.element_name();
        let name_source = meta.name_source.as_str();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            "INSERT INTO meta (element_id, element_type, name, position, priority, parent_id, parent_type, derived_from_id, derived_from_type, study_profile_id, bibliographical_source_id, created_at, modified_at, name_source, suspended)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, datetime($12), datetime($13), $14, $15)",
            uuid,
            element_type,
            meta.name,
            meta.position.as_bytes(),
            meta.priority.as_bytes(),
            meta.parent.map(|p| p.id().hyphenated()),
            meta.parent.map(|p| p.element_name()),
            meta.derived_from.map(|p| p.id().hyphenated()),
            meta.derived_from.map(|p| p.element_name()),
            meta.study_profile_id.map(|id| id.hyphenated()),
            meta.bibliographical_source_id.map(|id| id.hyphenated()),
            meta.created_at,
            meta.modified_at,
            name_source,
            meta.suspended,
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn get_by_id(&self, id: Uuid) -> Result<Meta, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            MetaRow,
            r#"SELECT
                element_id as "element_id: _",
                element_type,
                name,
                position as "position: _",
                priority as "priority: _",
                parent_id as "parent_id: _",
                parent_type,
                derived_from_id as "derived_from_id: _",
                derived_from_type,
                study_profile_id as "study_profile_id: _",
                bibliographical_source_id as "bibliographical_source_id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name_source,
                suspended as "suspended: bool"
            FROM meta
            WHERE element_id = $1"#,
            id.hyphenated()
        )
        .fetch_one(&mut *tx)
        .await?;

        Ok(row.into())
    }

    async fn delete(&self, id: ElementId) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        sqlx::query!(r#"DELETE FROM meta WHERE element_id = $1"#, uuid)
            .execute(&mut *tx)
            .await?;

        Ok(())
    }

    async fn get_tags(&self, id: ElementId) -> Result<Vec<Tag>, RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query_as!(
            TagRow,
            r#"SELECT
                t.name,
                t.created_at as "created_at: _",
                t.modified_at as "modified_at: _"
            FROM tags t
            JOIN element_tags et ON et.tag_id = t.name
            WHERE et.element_id = $1
            ORDER BY et.sort_index"#,
            uuid
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(rows.into_iter().map(Tag::from).collect())
    }

    async fn get_tag_names_of(
        &self,
        ids: &[Uuid],
    ) -> Result<HashMap<Uuid, Vec<String>>, RepositoryError> {
        let ids = ids_json(ids.iter().copied());
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let rows = sqlx::query!(
            r#"SELECT element_id as "element_id: uuid::fmt::Hyphenated", tag_id
            FROM element_tags
            WHERE element_id IN (SELECT value FROM json_each($1))
            ORDER BY element_id, sort_index"#,
            ids
        )
        .fetch_all(&mut *tx)
        .await?;

        let mut tags: HashMap<Uuid, Vec<String>> = HashMap::new();
        for row in rows {
            tags.entry(row.element_id.into_uuid())
                .or_default()
                .push(row.tag_id);
        }
        Ok(tags)
    }

    async fn update_tags(&self, id: ElementId, tags: Vec<String>) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        sqlx::query!("DELETE FROM element_tags WHERE element_id = $1", uuid)
            .execute(&mut *tx)
            .await?;

        for (sort_index, tag_name) in tags.iter().enumerate() {
            let sort_index = sort_index as i64;

            sqlx::query!("INSERT OR IGNORE INTO tags (name) VALUES ($1)", tag_name,)
                .execute(&mut *tx)
                .await?;

            sqlx::query!(
                "INSERT INTO element_tags (element_id, tag_id, sort_index) VALUES ($1, $2, $3)",
                uuid,
                tag_name,
                sort_index,
            )
            .execute(&mut *tx)
            .await?;
        }

        Ok(())
    }

    async fn search_tags(&self, query: &str, limit: u32) -> Result<Vec<String>, RepositoryError> {
        let query = query.trim().to_lowercase();
        let limit = i64::from(limit);
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        // Reads only `element_tags_tag_id_index`, never the table; `instr` needs no LIKE escaping.
        let names = sqlx::query_scalar!(
            r#"SELECT tag_id FROM element_tags
            WHERE instr(lower(tag_id), $1) > 0
            GROUP BY tag_id
            ORDER BY lower(tag_id) = $1 DESC,
                instr(lower(tag_id), $1) = 1 DESC,
                COUNT(*) DESC,
                tag_id COLLATE NOCASE
            LIMIT $2"#,
            query,
            limit,
        )
        .fetch_all(&mut *tx)
        .await?;

        Ok(names)
    }

    async fn add_tags(&self, id: ElementId, tags: Vec<String>) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        for tag_name in tags {
            sqlx::query!("INSERT OR IGNORE INTO tags (name) VALUES ($1)", tag_name)
                .execute(&mut *tx)
                .await?;

            sqlx::query!(
                r#"INSERT OR IGNORE INTO element_tags (element_id, tag_id, sort_index)
                VALUES ($1, $2, COALESCE(
                    (SELECT MAX(sort_index) + 1 FROM element_tags WHERE element_id = $1),
                    0
                ))"#,
                uuid,
                tag_name,
            )
            .execute(&mut *tx)
            .await?;
        }

        Ok(())
    }

    async fn remove_tags(&self, id: ElementId, tags: Vec<String>) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        for tag_name in tags {
            sqlx::query!(
                "DELETE FROM element_tags WHERE element_id = $1 AND tag_id = $2",
                uuid,
                tag_name,
            )
            .execute(&mut *tx)
            .await?;
        }

        Ok(())
    }

    async fn rename(&self, id: ElementId, new_name: String) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let manual = NameSource::Manual.as_str();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"UPDATE meta SET name = $1, name_source = $2 WHERE element_id = $3"#,
            new_name,
            manual,
            uuid
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn set_name_source(
        &self,
        id: ElementId,
        name_source: NameSource,
    ) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let name_source = name_source.as_str();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"UPDATE meta SET name_source = $1 WHERE element_id = $2"#,
            name_source,
            uuid
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn rename_automatically(
        &self,
        id: ElementId,
        new_name: &str,
    ) -> Result<bool, RepositoryError> {
        let uuid = id.id().hyphenated();
        let automatic = NameSource::Automatic.as_str();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let result = sqlx::query!(
            r#"UPDATE meta SET name = $1 WHERE element_id = $2 AND name_source = $3 AND name != $1"#,
            new_name,
            uuid,
            automatic
        )
        .execute(&mut *tx)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    async fn exists(&self, id: ElementId) -> Result<bool, RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row = sqlx::query!(
            // Requires the content row too, so an element a sync has half applied reads as absent.
            r#"SELECT EXISTS(SELECT 1 FROM meta m WHERE m.element_id = $1 AND CASE m.element_type
                WHEN 'folder' THEN EXISTS(SELECT 1 FROM folders WHERE id = m.element_id)
                WHEN 'learning_asset' THEN EXISTS(SELECT 1 FROM learning_assets WHERE id = m.element_id)
                WHEN 'extract' THEN EXISTS(SELECT 1 FROM extracts WHERE id = m.element_id)
                WHEN 'card' THEN EXISTS(SELECT 1 FROM cards WHERE id = m.element_id)
                ELSE 0 END) as "exists: bool""#,
            uuid
        )
        .fetch_one(&mut *tx)
        .await?;
        Ok(row.exists)
    }

    async fn get_name(&self, id: ElementId) -> Result<String, RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row = sqlx::query!(r#"SELECT name FROM meta WHERE element_id = $1"#, uuid)
            .fetch_one(&mut *tx)
            .await?;
        Ok(row.name)
    }

    async fn set_study_profile(
        &self,
        id: ElementId,
        study_profile_id: Option<Uuid>,
    ) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"UPDATE meta SET study_profile_id = $1 WHERE element_id = $2"#,
            study_profile_id.map(|id| id.hyphenated()),
            uuid
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn set_suspended(&self, id: ElementId, suspended: bool) -> Result<bool, RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let result = sqlx::query!(
            r#"UPDATE meta SET suspended = $1 WHERE element_id = $2 AND suspended != $1"#,
            suspended,
            uuid
        )
        .execute(&mut *tx)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    async fn set_suspended_many(
        &self,
        ids: &[ElementId],
        suspended: bool,
    ) -> Result<Vec<ElementId>, RepositoryError> {
        let ids = ids_json(ids.iter().map(|id| id.id()));
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let rows = sqlx::query!(
            r#"UPDATE meta SET suspended = $1
               WHERE element_id IN (SELECT value FROM json_each($2))
                 AND trashed_at IS NULL AND suspended != $1
               RETURNING element_id as "element_id: uuid::fmt::Hyphenated", element_type"#,
            suspended,
            ids
        )
        .fetch_all(&mut *tx)
        .await?;
        Ok(rows
            .into_iter()
            .map(|row| (row.element_id.into_uuid(), row.element_type).into_element_id())
            .collect())
    }

    async fn get_assigned_profile_ids(
        &self,
        ids: &[Uuid],
    ) -> Result<HashMap<Uuid, Uuid>, RepositoryError> {
        let ids = ids_json(ids.iter().copied());
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        // Walks each element up its ancestors until one has a profile.
        let rows = sqlx::query!(
            r#"WITH RECURSIVE chain(start_id, profile_id, parent_id) AS (
                   SELECT element_id, study_profile_id, parent_id
                   FROM meta WHERE element_id IN (SELECT value FROM json_each($1))
                   UNION ALL
                   SELECT chain.start_id, parent.study_profile_id, parent.parent_id
                   FROM chain JOIN meta parent ON parent.element_id = chain.parent_id
                   WHERE chain.profile_id IS NULL
               )
               SELECT start_id AS "start_id!: uuid::fmt::Hyphenated",
                      profile_id AS "profile_id!: uuid::fmt::Hyphenated"
               FROM chain WHERE profile_id IS NOT NULL"#,
            ids
        )
        .fetch_all(&mut *tx)
        .await?;
        Ok(rows
            .into_iter()
            .map(|row| (row.start_id.into_uuid(), row.profile_id.into_uuid()))
            .collect())
    }

    async fn filter_live(&self, ids: &[ElementId]) -> Result<Vec<ElementId>, RepositoryError> {
        let ids = ids_json(ids.iter().map(|id| id.id()));
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let rows = sqlx::query!(
            r#"SELECT element_id as "element_id: uuid::fmt::Hyphenated", element_type
               FROM meta
               WHERE element_id IN (SELECT value FROM json_each($1)) AND trashed_at IS NULL"#,
            ids
        )
        .fetch_all(&mut *tx)
        .await?;
        Ok(rows
            .into_iter()
            .map(|row| (row.element_id.into_uuid(), row.element_type).into_element_id())
            .collect())
    }

    async fn filter_active_by_priority(
        &self,
        ids: &[ElementId],
    ) -> Result<Vec<ElementId>, RepositoryError> {
        let ids = ids_json(ids.iter().map(|id| id.id()));
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let rows = sqlx::query!(
            r#"SELECT m.element_id as "element_id: uuid::fmt::Hyphenated", m.element_type
               FROM meta m
               LEFT JOIN learning_asset_reviews lar ON lar.element_id = m.element_id
               WHERE m.element_id IN (SELECT value FROM json_each($1))
                 AND m.trashed_at IS NULL
                 AND m.suspended = 0
                 AND m.element_type != 'folder'
                 AND lar.finished_at IS NULL
               ORDER BY m.priority"#,
            ids
        )
        .fetch_all(&mut *tx)
        .await?;
        Ok(rows
            .into_iter()
            .map(|row| (row.element_id.into_uuid(), row.element_type).into_element_id())
            .collect())
    }

    async fn unsuspend_finished(&self) -> Result<u64, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let result = sqlx::query!(
            r#"UPDATE meta SET suspended = 0
               WHERE suspended = 1 AND element_id IN (
                   SELECT element_id FROM learning_asset_reviews WHERE finished_at IS NOT NULL
               )"#
        )
        .execute(&mut *tx)
        .await?;
        Ok(result.rows_affected())
    }

    async fn find_ids_without_content(&self) -> Result<Vec<String>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let ids = sqlx::query_scalar(
            "SELECT element_id FROM meta
             WHERE (element_type = 'folder' AND element_id NOT IN (SELECT id FROM folders))
                OR (element_type = 'learning_asset' AND element_id NOT IN (SELECT id FROM learning_assets))
                OR (element_type = 'extract' AND element_id NOT IN (SELECT id FROM extracts))
                OR (element_type = 'card' AND element_id NOT IN (SELECT id FROM cards))",
        )
        .fetch_all(tx.as_mut())
        .await?;
        Ok(ids)
    }

    async fn set_bibliographical_source(
        &self,
        id: ElementId,
        bibliographical_source_id: Option<Uuid>,
    ) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"UPDATE meta SET bibliographical_source_id = $1 WHERE element_id = $2"#,
            bibliographical_source_id.map(|id| id.hyphenated()),
            uuid
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn set_derived_from(
        &self,
        id: ElementId,
        derived_from: Option<ElementId>,
    ) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let derived_from_id = derived_from.map(|d| d.id().hyphenated());
        let derived_from_type = derived_from.map(|d| d.element_name());
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"UPDATE meta SET derived_from_id = $1, derived_from_type = $2 WHERE element_id = $3"#,
            derived_from_id,
            derived_from_type,
            uuid
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn count_by_bibliographical_source(
        &self,
        bibliographical_source_id: Uuid,
    ) -> Result<i64, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row = sqlx::query!(
            r#"SELECT COUNT(*) as "count: i64" FROM meta WHERE bibliographical_source_id = $1 AND trashed_at IS NULL"#,
            bibliographical_source_id.hyphenated()
        )
        .fetch_one(&mut *tx)
        .await?;
        Ok(row.count)
    }

    async fn move_to(
        &self,
        id: ElementId,
        new_parent: Option<ElementId>,
        new_position: FractionalIndex,
    ) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"UPDATE meta SET parent_id = $1, parent_type = $2, position = $3 WHERE element_id = $4"#,
            new_parent.map(|p| p.id().hyphenated()),
            new_parent.map(|p| p.element_name()),
            new_position.as_bytes(),
            uuid
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn get_last_position(
        &self,
        parent: Option<ElementId>,
    ) -> Result<Option<FractionalIndex>, RepositoryError> {
        let parent_id = parent.map(|p| p.id().hyphenated());
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row = sqlx::query!(
            r#"SELECT position as "position: Vec<u8>" FROM meta WHERE parent_id IS $1 AND trashed_at IS NULL ORDER BY position DESC LIMIT 1"#,
            parent_id
        )
        .fetch_optional(&mut *tx)
        .await?;
        Ok(row.map(|r| FractionalIndex::from_bytes(r.position).expect("Invalid fractional index")))
    }

    async fn get_previous_sibling(&self, meta: &Meta) -> Result<Option<Meta>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            MetaRow,
            r#"SELECT
                element_id as "element_id: _",
                element_type,
                name,
                position as "position: _",
                priority as "priority: _",
                parent_id as "parent_id: _",
                parent_type,
                derived_from_id as "derived_from_id: _",
                derived_from_type,
                study_profile_id as "study_profile_id: _",
                bibliographical_source_id as "bibliographical_source_id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name_source,
                suspended as "suspended: bool"
            FROM meta
            WHERE parent_id IS $1 AND position < $2 AND trashed_at IS NULL
            ORDER BY position DESC
            LIMIT 1"#,
            meta.parent.map(|m| m.id().hyphenated()),
            meta.position.as_bytes()
        )
        .fetch_optional(&mut *tx)
        .await?;

        Ok(row.map(|r| r.into()))
    }

    async fn get_next_sibling(&self, meta: &Meta) -> Result<Option<Meta>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            MetaRow,
            r#"SELECT
                element_id as "element_id: _",
                element_type,
                name,
                position as "position: _",
                priority as "priority: _",
                parent_id as "parent_id: _",
                parent_type,
                derived_from_id as "derived_from_id: _",
                derived_from_type,
                study_profile_id as "study_profile_id: _",
                bibliographical_source_id as "bibliographical_source_id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name_source,
                suspended as "suspended: bool"
            FROM meta
            WHERE parent_id IS $1 AND position > $2 AND trashed_at IS NULL
            ORDER BY position
            LIMIT 1"#,
            meta.parent.map(|m| m.id().hyphenated()),
            meta.position.as_bytes()
        )
        .fetch_optional(&mut *tx)
        .await?;

        Ok(row.map(|r| r.into()))
    }

    async fn get_tree_entries(&self) -> Result<Vec<TreeEntry>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let rows = sqlx::query_scalar!(
            r#"SELECT json_group_array(json_array(
                element_id, element_type, name, lower(hex(position)), parent_id, parent_type
            )) as "rows!: String"
            FROM meta
            WHERE trashed_at IS NULL"#
        )
        .fetch_one(&mut *tx)
        .await?;
        let rows: Vec<TreeEntryRow> = parse_json_rows(&rows)?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn get_children_ordered(
        &self,
        parent: Option<ElementId>,
    ) -> Result<Vec<Meta>, RepositoryError> {
        let parent_id = parent.map(|p| p.id().hyphenated());
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let rows = sqlx::query_as!(
            MetaRow,
            r#"SELECT
                element_id as "element_id: _",
                element_type,
                name,
                position as "position: _",
                priority as "priority: _",
                parent_id as "parent_id: _",
                parent_type,
                derived_from_id as "derived_from_id: _",
                derived_from_type,
                study_profile_id as "study_profile_id: _",
                bibliographical_source_id as "bibliographical_source_id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name_source,
                suspended as "suspended: bool"
            FROM meta
            WHERE parent_id IS $1 AND trashed_at IS NULL
            ORDER BY position"#,
            parent_id
        )
        .fetch_all(&mut *tx)
        .await?;
        Ok(rows.into_iter().map(|r| r.into()).collect())
    }

    async fn set_priority(
        &self,
        id: ElementId,
        new_priority: FractionalIndex,
    ) -> Result<(), RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        sqlx::query!(
            r#"UPDATE meta SET priority = $1 WHERE element_id = $2"#,
            new_priority.as_bytes(),
            uuid
        )
        .execute(&mut *tx)
        .await?;
        Ok(())
    }

    async fn get_priority_before(
        &self,
        priority: &FractionalIndex,
    ) -> Result<Option<FractionalIndex>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row = sqlx::query!(
            r#"SELECT priority as "priority: Vec<u8>" FROM meta
            WHERE priority < $1 AND trashed_at IS NULL
            ORDER BY priority DESC
            LIMIT 1"#,
            priority.as_bytes()
        )
        .fetch_optional(&mut *tx)
        .await?;
        Ok(row.map(|r| FractionalIndex::from_bytes(r.priority).expect("Invalid fractional index")))
    }

    async fn get_priority_after(
        &self,
        priority: &FractionalIndex,
    ) -> Result<Option<FractionalIndex>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row = sqlx::query!(
            r#"SELECT priority as "priority: Vec<u8>" FROM meta
            WHERE priority > $1 AND trashed_at IS NULL
            ORDER BY priority ASC
            LIMIT 1"#,
            priority.as_bytes()
        )
        .fetch_optional(&mut *tx)
        .await?;
        Ok(row.map(|r| FractionalIndex::from_bytes(r.priority).expect("Invalid fractional index")))
    }

    async fn priority_is_taken(&self, priority: &FractionalIndex) -> Result<bool, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row = sqlx::query!(
            r#"SELECT EXISTS(
                SELECT 1 FROM meta WHERE priority = $1 AND trashed_at IS NULL
            ) as "priority_is_taken: bool""#,
            priority.as_bytes()
        )
        .fetch_one(&mut *tx)
        .await?;
        Ok(row.priority_is_taken)
    }

    async fn get_all_ordered_by_priority(&self) -> Result<Vec<Meta>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let rows = sqlx::query_as!(
            MetaRow,
            r#"SELECT
                element_id as "element_id: _",
                element_type,
                name,
                position as "position: _",
                priority as "priority: _",
                parent_id as "parent_id: _",
                parent_type,
                derived_from_id as "derived_from_id: _",
                derived_from_type,
                study_profile_id as "study_profile_id: _",
                bibliographical_source_id as "bibliographical_source_id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name_source,
                suspended as "suspended: bool"
            FROM meta
            WHERE trashed_at IS NULL
            ORDER BY priority"#
        )
        .fetch_all(&mut *tx)
        .await?;
        Ok(rows.into_iter().map(|r| r.into()).collect())
    }

    async fn get_ids_ordered_by_priority(&self) -> Result<Vec<ElementId>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        // Sorted in the subquery, as an ORDER BY inside the aggregate takes twice as long.
        let rows = sqlx::query_scalar!(
            r#"SELECT json_group_array(json_array(element_id, element_type)) as "rows!: String"
               FROM (
                   SELECT element_id, element_type
                   FROM meta
                   WHERE trashed_at IS NULL
                   ORDER BY priority
               )"#
        )
        .fetch_one(&mut *tx)
        .await?;
        let rows: Vec<(Uuid, String)> = parse_json_rows(&rows)?;
        Ok(rows
            .into_iter()
            .map(IntoElementIdExt::into_element_id)
            .collect())
    }

    async fn get_priorities_ordered(&self) -> Result<Vec<Vec<u8>>, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let rows = sqlx::query!(
            r#"SELECT priority FROM meta
               WHERE trashed_at IS NULL
               ORDER BY priority"#
        )
        .fetch_all(&mut *tx)
        .await?;
        Ok(rows.into_iter().map(|row| row.priority).collect())
    }

    async fn get_at_priority_offset(
        &self,
        excluding: Option<ElementId>,
        offset: i64,
    ) -> Result<Option<Meta>, RepositoryError> {
        let uuid = excluding.map(|e| e.id().hyphenated().to_string());
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();

        let row = sqlx::query_as!(
            MetaRow,
            r#"SELECT
                element_id as "element_id: _",
                element_type,
                name,
                position as "position: _",
                priority as "priority: _",
                parent_id as "parent_id: _",
                parent_type,
                derived_from_id as "derived_from_id: _",
                derived_from_type,
                study_profile_id as "study_profile_id: _",
                bibliographical_source_id as "bibliographical_source_id: _",
                created_at as "created_at: _",
                modified_at as "modified_at: _",
                name_source,
                suspended as "suspended: bool"
            FROM meta
            WHERE (element_id != $1 OR $1 IS NULL) AND trashed_at IS NULL
            ORDER BY priority
            LIMIT 1 OFFSET $2"#,
            uuid,
            offset
        )
        .fetch_optional(&mut *tx)
        .await?;

        Ok(row.map(|r| r.into()))
    }

    async fn count_all(&self) -> Result<i64, RepositoryError> {
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row =
            sqlx::query!(r#"SELECT COUNT(*) as "count: i64" FROM meta WHERE trashed_at IS NULL"#)
                .fetch_one(&mut *tx)
                .await?;
        Ok(row.count)
    }

    async fn count_with_lower_priority(&self, id: ElementId) -> Result<i64, RepositoryError> {
        let uuid = id.id().hyphenated();
        let mut tx = self.tx.lock().await;
        let tx = tx.as_mut();
        let row = sqlx::query!(
            r#"SELECT COUNT(*) as "count: i64" FROM meta
            WHERE trashed_at IS NULL
              AND priority < (SELECT priority FROM meta WHERE element_id = $1)"#,
            uuid
        )
        .fetch_one(&mut *tx)
        .await?;
        Ok(row.count)
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use injector::{injector::Injector, register_scope};

    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn MetaRepository, SqliteMetaRepository);
        injector
    }

    #[tokio::test]
    async fn find_ids_without_content_extract_row_missing_returns_only_that_element() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let tx = scope.resolve::<DbTransaction>().await;
        let repository = scope.resolve::<dyn MetaRepository>().await;
        {
            let mut guard = tx.lock().await;
            for id in ["with-content", "without-content"] {
                sqlx::query(
                    "INSERT INTO meta(element_id, element_type, name, position, priority)
                     VALUES (?1, 'extract', 'name', x'80', x'80')",
                )
                .bind(id)
                .execute(guard.as_mut())
                .await
                .unwrap();
            }
            sqlx::query("INSERT INTO extracts(id, content) VALUES ('with-content', '{}')")
                .execute(guard.as_mut())
                .await
                .unwrap();
        }

        // Act

        let actual = repository.find_ids_without_content().await.unwrap();

        // Assert

        assert_eq!(vec!["without-content".to_string()], actual);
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

    fn automatic_meta(id: ElementId) -> Meta {
        Meta {
            name_source: NameSource::Automatic,
            ..make_meta(id)
        }
    }

    #[tokio::test]
    async fn get_ids_ordered_by_priority_elements_out_of_order_returns_them_by_priority() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let first = ElementId::Card(Uuid::new_v4());
        let second = ElementId::Folder(Uuid::new_v4());
        let first_priority = FractionalIndex::default();
        let next_priority = FractionalIndex::new_after(&first_priority);
        repo.create_meta(&Meta {
            priority: next_priority,
            ..make_meta(second)
        })
        .await
        .unwrap();
        repo.create_meta(&Meta {
            priority: first_priority,
            ..make_meta(first)
        })
        .await
        .unwrap();

        // Act

        let ids = repo.get_ids_ordered_by_priority().await.unwrap();

        // Assert

        assert_eq!(vec![first, second], ids);
    }

    #[tokio::test]
    async fn get_priorities_ordered_elements_out_of_order_returns_them_ascending() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let first_priority = FractionalIndex::default();
        let next_priority = FractionalIndex::new_after(&first_priority);
        repo.create_meta(&Meta {
            priority: next_priority.clone(),
            ..make_meta(ElementId::Folder(Uuid::new_v4()))
        })
        .await
        .unwrap();
        repo.create_meta(&Meta {
            priority: first_priority.clone(),
            ..make_meta(ElementId::Card(Uuid::new_v4()))
        })
        .await
        .unwrap();

        // Act

        let priorities = repo.get_priorities_ordered().await.unwrap();

        // Assert

        assert_eq!(
            vec![
                first_priority.as_bytes().to_vec(),
                next_priority.as_bytes().to_vec()
            ],
            priorities
        );
    }

    #[tokio::test]
    async fn set_derived_from_some_element_stores_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Extract(Uuid::new_v4());
        let source = ElementId::LearningAsset(Uuid::new_v4());
        repo.create_meta(&make_meta(id)).await.unwrap();
        repo.create_meta(&make_meta(source)).await.unwrap();

        // Act

        repo.set_derived_from(id, Some(source)).await.unwrap();

        // Assert

        let meta = repo.get_by_id(id.id()).await.unwrap();
        assert_eq!(Some(source), meta.derived_from);
    }

    #[tokio::test]
    async fn set_derived_from_none_clears_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Extract(Uuid::new_v4());
        let source = ElementId::LearningAsset(Uuid::new_v4());
        repo.create_meta(&make_meta(source)).await.unwrap();
        repo.create_meta(&Meta {
            derived_from: Some(source),
            ..make_meta(id)
        })
        .await
        .unwrap();

        // Act

        repo.set_derived_from(id, None).await.unwrap();

        // Assert

        let meta = repo.get_by_id(id.id()).await.unwrap();
        assert_eq!(None, meta.derived_from);
    }

    #[tokio::test]
    async fn rename_automatically_automatic_name_renames_it() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Extract(Uuid::new_v4());
        repo.create_meta(&automatic_meta(id)).await.unwrap();

        // Act

        let renamed = repo.rename_automatically(id, "from content").await.unwrap();

        // Assert

        assert!(renamed);
        assert_eq!("from content", repo.get_name(id).await.unwrap());
    }

    #[tokio::test]
    async fn rename_automatically_same_name_returns_false() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Extract(Uuid::new_v4());
        repo.create_meta(&automatic_meta(id)).await.unwrap();

        // Act

        let renamed = repo.rename_automatically(id, "test").await.unwrap();

        // Assert

        assert!(!renamed);
    }

    #[tokio::test]
    async fn rename_automatically_after_user_rename_keeps_user_name() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Extract(Uuid::new_v4());
        repo.create_meta(&automatic_meta(id)).await.unwrap();
        repo.rename(id, "chosen".into()).await.unwrap();

        // Act

        let renamed = repo.rename_automatically(id, "from content").await.unwrap();

        // Assert

        assert!(!renamed);
        let meta = repo.get_by_id(id.id()).await.unwrap();
        assert_eq!("chosen", meta.name);
        assert_eq!(NameSource::Manual, meta.name_source);
    }

    #[tokio::test]
    async fn get_by_id_automatic_name_returns_its_name_source() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Card(Uuid::new_v4());
        repo.create_meta(&automatic_meta(id)).await.unwrap();

        // Act

        let actual = repo.get_by_id(id.id()).await.unwrap();

        // Assert

        assert_eq!(NameSource::Automatic, actual.name_source);
    }

    #[tokio::test]
    async fn get_name_existing_element_returns_its_name() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Folder(Uuid::new_v4());
        repo.create_meta(&make_meta(id)).await.unwrap();

        // Act

        let actual = repo.get_name(id).await.unwrap();

        // Assert

        assert_eq!("test", actual);
    }

    #[tokio::test]
    async fn add_tags_element_with_existing_tags_merges_new_ones_in() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Folder(Uuid::new_v4());
        repo.create_meta(&make_meta(id)).await.unwrap();
        repo.update_tags(id, vec!["philosophy".into()])
            .await
            .unwrap();

        // Act

        repo.add_tags(id, vec!["history".into(), "philosophy".into()])
            .await
            .unwrap();
        let tags: Vec<String> = repo
            .get_tags(id)
            .await
            .unwrap()
            .into_iter()
            .map(|t| t.name)
            .collect();

        // Assert

        assert_eq!(vec!["philosophy".to_string(), "history".to_string()], tags);
    }

    async fn tag_two_elements(repo: &Arc<dyn MetaRepository>, first: &[&str], second: &[&str]) {
        for tags in [first, second] {
            let id = ElementId::Folder(Uuid::new_v4());
            repo.create_meta(&make_meta(id)).await.unwrap();
            let tags = tags.iter().map(|t| t.to_string()).collect();
            repo.update_tags(id, tags).await.unwrap();
        }
    }

    #[tokio::test]
    async fn search_tags_empty_query_orders_most_used_first() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        tag_two_elements(&repo, &["history", "philosophy"], &["philosophy", "Art"]).await;

        // Act

        let actual = repo.search_tags("", 10).await.unwrap();

        // Assert

        assert_eq!(vec!["philosophy", "Art", "history"], actual);
    }

    #[tokio::test]
    async fn search_tags_query_ranks_exact_then_prefix_then_containing() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        tag_two_elements(
            &repo,
            &["prehistory", "histology"],
            &["prehistory", "History", "art"],
        )
        .await;

        // Act

        let actual = repo.search_tags(" HIST", 10).await.unwrap();

        // Assert

        assert_eq!(vec!["histology", "History", "prehistory"], actual);
    }

    #[tokio::test]
    async fn search_tags_more_matches_than_limit_returns_only_limit() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        tag_two_elements(&repo, &["a1", "a2"], &["a3"]).await;

        // Act

        let actual = repo.search_tags("a", 2).await.unwrap();

        // Assert

        assert_eq!(2, actual.len());
    }

    #[tokio::test]
    async fn remove_tags_existing_tag_removes_only_that_tag() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let id = ElementId::Folder(Uuid::new_v4());
        repo.create_meta(&make_meta(id)).await.unwrap();
        repo.update_tags(id, vec!["philosophy".into(), "history".into()])
            .await
            .unwrap();

        // Act

        repo.remove_tags(id, vec!["philosophy".into()])
            .await
            .unwrap();
        let tags: Vec<String> = repo
            .get_tags(id)
            .await
            .unwrap()
            .into_iter()
            .map(|t| t.name)
            .collect();

        // Assert

        assert_eq!(vec!["history".to_string()], tags);
    }

    #[tokio::test]
    async fn get_tag_names_of_several_elements_returns_each_ones_tags_in_order() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let repo = scope.resolve::<dyn MetaRepository>().await;
        let tagged = ElementId::Folder(Uuid::new_v4());
        let untagged = ElementId::Folder(Uuid::new_v4());
        let other = ElementId::Folder(Uuid::new_v4());
        for id in [tagged, untagged, other] {
            repo.create_meta(&make_meta(id)).await.unwrap();
        }
        repo.update_tags(tagged, vec!["philosophy".into(), "history".into()])
            .await
            .unwrap();
        repo.update_tags(other, vec!["art".into()]).await.unwrap();

        // Act

        let actual = repo
            .get_tag_names_of(&[tagged.id(), untagged.id()])
            .await
            .unwrap();

        // Assert

        let expected = HashMap::from([(
            tagged.id(),
            vec!["philosophy".to_string(), "history".to_string()],
        )]);
        assert_eq!(expected, actual);
    }
}
