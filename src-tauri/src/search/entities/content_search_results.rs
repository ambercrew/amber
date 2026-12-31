use crate::elements::value_objects::element_id::ElementId;
use crate::search::utils::text_matches::Snippet;
use crate::search::value_objects::content_part::ContentPart;
use crate::search::value_objects::search_sort::SearchSort;

/// A match in an element's content; `index` counts its matches the way find in page does.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContentMatch {
    pub index: u32,
    pub part: ContentPart,
    /// Like `index`, but within `part`.
    pub index_in_part: u32,
    pub snippet: Snippet,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ElementContentMatches {
    pub element_id: ElementId,
    pub name: String,
    pub matches: Vec<ContentMatch>,
}

/// Elements matching a query by content or name; `truncated` when there are more.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ElementSearchResults {
    /// One found by its name alone has no matches.
    pub elements: Vec<ElementContentMatches>,
    pub truncated: bool,
    /// Whether nothing holds the query itself, so these hold each of its words instead.
    pub by_words: bool,
}

/// Elements whose content matches a query; `truncated` when the match cap cut it short.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ContentSearchResults {
    pub elements: Vec<ElementContentMatches>,
    pub truncated: bool,
    /// The scope's order the elements are in; most recently modified first when `None`.
    pub sort: Option<SearchSort>,
}
