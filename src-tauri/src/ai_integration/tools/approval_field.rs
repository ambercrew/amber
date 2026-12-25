/// Marks a labelled text in an approval card, so the frontend draws them all alike; keep in sync with
/// `approvalField.ts`.
const APPROVAL_FIELD_TAG: &str = "approval-field";

/// `shown`, the Markdown of the text argument `name`, which the user can edit where it stands. `label` is what
/// the card view calls it.
pub fn approval_field(label: &str, name: &str, shown: &str) -> String {
    format!(
        r#"<{APPROVAL_FIELD_TAG} data-label="{label}" data-name="{name}">{shown}</{APPROVAL_FIELD_TAG}>"#
    )
}

/// Like `approval_field`, for a text that isn't one of the call's arguments, so it can't be edited.
pub fn approval_note(label: &str, shown: &str) -> String {
    format!(r#"<{APPROVAL_FIELD_TAG} data-label="{label}">{shown}</{APPROVAL_FIELD_TAG}>"#)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_field_text_wrapped_in_a_tag_with_its_label_and_argument() {
        // Arrange & Act

        let actual = approval_field("Front", "front", "Q");

        // Assert

        assert_eq!(
            r#"<approval-field data-label="Front" data-name="front">Q</approval-field>"#,
            actual
        );
    }
    #[test]
    fn approval_note_text_wrapped_in_a_tag_naming_no_argument() {
        // Arrange & Act

        let actual = approval_note("Extra", "Note");

        // Assert

        assert_eq!(
            r#"<approval-field data-label="Extra">Note</approval-field>"#,
            actual
        );
    }
}
