import { describe, expect, it } from "vitest";
import { positionOfBlock } from "../../../../../../features/ElementViewer/LearningAssetView/plugins/sourceReveal/positionOfBlock";

describe("positionOfBlock", () => {
	it.each([
		[0, { split: 0, block: 0 }],
		[1, { split: 0, block: 1 }],
		[2, { split: 4, block: 0 }],
		[9, { split: 4, block: 2 }],
	])(
		"Should find the split and the block in it when given block %i of the whole",
		(block, expected) => {
			// Arrange

			const splits = [
				{ seq: 0, charCount: 1, blockCount: 2 },
				{ seq: 2, charCount: 0, blockCount: 0 },
				{ seq: 4, charCount: 1, blockCount: 3 },
			];

			// Act

			const actual = positionOfBlock(splits, block);

			// Assert

			expect(actual).toEqual(expected);
		},
	);

	it("Should return null when there are no splits", () => {
		// Arrange & Act

		const actual = positionOfBlock([], 3);

		// Assert

		expect(actual).toBeNull();
	});
});
