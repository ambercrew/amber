use std::collections::{HashMap, HashSet};

use serde_json::Value;

fn annotation_id(item: &Value) -> Option<&str> {
    item.get("annotation")?.get("id")?.as_str()
}

/// Applies only the caller's changes, retaining source regions saved by other requests.
pub fn merge_pdf_highlights(
    stored: &str,
    previous: &str,
    updated: &str,
) -> Result<String, serde_json::Error> {
    let mut stored: Vec<Value> = serde_json::from_str(stored)?;
    let previous: Vec<Value> = serde_json::from_str(previous)?;
    let updated: Vec<Value> = serde_json::from_str(updated)?;
    let previous_by_id: HashMap<_, _> = previous
        .iter()
        .filter_map(|item| annotation_id(item).map(|id| (id, item)))
        .collect();
    let updated_by_id: HashMap<_, _> = updated
        .iter()
        .filter_map(|item| annotation_id(item).map(|id| (id, item)))
        .collect();
    let changed: HashSet<_> = updated_by_id
        .iter()
        .filter(|(id, item)| previous_by_id.get(*id) != Some(*item))
        .map(|(id, _)| *id)
        .collect();
    stored.retain(|item| {
        annotation_id(item).is_none_or(|id| {
            !changed.contains(id)
                && (!previous_by_id.contains_key(id) || updated_by_id.contains_key(id))
        })
    });
    stored.extend(
        updated
            .iter()
            .filter(|item| annotation_id(item).is_some_and(|id| changed.contains(id)))
            .cloned(),
    );
    serde_json::to_string(&stored)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn region(id: &str) -> Value {
        json!({ "annotation": { "id": id } })
    }

    #[test]
    fn merge_pdf_highlights_stale_save_preserves_new_capture() {
        // Arrange
        let stored = json!([region("old"), region("capture")]).to_string();
        let previous = json!([region("old")]).to_string();
        let updated = json!([region("old"), region("selection")]).to_string();

        // Act
        let result = merge_pdf_highlights(&stored, &previous, &updated).unwrap();

        // Assert
        assert_eq!(
            json!([region("old"), region("capture"), region("selection")]),
            serde_json::from_str::<Value>(&result).unwrap()
        );
    }

    #[test]
    fn merge_pdf_highlights_removal_preserves_other_writers_and_unknown_items() {
        // Arrange
        let stored = json!([region("removed"), region("capture"), {"legacy": true}]).to_string();
        let previous = json!([region("removed")]).to_string();

        // Act
        let result = merge_pdf_highlights(&stored, &previous, "[]").unwrap();

        // Assert
        assert_eq!(
            json!([region("capture"), {"legacy": true}]),
            serde_json::from_str::<Value>(&result).unwrap()
        );
    }

    #[test]
    fn merge_pdf_highlights_already_saved_capture_is_not_duplicated() {
        // Arrange
        let stored = json!([region("capture")]).to_string();

        // Act
        let result = merge_pdf_highlights(&stored, "[]", &stored).unwrap();

        // Assert
        assert_eq!(stored, result);
    }

    #[test]
    fn merge_pdf_highlights_remote_removal_is_not_resurrected_by_unchanged_item() {
        // Arrange
        let previous = json!([region("removed")]).to_string();

        // Act
        let result = merge_pdf_highlights("[]", &previous, &previous).unwrap();

        // Assert
        assert_eq!("[]", result);
    }
}
