use std::sync::Arc;

use rig::tool::{Tool, ToolContext};
use schemars::schema_for;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;

use crate::ai_integration::services::element_reader::ElementReader;
use crate::ai_integration::tools::app_tool::AppTool;
use crate::ai_integration::tools::located_match::LocatedMatch;
use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::search::services::content_search_service::ContentSearchService;
use crate::search::utils::text_matches::SnippetWindow;

const DESCRIPTION: &str = "\
Finds text in the user's whole Amber library, ignoring case: the elements whose text or name holds the \
query, those named after it first, then the most recently modified. Each comes with its id, its name \
and its first matches, each with its `block`, to read on from there; there are none when only the name \
matches. When nothing holds the query itself, it returns those holding each of its words, and \
`matchedByWords` is true, so check they're really about it.

Use this when the user asks what they have on a subject, or wants something connected to what they've \
already studied, and link what you find; skip it when you can answer without it. PDFs are found by \
name only, and files uploaded to this chat aren't in it.";

/// Caps the elements one search adds to the context, whatever the model asks for.
pub const MAX_ELEMENTS: u32 = 10;
/// Enough to tell what an element says about the query; more would crowd out other elements.
pub const MATCHES_PER_ELEMENT: usize = 2;
const SNIPPET_WINDOW: SnippetWindow = SnippetWindow {
    before: 150,
    after: 150,
};

#[derive(Deserialize, Debug, Clone, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SearchLibraryArgs {
    #[schemars(
        description = "Text to find, ignoring case: a word, a short phrase or a few key words."
    )]
    pub query: String,
    #[schemars(description = "The maximum number of elements to return, usually 5; at most 10.")]
    pub max_elements: u32,
}

#[derive(Deserialize, Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchLibraryElement {
    pub element_id: ElementId,
    pub name: String,
    /// Its first matches, in reading order; none when only its name matches.
    pub matches: Vec<LocatedMatch>,
}

#[derive(Deserialize, Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchLibraryOutput {
    /// The most recently modified first.
    pub elements: Vec<SearchLibraryElement>,
    /// True when more elements match than were returned.
    pub truncated: bool,
    /// True when nothing holds the query itself, so these hold each of its words, apart.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub matched_by_words: bool,
}

#[derive(Error, Debug)]
pub enum SearchLibraryError {
    #[error("Failed to search the library")]
    Search(#[from] RepositoryError),
}

pub struct SearchLibrary {
    content_search_service: Arc<dyn ContentSearchService>,
    element_reader: Arc<dyn ElementReader>,
}

impl SearchLibrary {
    pub fn new(
        content_search_service: Arc<dyn ContentSearchService>,
        element_reader: Arc<dyn ElementReader>,
    ) -> Self {
        Self {
            content_search_service,
            element_reader,
        }
    }
}

impl Tool for SearchLibrary {
    const NAME: &'static str = "search_library";

    type Error = SearchLibraryError;
    type Args = SearchLibraryArgs;
    type Output = SearchLibraryOutput;

    fn description(&self) -> String {
        DESCRIPTION.to_string()
    }

    fn parameters(&self) -> Value {
        serde_json::to_value(schema_for!(SearchLibraryArgs)).unwrap()
    }

    async fn call(
        &self,
        _context: &mut ToolContext,
        args: Self::Args,
    ) -> Result<Self::Output, Self::Error> {
        let max_elements = args.max_elements.clamp(1, MAX_ELEMENTS) as usize;
        let found = self
            .content_search_service
            .search_elements(
                &args.query,
                max_elements,
                MATCHES_PER_ELEMENT,
                SNIPPET_WINDOW,
            )
            .await?;
        let mut elements = Vec::with_capacity(found.elements.len());
        for element in found.elements {
            let (reader, id) = (self.element_reader.as_ref(), element.element_id);
            elements.push(SearchLibraryElement {
                element_id: id,
                name: element.name,
                matches: LocatedMatch::locate(reader, id, element.matches).await?,
            });
        }

        Ok(SearchLibraryOutput {
            elements,
            truncated: found.truncated,
            matched_by_words: found.by_words,
        })
    }
}

impl AppTool for SearchLibrary {
    const REQUIRES_APPROVAL: bool = false;
}

#[cfg(test)]
mod tests {
    use crate::ai_integration::tools::search_open_element::tests::{
        create_extract, initialize_test_injector,
    };

    use super::*;

    #[tokio::test]
    async fn call_matches_in_several_elements_returned_each_with_its_first_matches() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let many = create_extract(&scope, "wall wall wall").await;
        let one = create_extract(&scope, "The cell wall is rigid").await;
        create_extract(&scope, "Unrelated").await;
        let tool = SearchLibrary::new(
            scope.resolve::<dyn ContentSearchService>().await,
            scope.resolve::<dyn ElementReader>().await,
        );

        // Act

        let actual = tool
            .call(
                &mut ToolContext::default(),
                SearchLibraryArgs {
                    query: "WALL".into(),
                    max_elements: 5,
                },
            )
            .await
            .unwrap();

        // Assert

        let find = |id| {
            actual
                .elements
                .iter()
                .find(|element| element.element_id == id)
                .unwrap()
        };
        assert_eq!((2, false), (actual.elements.len(), actual.truncated));
        assert_eq!(MATCHES_PER_ELEMENT, find(many).matches.len());
        let expected = SearchLibraryElement {
            element_id: one,
            name: "Extract".into(),
            matches: vec![LocatedMatch {
                before: "The cell ".into(),
                text: "wall".into(),
                after: " is rigid".into(),
                block: Some(0),
                offset: None,
            }],
        };
        assert_eq!(&expected, find(one));
    }

    #[tokio::test]
    async fn call_more_elements_than_the_cap_truncated_them() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        for _ in 0..=MAX_ELEMENTS {
            create_extract(&scope, "wall").await;
        }
        let tool = SearchLibrary::new(
            scope.resolve::<dyn ContentSearchService>().await,
            scope.resolve::<dyn ElementReader>().await,
        );

        // Act

        let actual = tool
            .call(
                &mut ToolContext::default(),
                SearchLibraryArgs {
                    query: "wall".into(),
                    max_elements: 1000,
                },
            )
            .await
            .unwrap();

        // Assert

        assert_eq!(
            (MAX_ELEMENTS as usize, true),
            (actual.elements.len(), actual.truncated)
        );
    }
}
