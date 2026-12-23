use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedQueryRenameRequestDto {
    pub name: String,
}
