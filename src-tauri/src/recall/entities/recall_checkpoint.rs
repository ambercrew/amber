use crate::recall::value_objects::recall_checkpoint_status::RecallCheckpointStatus;
use crate::recall::value_objects::section_id::SectionId;

/// The recall box after one section of a learning asset, as the reader left it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecallCheckpoint {
    pub id: SectionId,
    pub status: RecallCheckpointStatus,
}
