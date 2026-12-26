import {
	Box,
	BoxProps,
	Group,
	MantineBreakpoint,
	px,
	useMantineTheme,
} from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { ReactNode } from "react";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";
import { useIsSmallScreen } from "../../hooks/useIsSmallScreen";

interface SearchResultsPanelProps extends Pick<BoxProps, "flex" | "mih"> {
	/** The saved query picker. */
	query: ReactNode;
	filters: ReactNode;
	/** What acts on the results. */
	actions?: ReactNode;
	/** Left out where it's narrow, as the table's header then picks its one column. */
	columnsMenu: ReactNode;
	/** The table, which shrinks to the height the toolbar leaves, laid out for a `narrow` panel or not. */
	children: (narrow: boolean) => ReactNode;
}

/** The breakpoint it needs to be as wide as for one line, which would else leave the filters too little room. */
const ONE_LINE_MIN_WIDTH: MantineBreakpoint = "xs";
/** Fits "Unsaved query" beside the picker's buttons; longer names are cut off, but whole in its tooltip. */
const QUERY_WIDTH = "13rem";
const ONE_LINE = {
	gridTemplateAreas: `"query filters actions"`,
	gridTemplateColumns: `${QUERY_WIDTH} minmax(0, 1fr) auto`,
};
const TWO_LINES = {
	gridTemplateAreas: `"query actions" "filters filters"`,
	gridTemplateColumns: "minmax(0, 1fr) auto",
};

/**
 * Puts one toolbar right above the results, on two lines where it's narrow: on a phone, but also beside
 * open sidebars. Its height never depends on the filters or the selection, so the table never jumps.
 */
export default function SearchResultsPanel({
	query,
	filters,
	actions,
	columnsMenu,
	children,
	flex,
	mih = 0,
}: SearchResultsPanelProps) {
	const { ref, width } = useElementSize<HTMLDivElement>();
	const theme = useMantineTheme();
	const isSmallScreen = useIsSmallScreen();
	// Not measured yet on the first render, where the screen is a good guess.
	const narrow =
		width === 0
			? isSmallScreen
			: width < Number(px(theme.breakpoints[ONE_LINE_MIN_WIDTH]));

	const filtersArea = (
		<Box key="filters" miw={0} style={{ gridArea: "filters" }}>
			{filters}
		</Box>
	);
	const actionsArea = (
		<Group
			key="actions"
			gap={COMPACT_SPACING}
			wrap="nowrap"
			style={{ gridArea: "actions" }}>
			{actions}
			{!narrow && columnsMenu}
		</Group>
	);

	return (
		<Box
			ref={ref}
			flex={flex}
			mih={mih}
			display="flex"
			style={{ flexDirection: "column" }}>
			<Box
				display="grid"
				flex="none"
				pb="xs"
				style={{
					...(narrow ? TWO_LINES : ONE_LINE),
					alignItems: "center",
					gap: "var(--mantine-spacing-xs)",
				}}>
				<Box miw={0} style={{ gridArea: "query" }}>
					{query}
				</Box>
				{/* In the order they're seen, which Tab follows; keyed, so neither remounts when they swap. */}
				{narrow
					? [actionsArea, filtersArea]
					: [filtersArea, actionsArea]}
			</Box>
			{children(narrow)}
		</Box>
	);
}
