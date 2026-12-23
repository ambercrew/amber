import { Box, BoxProps, Group } from "@mantine/core";
import { ReactNode } from "react";
import { useIsSmallScreen } from "../../hooks/useIsSmallScreen";

interface SearchResultsPanelProps extends Pick<BoxProps, "flex" | "mih"> {
	filters: ReactNode;
	/** What acts on the results: their count, bulk actions, the columns. */
	actions: ReactNode;
	/** The table, which shrinks to the height the toolbar leaves. */
	children: ReactNode;
}

/** Puts the toolbar right above the results, with no lines between them, so the filters read as part of the table they narrow down. */
export default function SearchResultsPanel({
	filters,
	actions,
	children,
	flex,
	mih = 0,
}: SearchResultsPanelProps) {
	const isSmallScreen = useIsSmallScreen();

	return (
		<Box
			flex={flex}
			mih={mih}
			display="flex"
			style={{ flexDirection: "column" }}>
			<Group
				// Wide enough to keep a long list of filters apart from the buttons.
				gap={isSmallScreen ? "xs" : "xl"}
				pb="xs"
				align="flex-start"
				justify="space-between"
				wrap={isSmallScreen ? "wrap" : "nowrap"}>
				<Box flex="1 1 16rem" miw={0}>
					{filters}
				</Box>
				<Group gap="xs" wrap={isSmallScreen ? "wrap" : "nowrap"}>
					{actions}
				</Group>
			</Group>
			{children}
		</Box>
	);
}
