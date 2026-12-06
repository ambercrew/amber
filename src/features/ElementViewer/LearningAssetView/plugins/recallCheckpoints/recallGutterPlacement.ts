import {
	COMPACT_GUTTER_MARGIN_IN_PX,
	COMPACT_MARKER_GAP_IN_PX,
	COMPACT_MARKER_HEIGHT_IN_PX,
	GUTTER_MARGIN_IN_PX,
	GUTTER_MARKER_GAP_IN_PX,
	GUTTER_MARKER_SIZE_IN_PX,
	gutterLayout,
} from "../../../marks/gutterLayout";

export interface RecallGutterPlacement {
	/** Offset below the block's top. */
	top: number;
	/** Space between the marker and the text. */
	marginRight: number;
	compact: boolean;
}

/** The height of `count` markers laid out as the marks gutter lays them out in `gutterWidth`. */
function stackHeight(count: number, gutterWidth: number): number {
	switch (gutterLayout(count, gutterWidth)) {
		case "row":
			return GUTTER_MARKER_SIZE_IN_PX;
		case "column":
			return (
				count * GUTTER_MARKER_SIZE_IN_PX +
				(count - 1) * GUTTER_MARKER_GAP_IN_PX
			);
		case "compact":
			return (
				count * COMPACT_MARKER_HEIGHT_IN_PX +
				(count - 1) * COMPACT_MARKER_GAP_IN_PX
			);
	}
}

/** Where a recall marker goes beside a block with `others` read point and mark markers: left of them
 * when all fit in a row, else below them, so it never covers one. */
export function recallGutterPlacement(
	others: number,
	gutterWidth: number,
): RecallGutterPlacement {
	const layout = gutterLayout(others + 1, gutterWidth);
	const compact = layout === "compact";
	if (others === 0)
		return {
			top: 0,
			marginRight: compact
				? COMPACT_GUTTER_MARGIN_IN_PX
				: GUTTER_MARGIN_IN_PX,
			compact,
		};
	if (layout === "row")
		return {
			top: 0,
			marginRight:
				GUTTER_MARGIN_IN_PX +
				others * (GUTTER_MARKER_SIZE_IN_PX + GUTTER_MARKER_GAP_IN_PX),
			compact: false,
		};
	const othersCompact = gutterLayout(others, gutterWidth) === "compact";
	return {
		top:
			stackHeight(others, gutterWidth) +
			(othersCompact
				? COMPACT_MARKER_GAP_IN_PX
				: GUTTER_MARKER_GAP_IN_PX),
		marginRight: compact
			? COMPACT_GUTTER_MARGIN_IN_PX
			: GUTTER_MARGIN_IN_PX,
		compact,
	};
}
