use serde::{Deserialize, Serialize};

use crate::ai_integration::services::element_reader::ElementReader;
use crate::common::repository_error::RepositoryError;
use crate::elements::value_objects::element_id::ElementId;
use crate::search::entities::content_search_results::ContentMatch;

/// A search's match in an element, with some of the text on each side, and where to read on from it.
#[derive(Deserialize, Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocatedMatch {
    pub before: String,
    pub text: String,
    pub after: String,
    /// The block it's in, and how much of that to skip when it's too long for one read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub block: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub offset: Option<u32>,
}

impl LocatedMatch {
    pub async fn locate(
        element_reader: &dyn ElementReader,
        element_id: ElementId,
        matches: Vec<ContentMatch>,
    ) -> Result<Vec<Self>, RepositoryError> {
        let places = element_reader.locate_matches(element_id, &matches).await?;
        Ok(matches
            .into_iter()
            .zip(places)
            .map(|(found, place)| Self {
                before: found.snippet.before,
                text: found.snippet.text,
                after: found.snippet.after,
                block: place.map(|place| place.block),
                offset: place.map(|place| place.offset).filter(|offset| *offset > 0),
            })
            .collect())
    }
}
