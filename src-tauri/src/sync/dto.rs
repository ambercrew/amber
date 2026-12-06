use std::collections::BTreeMap;

use serde::Serialize;

use crate::sync::value_objects::sync_outcome::SyncOutcome;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResponseDto {
    /// Per table, the first primary key value of each row the sync changed (an element's id for its
    /// rows), or `None` when too many changed to list.
    pub changed_keys: Option<BTreeMap<String, Vec<String>>>,
}

impl From<SyncOutcome> for SyncResponseDto {
    fn from(outcome: SyncOutcome) -> Self {
        let changed_keys = outcome.changed_rows.map(|rows| {
            let mut keys: BTreeMap<String, Vec<String>> = BTreeMap::new();
            for row in rows {
                if let Some(key) = first_key(&row.row_id) {
                    keys.entry(row.tbl).or_default().push(key);
                }
            }
            for table_keys in keys.values_mut() {
                table_keys.sort_unstable();
                table_keys.dedup();
            }
            keys
        });
        Self { changed_keys }
    }
}

/// A `row_id` is a JSON array of the row's primary key values.
fn first_key(row_id: &str) -> Option<String> {
    let values: Vec<serde_json::Value> = serde_json::from_str(row_id).ok()?;
    match values.into_iter().next()? {
        serde_json::Value::String(key) => Some(key),
        other => Some(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;
    use crate::sync::value_objects::sync_outcome::ChangedRow;

    fn row(tbl: &str, row_id: &str) -> ChangedRow {
        ChangedRow {
            tbl: tbl.to_string(),
            row_id: row_id.to_string(),
        }
    }

    #[test]
    fn from_composite_and_single_keys_returns_distinct_first_keys_per_table() {
        // Arrange

        let outcome = SyncOutcome {
            changed_rows: Some(HashSet::from([
                row("meta", r#"["a"]"#),
                row("element_tags", r#"["a","tag"]"#),
                row("element_tags", r#"["a","other"]"#),
                row("meta", r#"[7]"#),
            ])),
        };

        // Act

        let actual = SyncResponseDto::from(outcome);

        // Assert

        assert_eq!(
            Some(BTreeMap::from([
                ("element_tags".to_string(), vec!["a".to_string()]),
                ("meta".to_string(), vec!["7".to_string(), "a".to_string()]),
            ])),
            actual.changed_keys
        );
    }

    #[test]
    fn from_too_many_rows_returns_none() {
        // Arrange

        let outcome = SyncOutcome { changed_rows: None };

        // Act

        let actual = SyncResponseDto::from(outcome);

        // Assert

        assert_eq!(None, actual.changed_keys);
    }
}
