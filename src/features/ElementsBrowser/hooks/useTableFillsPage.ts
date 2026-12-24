import { useMediaQuery } from "@mantine/hooks";

/** Below this, as on a phone held sideways, the toolbar would leave the table only a few rows. */
const MIN_WINDOW_HEIGHT = "30em";

/** Whether the window has room for the results to take just what the toolbar leaves, so the page needn't scroll. */
export function useTableFillsPage(): boolean {
	return !useMediaQuery(`(max-height: ${MIN_WINDOW_HEIGHT})`, false, {
		// Right from the first render, or the page would jump.
		getInitialValueInEffect: false,
	});
}
