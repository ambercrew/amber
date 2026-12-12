use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfHighlightsDto {
    pub highlights_json: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePdfHighlightsDto {
    pub learning_asset_id: Uuid,
    pub highlights_json: String,
    pub previous_highlights_json: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deserialize_legacy_update_accepts_missing_previous_highlights() {
        // Arrange

        let payload = serde_json::json!({
            "learningAssetId": Uuid::nil(),
            "highlightsJson": "[]"
        });

        // Act

        let request: UpdatePdfHighlightsDto = serde_json::from_value(payload).unwrap();

        // Assert

        assert!(request.previous_highlights_json.is_none());
    }
}
