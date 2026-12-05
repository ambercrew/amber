use std::collections::HashSet;

/// Past this many rows a sync reports only that many changed, keeping the IPC payload small.
pub const MAX_REPORTED_ROWS: usize = 10_000;

/// One row a sync applied remote cells to: its table and `row_id`.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct ChangedRow {
    pub tbl: String,
    pub row_id: String,
}

/// The rows a sync applied remote cells to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SyncOutcome {
    /// `None` when more than `MAX_REPORTED_ROWS` changed.
    pub changed_rows: Option<HashSet<ChangedRow>>,
}

impl SyncOutcome {
    pub fn new() -> Self {
        Self {
            changed_rows: Some(HashSet::new()),
        }
    }

    pub fn record(&mut self, rows: impl IntoIterator<Item = ChangedRow>) {
        let Some(changed) = self.changed_rows.as_mut() else {
            return;
        };
        changed.extend(rows);
        if changed.len() > MAX_REPORTED_ROWS {
            self.changed_rows = None;
        }
    }
}

impl Default for SyncOutcome {
    fn default() -> Self {
        Self::new()
    }
}
