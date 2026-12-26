use tauri::{App, WebviewWindowBuilder};

use crate::AppRuntime;

// Alloy style has no Chrome accelerators, so F12 (dev tools) and F5 (reload) are scripted in
// development; the runtime already scripts Ctrl+Shift+I.
#[cfg(all(feature = "cef", debug_assertions))]
const DEV_SHORTCUTS_SCRIPT: &str = r#"
document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    if (event.key === "F12") {
        event.preventDefault();
        window.__TAURI_INTERNALS__.invoke("plugin:webview|internal_toggle_devtools");
    } else if (event.key === "F5") {
        event.preventDefault();
        location.reload();
    }
});
"#;

/// Builds the config's windows, which set `"create": false` so the CEF build can pick its runtime style.
pub fn create_config_windows(app: &App<AppRuntime>) -> tauri::Result<()> {
    for config in app.config().app.windows.clone() {
        let builder = WebviewWindowBuilder::from_config(app, &config)?;
        let builder = replace_title_bar(builder);
        // Chrome style reserves Ctrl+N, Ctrl+Shift+N, Ctrl+T and Ctrl+W, so the page would never see them.
        #[cfg(feature = "cef")]
        let builder = {
            use tauri_runtime_cef::{RuntimeStyle, WebviewWindowBuilderCefExt};
            builder.browser_runtime_style(RuntimeStyle::Alloy)
        };
        #[cfg(all(feature = "cef", debug_assertions))]
        let builder = builder.initialization_script(DEV_SHORTCUTS_SCRIPT);
        #[cfg_attr(not(feature = "cef"), expect(unused_variables))]
        let window = builder.build()?;
        #[cfg(feature = "cef")]
        refocus_webview_on_activation(&window);
    }
    Ok(())
}

/// Leaves the title bar to the page's own (`TitleBar.tsx`), with macOS's window buttons drawn over it.
fn replace_title_bar(
    builder: WebviewWindowBuilder<'_, AppRuntime, App<AppRuntime>>,
) -> WebviewWindowBuilder<'_, AppRuntime, App<AppRuntime>> {
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(
            crate::system_chrome::macos_window_buttons::window_buttons_position(1.0),
        );
    #[cfg(any(windows, target_os = "linux"))]
    let builder = builder.decorations(false);
    builder
}

/// CEF leaves keyboard focus off the browser when its window is reactivated (e.g. by Alt+Tab),
/// so the page, and its focused editor, stops receiving keys until clicked.
#[cfg(feature = "cef")]
fn refocus_webview_on_activation(window: &tauri::WebviewWindow<AppRuntime>) {
    let webview = window.as_ref().clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Focused(true) = event
            && let Err(error) = webview.set_focus()
        {
            log::warn!("Couldn't refocus the webview: {error}");
        }
    });
}
