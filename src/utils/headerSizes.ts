import { isMobile } from "./tauriUtils";

/** The sizes of what's in the page's header: compact in the desktop's title bar, easy to tap on a phone. */
export function headerSizes() {
	return isMobile()
		? { button: "lg", toggle: "sm", icon: 18 }
		: { button: "md", toggle: "xs", icon: 16 };
}
