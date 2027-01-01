import { attachAiPicture } from "../../../api/aiIntegration/api/aiApi";
import {
	attachAiPictureAction,
	attachAiPicturesAction,
	restoreAiContextAction,
} from "../../../stores/aiContext/aiContextActions";
import {
	addAiContextPicture,
	MAX_AI_PICTURES,
} from "../../../stores/aiContext/aiContextReducer";
import { selectIsAttachingAiPicture } from "../../../stores/aiContext/aiContextSelectors";
import { setupStore } from "../../../stores/store";
import { svgToPng } from "../../../utils/svgToPng";

vi.mock(import("../../../api/aiIntegration/api/aiApi"));
// jsdom can't load an asset to see whether it's an SVG.
vi.mock(import("../../../utils/svgToPng"), async importOriginal => ({
	...(await importOriginal()),
	svgToPng: vi.fn((src: string) => Promise.resolve(src)),
}));

describe("attachAiPicturesAction", () => {
	it("Should throw each different error once when several fail", async () => {
		// Arrange

		vi.mocked(attachAiPicture).mockImplementation(({ src }) =>
			Promise.reject(new Error(src)),
		);
		const sources = ["Unreadable", "Unreadable", "Missing"].map(
			src => () => Promise.resolve(src),
		);

		// Act

		const attaching = setupStore().dispatch(
			attachAiPicturesAction(sources),
		);

		// Assert

		await expect(attaching).rejects.toThrow(/^Unreadable\nMissing$/);
	});

	it("Should attach the others and throw when one can't be read", async () => {
		// Arrange

		vi.mocked(attachAiPicture).mockImplementation(({ src }) =>
			src === "bad"
				? Promise.reject(new Error("Unreadable"))
				: Promise.resolve(`id-${src}`),
		);
		const store = setupStore();
		const sources = ["a", "bad", "b"].map(
			src => () => Promise.resolve(src),
		);

		// Act

		const attaching = store.dispatch(attachAiPicturesAction(sources));

		// Assert

		await expect(attaching).rejects.toThrow("Unreadable");
		expect(store.getState().ai.pictures).toEqual(["id-a", "id-b"]);
		expect(selectIsAttachingAiPicture(store.getState())).toBe(false);
	});

	it("Should be attaching when a picture is still being read", async () => {
		// Arrange

		const store = setupStore();
		let finishReading: (src: null) => void = () => undefined;
		const reading = new Promise<null>(resolve => {
			finishReading = resolve;
		});

		// Act

		const attaching = store.dispatch(
			attachAiPicturesAction([() => reading]),
		);

		// Assert

		expect(selectIsAttachingAiPicture(store.getState())).toBe(true);
		finishReading(null);
		await attaching;
	});
});

/** A store with `count` pictures attached: "0", "1" and so on. */
function storeWithPictures(count: number) {
	const store = setupStore();
	for (let i = 0; i < count; i++) store.dispatch(addAiContextPicture(`${i}`));
	return store;
}

describe("attachAiPictureAction", () => {
	it("Should attach the PNG drawn from it when the picture is an SVG", async () => {
		// Arrange

		vi.mocked(attachAiPicture).mockResolvedValue("id");
		vi.mocked(svgToPng).mockResolvedValueOnce("png");

		// Act

		await setupStore().dispatch(attachAiPictureAction("svg"));

		// Assert

		expect(attachAiPicture).toHaveBeenLastCalledWith({ src: "png" });
	});

	it("Should refuse the one too many when two are attached at once with room for one", async () => {
		// Arrange

		vi.mocked(attachAiPicture).mockImplementation(({ src }) =>
			Promise.resolve(src),
		);
		const store = storeWithPictures(MAX_AI_PICTURES - 1);

		// Act

		const results = await Promise.allSettled(
			["a", "b"].map(src => store.dispatch(attachAiPictureAction(src))),
		);

		// Assert

		expect(results.map(({ status }) => status)).toEqual([
			"fulfilled",
			"rejected",
		]);
		expect(store.getState().ai.pictures).toHaveLength(MAX_AI_PICTURES);
	});
});

describe("restoreAiContextAction", () => {
	it("Should keep the prompt's pictures and count the others when there's no room for all", () => {
		// Arrange

		const store = storeWithPictures(3);
		const pictures = Array.from(
			{ length: MAX_AI_PICTURES - 1 },
			(_, i) => `sent-${i}`,
		);

		// Act

		const dropped = store.dispatch(
			restoreAiContextAction({ snippets: [], pictures }),
		);

		// Assert

		expect(dropped).toBe(2);
		expect(store.getState().ai.pictures).toEqual([...pictures, "0"]);
	});
});
