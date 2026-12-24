/// Marks an argument in an approval card, for the frontend to edit it in place; keep in sync with
/// `approvalField.ts`.
const APPROVAL_FIELD_TAG: &str = "approval-field";

/// `shown`, the Markdown of the text argument `name`, which the user can edit where it stands.
pub fn approval_field(name: &str, shown: &str) -> String {
    format!(r#"<{APPROVAL_FIELD_TAG} data-name="{name}">{shown}</{APPROVAL_FIELD_TAG}>"#)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_field_text_wrapped_in_a_tag_naming_the_argument() {
        // Arrange & Act

        let actual = approval_field("front", "Q");

        // Assert

        assert_eq!(
            r#"<approval-field data-name="front">Q</approval-field>"#,
            actual
        );
    }
}
