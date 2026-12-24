use std::sync::Arc;

use rig::tool::{Tool, ToolContext};
use schemars::schema_for;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;
use uuid::Uuid;

use crate::ai_integration::services::element_reader::{
    BlockOffset, ElementReader, ElementReaderError,
};
use crate::ai_integration::tools::app_tool::AppTool;
use crate::elements::value_objects::element_id::ElementId;

const DESCRIPTION: &str = "\
Reads the text of the element the user has open, or of another one of theirs whose id you were given, \
as Markdown. Use this when the answer needs more than a passage, as when the user asks you to \
summarise, explain or quiz them on what they're reading, or to see what surrounds something you found.

A long element comes in parts of whole blocks (paragraphs, headings, lists). `nextBlock` is where the \
next part starts, with `nextOffset` when that's inside a block too long for one part; both are absent \
at the end. Reading a long learning asset from its start also lists its headings, each with its block; \
`headingsLeftOut` is how many more it has, the lowest-level ones furthest in, when they don't all fit. \
Read the parts the question needs, not the whole of a long one, and say which part you answered from \
when you left some out. It can't read PDFs.";

#[derive(Deserialize, Debug, Clone, Default, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReadElementArgs {
    #[schemars(
        with = "Option<String>",
        description = "The id of the element to read, only the id without its type. Leave it out for the element the user has open."
    )]
    #[serde(default)]
    pub element_id: Option<Uuid>,
    #[schemars(
        description = "The block to start at, counted from 0, such as `nextBlock` to continue, or the `block` of a heading or of a search's match. Leave it out to start at the beginning."
    )]
    #[serde(default)]
    pub from_block: Option<u32>,
    #[schemars(
        description = "How many characters of `fromBlock` to skip: the `nextOffset` or `offset` given with that block, if any."
    )]
    #[serde(default)]
    pub from_offset: Option<u32>,
}

#[derive(Deserialize, Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadElementHeading {
    pub block: u32,
    pub level: u8,
    pub text: String,
}

#[derive(Deserialize, Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadElementOutput {
    pub element_id: ElementId,
    pub name: String,
    pub text: String,
    pub first_block: u32,
    /// Absent when the text reaches the end.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next_block: Option<u32>,
    /// How much of `next_block` is already read, when it's too long for one read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next_offset: Option<u32>,
    pub block_count: u32,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub headings: Vec<ReadElementHeading>,
    /// Absent when `headings` lists them all.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub headings_left_out: Option<u32>,
}

#[derive(Error, Debug)]
pub enum ReadElementError {
    #[error("The user has no element open, so give the id of the one to read")]
    NoElement,
    #[error(transparent)]
    Read(#[from] ElementReaderError),
}

pub struct ReadElement {
    element_reader: Arc<dyn ElementReader>,
    open_element: Option<ElementId>,
}

impl ReadElement {
    pub fn new(element_reader: Arc<dyn ElementReader>, open_element: Option<ElementId>) -> Self {
        Self {
            element_reader,
            open_element,
        }
    }
}

impl Tool for ReadElement {
    const NAME: &'static str = "read_element";

    type Error = ReadElementError;
    type Args = ReadElementArgs;
    type Output = ReadElementOutput;

    fn description(&self) -> String {
        DESCRIPTION.to_string()
    }

    fn parameters(&self) -> Value {
        serde_json::to_value(schema_for!(ReadElementArgs)).unwrap()
    }

    async fn call(
        &self,
        _context: &mut ToolContext,
        args: Self::Args,
    ) -> Result<Self::Output, Self::Error> {
        let id = args
            .element_id
            .or(self.open_element.map(|element| element.id()))
            .ok_or(ReadElementError::NoElement)?;
        let from = BlockOffset {
            block: args.from_block.unwrap_or_default(),
            offset: args.from_offset.unwrap_or_default(),
        };
        let read = self.element_reader.read(id, from).await?;
        Ok(ReadElementOutput {
            element_id: read.element_id,
            name: read.name,
            text: read.text,
            first_block: read.first_block,
            next_block: read.next.map(|next| next.block),
            next_offset: read
                .next
                .map(|next| next.offset)
                .filter(|offset| *offset > 0),
            block_count: read.block_count,
            headings: read
                .headings
                .into_iter()
                .map(|heading| ReadElementHeading {
                    block: heading.block,
                    level: heading.level,
                    text: heading.text,
                })
                .collect(),
            headings_left_out: Some(read.headings_left_out).filter(|count| *count > 0),
        })
    }
}

impl AppTool for ReadElement {
    const REQUIRES_APPROVAL: bool = false;
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use async_trait::async_trait;

    use crate::ai_integration::dto::stream_ai_request_dto::ViewedBlocks;
    use crate::ai_integration::services::element_reader::{ElementText, ReadingPlace};
    use crate::common::repository_error::RepositoryError;
    use crate::search::entities::content_search_results::ContentMatch;

    use super::*;

    /// Records what was asked for.
    #[derive(Default)]
    struct RecordingReader(Mutex<Vec<(Uuid, BlockOffset)>>);

    #[async_trait]
    impl ElementReader for RecordingReader {
        async fn get_reading_place(
            &self,
            _element_id: ElementId,
            _viewed_blocks: Option<ViewedBlocks>,
        ) -> Result<Option<ReadingPlace>, RepositoryError> {
            unimplemented!()
        }

        async fn locate_matches(
            &self,
            _element_id: ElementId,
            _matches: &[ContentMatch],
        ) -> Result<Vec<Option<BlockOffset>>, RepositoryError> {
            unimplemented!()
        }

        async fn read(
            &self,
            id: Uuid,
            from: BlockOffset,
        ) -> Result<ElementText, ElementReaderError> {
            self.0.lock().unwrap().push((id, from));
            Err(ElementReaderError::NoText)
        }
    }

    #[tokio::test]
    async fn call_arguments_given_or_left_out_read_the_right_element_and_place() {
        // Arrange

        let (open, other) = (Uuid::new_v4(), Uuid::new_v4());
        let reader = Arc::new(RecordingReader::default());
        let tool = ReadElement::new(reader.clone(), Some(ElementId::Extract(open)));
        let calls = [
            ReadElementArgs::default(),
            ReadElementArgs {
                element_id: Some(other),
                from_block: Some(7),
                from_offset: Some(3),
            },
        ];

        // Act

        for args in calls {
            let _ = tool.call(&mut ToolContext::default(), args).await;
        }

        // Assert

        let expected = vec![
            (open, BlockOffset::default()),
            (
                other,
                BlockOffset {
                    block: 7,
                    offset: 3,
                },
            ),
        ];
        assert_eq!(expected, *reader.0.lock().unwrap());
    }

    #[tokio::test]
    async fn call_no_id_and_nothing_open_returned_error() {
        // Arrange

        let tool = ReadElement::new(Arc::new(RecordingReader::default()), None);

        // Act

        let actual = tool
            .call(&mut ToolContext::default(), ReadElementArgs::default())
            .await;

        // Assert

        assert!(matches!(actual, Err(ReadElementError::NoElement)));
    }
}
