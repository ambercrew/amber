import {
	addFiles,
	addUrl,
} from "../../../../features/Import/utils/importItems";

function textFile(name: string) {
	return new File(["text"], name, { type: "text/plain", lastModified: 1 });
}

describe("addUrl", () => {
	it("Should skip a link that's already staged", () => {
		// Arrange

		const staged = addUrl([], "https://example.com");

		// Act

		const actual = addUrl(staged, "https://example.com");

		// Assert

		expect(actual).toBe(staged);
	});

	it("Should stage a link again as a fresh item at the end when its key is replaceable", () => {
		// Arrange

		const staged = addUrl(
			addUrl([], "https://example.com"),
			"https://other.com",
		);
		const replaceable = new Set(["url:https://example.com"]);

		// Act

		const actual = addUrl(staged, "https://example.com", replaceable);

		// Assert

		expect(actual.map(item => item.key)).toEqual([
			"url:https://other.com",
			"url:https://example.com",
		]);
		expect(actual[1]).not.toBe(staged[0]);
	});
});

describe("addFiles", () => {
	it("Should keep a staged file that isn't replaceable when the same file is added again", () => {
		// Arrange

		const file = textFile("notes.txt");
		const staged = addFiles([], [file]);

		// Act

		const actual = addFiles(staged, [file], new Set(["url:unrelated"]));

		// Assert

		expect(actual).toBe(staged);
	});

	it("Should replace a staged file with a fresh one when its key is replaceable", () => {
		// Arrange

		const file = textFile("notes.txt");
		const staged = addFiles([], [file]);

		// Act

		const actual = addFiles(staged, [file], new Set([staged[0].key]));

		// Assert

		expect(actual).toHaveLength(1);
		expect(actual[0]).not.toBe(staged[0]);
	});
});
