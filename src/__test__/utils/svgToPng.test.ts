import { svgToPng } from "../../utils/svgToPng";

// jsdom's file reader doesn't take the blob of Node's `fetch`.
vi.mock(import("../../utils/blobToDataUri"), () => ({
	blobToDataUri: () => Promise.resolve("data:image/svg+xml;base64,AAAA"),
	blobToBase64: () => Promise.resolve("AAAA"),
}));

const SVG = `data:image/svg+xml;base64,${btoa("<svg></svg>")}`;

/** Stands in for the webview's drawing, which jsdom lacks. */
function stubDrawing(decode: () => Promise<void>) {
	const context = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
	vi.stubGlobal(
		"Image",
		class {
			src = "";
			naturalWidth = 400;
			naturalHeight = 100;
			decode = decode;
		},
	);
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
		context as unknown as RenderingContext,
	);
	vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
		"data:image/png;base64,AAAA",
	);
	return context;
}

describe("svgToPng", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("Should return the source as it is when it's not an SVG", async () => {
		// Arrange

		const src = "data:image/png;base64,AAAA";

		// Act

		const actual = await svgToPng(src);

		// Assert

		expect(actual).toBe(src);
	});

	it("Should draw it enlarged on white when it's an SVG", async () => {
		// Arrange

		const context = stubDrawing(() => Promise.resolve());

		// Act

		const actual = await svgToPng(SVG);

		// Assert

		expect(actual).toBe("data:image/png;base64,AAAA");
		expect(context.fillStyle).toBe("white");
		expect(context.fillRect).toHaveBeenCalledWith(0, 0, 1600, 400);
		expect(context.drawImage).toHaveBeenCalledWith(
			expect.anything(),
			0,
			0,
			1600,
			400,
		);
	});

	it("Should throw when the SVG can't be drawn", async () => {
		// Arrange

		stubDrawing(() => Promise.reject(new Error("EncodingError")));

		// Act

		const drawing = svgToPng(SVG);

		// Assert

		await expect(drawing).rejects.toThrow(
			"This SVG picture can't be read.",
		);
	});
});
