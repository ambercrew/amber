import { blobToBase64 } from "../../utils/blobToDataUri";

describe("blobToBase64", () => {
	it("Should encode the bytes alone when the file has some or none", async () => {
		// Arrange

		const blobs = [
			new Blob(["cell"], { type: "text/plain" }),
			new Blob([]),
		];

		// Act

		const actual = await Promise.all(blobs.map(blobToBase64));

		// Assert

		expect(actual).toEqual(["Y2VsbA==", ""]);
	});
});
