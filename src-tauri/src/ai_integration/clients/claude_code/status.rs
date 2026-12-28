use serde::Deserialize;

use crate::ai_integration::clients::local_apps::error::LocalAppError;
use crate::ai_integration::clients::local_apps::local_app::LocalApp;
use crate::ai_integration::clients::local_apps::program::LocalProgram;
use crate::ai_integration::dto::local_app_status_dto::LocalAppStatusDto;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AuthStatus {
    logged_in: bool,
    subscription_type: Option<String>,
}

pub async fn status(program: &LocalProgram) -> Result<LocalAppStatusDto, LocalAppError> {
    let output = program.output(&["auth", "status", "--json"]).await?;
    read_status(&output.stdout)
}

fn read_status(output: &[u8]) -> Result<LocalAppStatusDto, LocalAppError> {
    let status: AuthStatus = serde_json::from_slice(output)
        .map_err(|_| LocalAppError::Unreadable(LocalApp::ClaudeCode))?;
    Ok(LocalAppStatusDto {
        is_installed: true,
        is_signed_in: status.logged_in,
        plan: status.subscription_type,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn read_status_signed_out_returns_installed_but_not_signed_in() {
        // Arrange

        let output = br#"{"loggedIn": false, "authMethod": "none"}"#;

        // Act

        let actual = read_status(output).unwrap();

        // Assert

        assert!(actual.is_installed);
        assert!(!actual.is_signed_in);
        assert_eq!(None, actual.plan);
    }
}
