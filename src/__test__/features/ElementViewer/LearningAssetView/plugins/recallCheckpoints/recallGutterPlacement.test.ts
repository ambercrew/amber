import { describe, expect, it } from "vitest";
import {
	COMPACT_GUTTER_MARGIN_IN_PX,
	COMPACT_MARKER_GAP_IN_PX,
	COMPACT_MARKER_HEIGHT_IN_PX,
	GUTTER_MARGIN_IN_PX,
	GUTTER_MARKER_GAP_IN_PX,
	GUTTER_MARKER_SIZE_IN_PX,
} from "../../../../../../features/ElementViewer/marks/gutterLayout";
import { recallGutterPlacement } from "../../../../../../features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/recallGutterPlacement";

describe("recallGutterPlacement", () => {
	it("Should sit next to the text when the block has no other markers", () => {
		// Arrange

		const gutterWidth = 100;

		// Act

		const actual = recallGutterPlacement(0, gutterWidth);

		// Assert

		expect(actual).toEqual({
			top: 0,
			marginRight: GUTTER_MARGIN_IN_PX,
			compact: false,
		});
	});

	it("Should sit left of the read point and marks when all fit in a row", () => {
		// Arrange

		const gutterWidth = 200;

		// Act

		const actual = recallGutterPlacement(2, gutterWidth);

		// Assert

		expect(actual).toEqual({
			top: 0,
			marginRight:
				GUTTER_MARGIN_IN_PX +
				2 * (GUTTER_MARKER_SIZE_IN_PX + GUTTER_MARKER_GAP_IN_PX),
			compact: false,
		});
	});

	it("Should sit below the other markers when they don't all fit in a row", () => {
		// Arrange

		const gutterWidth = GUTTER_MARGIN_IN_PX + 2 * GUTTER_MARKER_SIZE_IN_PX;

		// Act

		const actual = recallGutterPlacement(1, gutterWidth);

		// Assert

		expect(actual).toEqual({
			top: GUTTER_MARKER_SIZE_IN_PX + GUTTER_MARKER_GAP_IN_PX,
			marginRight: GUTTER_MARGIN_IN_PX,
			compact: false,
		});
	});

	it("Should sit below the other tabs as a tab when the gutter is too narrow for a marker", () => {
		// Arrange

		const gutterWidth = 10;

		// Act

		const actual = recallGutterPlacement(2, gutterWidth);

		// Assert

		expect(actual).toEqual({
			top: 2 * COMPACT_MARKER_HEIGHT_IN_PX + 2 * COMPACT_MARKER_GAP_IN_PX,
			marginRight: COMPACT_GUTTER_MARGIN_IN_PX,
			compact: true,
		});
	});
});
