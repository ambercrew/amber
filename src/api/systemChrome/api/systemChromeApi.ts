import { invoke } from "@tauri-apps/api/core";
import { Theme } from "../../settings/dto/settingsDto";

/** The window edge or corner a resize starts from. */
export type WindowEdge =
	| "North"
	| "NorthEast"
	| "East"
	| "SouthEast"
	| "South"
	| "SouthWest"
	| "West"
	| "NorthWest";

export function setSystemChromeTheme(theme: Theme): Promise<void> {
	return invoke("set_system_chrome_theme", { theme });
}

/** Keeps macOS's window buttons, which the page's `zoom` (1 at 100%) doesn't scale, centered in the title bar. */
export function placeMacOSWindowButtons(zoom: number): Promise<void> {
	return invoke("place_macos_window_buttons", { zoom });
}

/** Moves the window with the pressed pointer, or resizes it from `edge`. Only for Linux, where Tauri's own dragging doesn't work. */
export function dragLinuxWindow(edge?: WindowEdge): Promise<void> {
	return invoke("drag_linux_window", { edge });
}
