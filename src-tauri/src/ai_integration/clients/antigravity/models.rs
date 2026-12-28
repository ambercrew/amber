use crate::ai_integration::clients::local_apps::error::LocalAppError;
use crate::ai_integration::clients::local_apps::program::LocalProgram;
use crate::ai_integration::dto::local_app_status_dto::LocalAppStatusDto;
use crate::ai_integration::value_objects::ai_model::AiModel;

/// Stands for whichever model the user has picked in Antigravity.
pub const DEFAULT_MODEL: &str = "default";

pub async fn status(program: &LocalProgram) -> Result<LocalAppStatusDto, LocalAppError> {
    let output = program.output(&["login", "--status"]).await?;
    Ok(LocalAppStatusDto {
        is_installed: true,
        is_signed_in: output.status.success(),
        plan: None,
    })
}

pub async fn list_models(program: &LocalProgram) -> Result<Vec<AiModel>, LocalAppError> {
    let output = program.output(&["models"]).await?;
    Ok(read_models(&String::from_utf8_lossy(&output.stdout)))
}

/// The models are on lines of their own, as an id, a tab and a name.
fn read_models(output: &str) -> Vec<AiModel> {
    let default = AiModel {
        id: DEFAULT_MODEL.into(),
        name: "As set in Antigravity".into(),
    };
    let listed = output
        .lines()
        .filter_map(|line| line.split_once('\t'))
        .map(|(id, name)| AiModel {
            id: id.trim().into(),
            name: name.trim().into(),
        });
    std::iter::once(default).chain(listed).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn read_models_after_a_progress_line_returns_the_default_and_those_listed() {
        // Arrange

        let output = "Fetching available models...\ngemini-helium-low\tGemini Helium (Low)\n";

        // Act

        let actual = read_models(output);

        // Assert

        let names: Vec<_> = actual.iter().map(|model| model.name.as_str()).collect();
        assert_eq!(vec!["As set in Antigravity", "Gemini Helium (Low)"], names);
        assert_eq!("gemini-helium-low", actual[1].id);
    }
}
