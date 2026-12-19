import { describe, expect, it } from "vitest";
import { SerializedImageNode } from "../../../../components/Editor/plugins/ImagePlugin/ImageNode";
import { buildOcclusionCardContents } from "../../../../features/ImageOcclusion/utils/occlusionCardContents";

interface CardTextJson {
	root: { children: { children: SerializedImageNode[] }[] };
}

function imageNodeOf(content: string): SerializedImageNode {
	return (JSON.parse(content) as CardTextJson).root.children[0].children[0];
}

describe("buildOcclusionCardContents", () => {
	it("Should hold one image quizzing each card's target when building the cards", () => {
		// Arrange

		const request = {
			requestId: "r",
			occlusionId: "o",
			src: `amber-asset:${"0".repeat(64)}`,
			altText: "Heart",
			targetKeys: ["a", "g"],
		};

		// Act

		const actual = buildOcclusionCardContents(request);

		// Assert

		expect(Object.keys(actual)).toEqual(["a", "g"]);
		expect(imageNodeOf(actual.g)).toMatchObject({
			type: "image",
			src: request.src,
			altText: "Heart",
			occlusionId: "o",
			occlusionTarget: { targetKey: "g", revealed: false },
		});
	});
});
