use tauri::{LogicalPosition, WebviewWindow};

use crate::common::api_error::ApiError;

const LEFT: f64 = 14.0;
/// The middle of the page's title bar (`TITLE_BAR_HEIGHT`) at 100% zoom.
const MIDDLE: f64 = 20.0;

/// Where macOS's window buttons go for them to be centered in the title bar, which the page's `zoom`
/// (1 at 100%) scales but not the buttons.
pub fn window_buttons_position(zoom: f64) -> LogicalPosition<f64> {
    LogicalPosition::new(LEFT, MIDDLE * zoom)
}

/// Keeps macOS's window buttons in the title bar as the page is zoomed. Does nothing elsewhere.
#[tauri::command]
pub fn place_macos_window_buttons<R: tauri::Runtime>(
    window: WebviewWindow<R>,
    zoom: f64,
) -> Result<(), ApiError> {
    window
        .set_traffic_light_position(window_buttons_position(zoom).into())
        .map_err(|e| ApiError::new(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn window_buttons_position_zoomed_out_moves_up_with_the_title_bar() {
        // Act

        let actual = window_buttons_position(0.5);

        // Assert

        assert_eq!(actual, LogicalPosition::new(14.0, 10.0));
    }
}
