import { useEffect, useState } from "react";
import { useViewportSize } from "@mantine/hooks";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** Whether the window is maximized or full screen, asked again whenever its size changes. */
export function useWindowState() {
	const { width, height } = useViewportSize();
	const [state, setState] = useState({ maximized: false, fullscreen: false });

	useEffect(() => {
		const appWindow = getCurrentWindow();
		void Promise.all([
			appWindow.isMaximized(),
			appWindow.isFullscreen(),
		]).then(([maximized, fullscreen]) =>
			setState({ maximized, fullscreen }),
		);
	}, [width, height]);

	return state;
}
