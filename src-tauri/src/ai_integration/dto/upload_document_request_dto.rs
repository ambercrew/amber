use serde::Deserialize;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadDocumentRequestDto {
    pub chat_id: Uuid,
    pub file_name: String,
    /// The file itself rather than its path, as a phone gives a picked file no path.
    pub bytes_base64: String,
}
