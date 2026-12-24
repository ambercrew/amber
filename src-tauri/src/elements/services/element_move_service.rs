use async_trait::async_trait;

use crate::elements::dto::move_element_dto::{
    MoveElementRequestDto, MoveElementResponseDto, MoveElementsBulkResponseDto,
};
use crate::elements::services::element_move_error::ElementMoveError;
use crate::elements::value_objects::element_id::ElementId;

#[async_trait]
pub trait ElementMoveService: Send + Sync {
    async fn move_element(
        &self,
        dto: MoveElementRequestDto,
    ) -> Result<MoveElementResponseDto, ElementMoveError>;

    /// Moves `element_ids` to the end of `target` (`None` for the top level), in that order. One inside
    /// another of them stays there, also when that one is refused, and one already in `target` keeps its place.
    async fn move_many(
        &self,
        element_ids: &[ElementId],
        target: Option<ElementId>,
    ) -> Result<MoveElementsBulkResponseDto, ElementMoveError>;
}
