use async_trait::async_trait;

use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::saved_queries::value_objects::element_scope::ElementScope;
use crate::search::entities::content_search_results::{ContentSearchResults, ElementSearchResults};
use crate::search::utils::text_matches::SnippetWindow;

#[async_trait]
pub trait ContentSearchService: Send + Sync {
    /// Every match of `query` in live elements' content, as a substring anywhere in a word: only `scope`'s
    /// elements, if given, in its order. `None` when `is_superseded` turned true first, checked between batches.
    async fn search_content(
        &self,
        query: &str,
        case_sensitive: bool,
        scope: Option<ElementScope>,
        is_superseded: &(dyn Fn() -> bool + Send + Sync),
    ) -> Result<Option<ContentSearchResults>, RepositoryError>;

    /// The first `max_matches` matches of `query` in one element's content, without its name,
    /// each with `window` characters of its line around it.
    async fn search_element_content(
        &self,
        element_id: ElementId,
        query: &str,
        case_sensitive: bool,
        max_matches: usize,
        window: SnippetWindow,
    ) -> Result<ContentSearchResults, RepositoryError>;

    /// The first `max_elements` live elements matching `query`, those named after it first, each with its first
    /// `max_matches` matches, so one with many can't crowd out the rest. When none holds the query itself, those
    /// holding each of its words, with a match of each.
    async fn search_elements(
        &self,
        query: &str,
        max_elements: usize,
        max_matches: usize,
        window: SnippetWindow,
    ) -> Result<ElementSearchResults, RepositoryError>;

    /// Whether the element has stored text to search;
    async fn has_searchable_text(&self, element_id: ElementId) -> Result<bool, RepositoryError>;
}
