import { useMantineTheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { smallScreenQuery } from "../../../hooks/useIsSmallScreen";

/** Below this the filters would leave the table only a few rows. */
const MIN_WINDOW_HEIGHT = "40em";

/** Whether the window has room for the results to take just what the filters leave, so the page needn't scroll. */
export function useTableFillsPage(): boolean {
	const theme = useMantineTheme();
	return !useMediaQuery(
		`${smallScreenQuery(theme.breakpoints)}, (max-height: ${MIN_WINDOW_HEIGHT})`,
		false,
		// Right from the first render, or the page would jump.
		{ getInitialValueInEffect: false },
	);
}
