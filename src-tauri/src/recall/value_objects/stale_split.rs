/// A split edited since its sections were placed, with how many edits it had when read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StaleSplit {
    pub seq: u32,
    pub edits: u32,
}
