use uuid::Uuid;

use crate::recall::value_objects::section_key::SectionKey;

/// Identifies a section of a learning asset, which its saved start, checkpoint and attempts share.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct SectionId {
    pub learning_asset_id: Uuid,
    pub section_key: SectionKey,
}
