use std::collections::HashMap;

use async_trait::async_trait;
use fractional_index::FractionalIndex;
#[cfg(test)]
use mockall::automock;
use uuid::Uuid;

use crate::common::repository_error::RepositoryError;
use crate::elements::entities::tag::Tag;
use crate::elements::value_objects::element_id::ElementId;
use crate::elements::value_objects::meta::Meta;
use crate::elements::value_objects::name_source::NameSource;
use crate::elements::value_objects::tree_entry::TreeEntry;

#[async_trait]
#[cfg_attr(test, automock)]
pub trait MetaRepository: Send + Sync {
    async fn create_meta(&self, meta: &Meta) -> Result<(), RepositoryError>;

    async fn get_by_id(&self, id: Uuid) -> Result<Meta, RepositoryError>;

    async fn delete(&self, id: ElementId) -> Result<(), RepositoryError>;
    async fn get_tags(&self, id: ElementId) -> Result<Vec<Tag>, RepositoryError>;
    /// Each element's tag names in their order, in one query; elements without tags are left out.
    async fn get_tag_names_of(
        &self,
        ids: &[Uuid],
    ) -> Result<std::collections::HashMap<Uuid, Vec<String>>, RepositoryError>;
    async fn update_tags(&self, id: ElementId, tags: Vec<String>) -> Result<(), RepositoryError>;

    /// Up to `limit` tags in use containing `query` (case-insensitive), for autocompleting tag
    /// inputs: an exact match first, then ones starting with it, then the rest, most used first.
    async fn search_tags(&self, query: &str, limit: u32) -> Result<Vec<String>, RepositoryError>;

    /// Adds `tags` to the element's existing tags, ignoring ones already present.
    async fn add_tags(&self, id: ElementId, tags: Vec<String>) -> Result<(), RepositoryError>;

    /// Removes `tags` from the element's existing tags, ignoring ones not present.
    async fn remove_tags(&self, id: ElementId, tags: Vec<String>) -> Result<(), RepositoryError>;
    /// A rename by the user, so the name becomes `NameSource::Manual`.
    async fn rename(&self, id: ElementId, new_name: String) -> Result<(), RepositoryError>;

    /// Switches how the element's name is chosen, leaving the name itself as it is.
    async fn set_name_source(
        &self,
        id: ElementId,
        name_source: NameSource,
    ) -> Result<(), RepositoryError>;

    /// Renames the element only while its name is `NameSource::Automatic`, returning whether it changed.
    async fn rename_automatically(
        &self,
        id: ElementId,
        new_name: &str,
    ) -> Result<bool, RepositoryError>;
    /// Whether the element has both its meta and its content row.
    async fn exists(&self, id: ElementId) -> Result<bool, RepositoryError>;

    async fn get_name(&self, id: ElementId) -> Result<String, RepositoryError>;

    /// Sets or clears (`None`) the element's own study profile. `None` makes
    /// the element inherit from its parent chain.
    async fn set_study_profile(
        &self,
        id: ElementId,
        study_profile_id: Option<Uuid>,
    ) -> Result<(), RepositoryError>;

    /// Suspends or unsuspends the element, returning whether its flag changed.
    async fn set_suspended(&self, id: ElementId, suspended: bool) -> Result<bool, RepositoryError>;

    /// Bulk [`Self::set_suspended`] over live (untrashed) elements, returning the ids whose flag changed.
    async fn set_suspended_many(
        &self,
        ids: &[ElementId],
        suspended: bool,
    ) -> Result<Vec<ElementId>, RepositoryError>;

    /// Each of `ids` with a `study_profile_id` on itself or an ancestor, mapped to the nearest one's.
    async fn get_assigned_profile_ids(
        &self,
        ids: &[Uuid],
    ) -> Result<HashMap<Uuid, Uuid>, RepositoryError>;

    /// The subset of `ids` that exist and aren't trashed.
    async fn filter_live(&self, ids: &[ElementId]) -> Result<Vec<ElementId>, RepositoryError>;

    /// The active ones among `ids` (see `ElementStatus`), which folders never are, highest priority first.
    async fn filter_active_by_priority(
        &self,
        ids: &[ElementId],
    ) -> Result<Vec<ElementId>, RepositoryError>;

    /// Unsuspends every finished element, returning how many it changed (finished wins, see `ElementStatus`).
    async fn unsuspend_finished(&self) -> Result<u64, RepositoryError>;

    /// Ids of the elements with a `meta` row but no row in their element table.
    async fn find_ids_without_content(&self) -> Result<Vec<String>, RepositoryError>;

    /// Sets or clears (`None`) the bibliographical source of the element's registry entry.
    async fn set_bibliographical_source(
        &self,
        id: ElementId,
        bibliographical_source_id: Option<Uuid>,
    ) -> Result<(), RepositoryError>;

    /// Number of elements currently pointing at the given bibliographical source.
    async fn count_by_bibliographical_source(
        &self,
        bibliographical_source_id: Uuid,
    ) -> Result<i64, RepositoryError>;

    /// Sets or clears (`None`) the element's `derived_from` lineage.
    async fn set_derived_from(
        &self,
        id: ElementId,
        derived_from: Option<ElementId>,
    ) -> Result<(), RepositoryError>;

    /// Every element outside the trash, as the tree shows it.
    async fn get_tree_entries(&self) -> Result<Vec<TreeEntry>, RepositoryError>;

    /// Changes the parent and position of the given element.
    async fn move_to(
        &self,
        id: ElementId,
        new_parent: Option<ElementId>,
        new_position: FractionalIndex,
    ) -> Result<(), RepositoryError>;

    /// Returns the highest position among all elements with the given parent,
    /// or None if there are no such elements.
    async fn get_last_position(
        &self,
        parent: Option<ElementId>,
    ) -> Result<Option<FractionalIndex>, RepositoryError>;

    /// Return the previous sibling with same parent but less position.
    async fn get_previous_sibling(&self, meta: &Meta) -> Result<Option<Meta>, RepositoryError>;

    /// Return the next sibling with same parent but bigger position.
    async fn get_next_sibling(&self, meta: &Meta) -> Result<Option<Meta>, RepositoryError>;

    /// Return all elements with the given parent, ordered by position ascending.
    async fn get_children_ordered(
        &self,
        parent: Option<ElementId>,
    ) -> Result<Vec<Meta>, RepositoryError>;

    /// Sets the element's priority (global queue ordering, independent of `position`).
    async fn set_priority(
        &self,
        id: ElementId,
        new_priority: FractionalIndex,
    ) -> Result<(), RepositoryError>;

    /// Priority of the live element immediately below (ranked just ahead of)
    /// the given priority value, or `None` if nothing ranks ahead of it.
    async fn get_priority_before(
        &self,
        priority: &FractionalIndex,
    ) -> Result<Option<FractionalIndex>, RepositoryError>;

    /// Priority of the live element immediately above (ranked just behind)
    /// the given priority value, or `None` if nothing ranks behind it.
    async fn get_priority_after(
        &self,
        priority: &FractionalIndex,
    ) -> Result<Option<FractionalIndex>, RepositoryError>;

    /// Whether a live element already has exactly this priority.
    async fn priority_is_taken(&self, priority: &FractionalIndex) -> Result<bool, RepositoryError>;

    /// All elements, ordered by priority ascending (front of queue first).
    async fn get_all_ordered_by_priority(&self) -> Result<Vec<Meta>, RepositoryError>;

    /// Same order as `get_all_ordered_by_priority`, without loading each element's meta.
    async fn get_ids_ordered_by_priority(&self) -> Result<Vec<ElementId>, RepositoryError>;

    /// Every live element's priority bytes, ascending; read from the index alone, so it's cheap.
    async fn get_priorities_ordered(&self) -> Result<Vec<Vec<u8>>, RepositoryError>;

    /// The element at the zero-based `offset` in priority order, skipping `excluding` (`None` for one not
    /// created yet), or `None` past the end.
    async fn get_at_priority_offset(
        &self,
        excluding: Option<ElementId>,
        offset: i64,
    ) -> Result<Option<Meta>, RepositoryError>;

    /// Total number of elements in the priority queue.
    async fn count_all(&self) -> Result<i64, RepositoryError>;

    /// Number of elements with a strictly lower priority value (i.e. ranked ahead) than this one.
    async fn count_with_lower_priority(&self, id: ElementId) -> Result<i64, RepositoryError>;
}
