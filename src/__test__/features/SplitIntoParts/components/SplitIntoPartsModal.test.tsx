import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
	previewLearningAssetParts,
	splitLearningAsset,
} from "../../../../api/elements/api/elementsApi";
import { LearningAssetPartsPreviewResponseDto } from "../../../../api/elements/dto/learningAssetPartsPreviewDto";
import SplitIntoPartsModal from "../../../../features/SplitIntoParts/components/SplitIntoPartsModal";
import { openSplitIntoPartsModal } from "../../../../stores/app/appReducer";
import { RootState, setupStore } from "../../../../stores/store";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/elements/api/elementsApi"));

const SETTINGS = { headingLevel: 1, atHorizontalRules: false, minWords: 100 };

function previewOf(...titles: string[]): LearningAssetPartsPreviewResponseDto {
	return {
		headingLevels: [1],
		hasHorizontalRules: false,
		settings: SETTINGS,
		parts: titles.map((title, split) => ({
			title,
			wordCount: 500,
			start: { split, block: 0 },
			joined: [],
		})),
	};
}

function renderModal() {
	const { elements } = setupStore().getState();
	const currentElement = {
		type: "learningAsset",
		data: {
			type: "extracted",
			meta: { elementId: { type: "learningAsset", id: "book" } },
		},
	} as unknown as RootState["elements"]["currentElement"];
	const store = setupStore({ elements: { ...elements, currentElement } });
	store.dispatch(openSplitIntoPartsModal());
	return renderWithProviders(<SplitIntoPartsModal />, { store });
}

describe("SplitIntoPartsModal", () => {
	it("Should create only the checked parts when one is unchecked", async () => {
		// Arrange

		vi.mocked(previewLearningAssetParts).mockResolvedValue(
			previewOf("One", "Two", "Three"),
		);
		vi.mocked(splitLearningAsset).mockResolvedValue();
		const user = userEvent.setup();
		const { store } = renderModal();

		// Act

		await user.click(await screen.findByRole("checkbox", { name: "Two" }));
		await user.click(
			screen.getByRole("button", { name: "Create 2 parts" }),
		);

		// Assert

		await waitFor(() =>
			expect(store.getState().app.splitIntoPartsModalOpened).toBe(false),
		);
		expect(splitLearningAsset).toHaveBeenCalledWith({
			learningAssetId: "book",
			settings: SETTINGS,
			joined: [],
			parts: [
				{
					id: expect.any(String) as string,
					start: { split: 0, block: 0 },
				},
				{
					id: expect.any(String) as string,
					start: { split: 2, block: 0 },
				},
			],
		});
	});

	it("Should preview the parts again when one is joined with the part above", async () => {
		// Arrange

		vi.mocked(previewLearningAssetParts)
			.mockResolvedValueOnce(previewOf("One", "Two", "Three"))
			.mockResolvedValue(previewOf("One", "Three"));
		const user = userEvent.setup();
		renderModal();

		// Act

		await user.click(
			await screen.findByRole("button", {
				name: "Join Two with the part above",
			}),
		);

		// Assert

		expect(
			screen.getByRole("button", { name: "Create 3 parts" }),
		).toBeDisabled();
		expect(
			await screen.findByRole("button", { name: "Create 2 parts" }),
		).toBeEnabled();
		expect(previewLearningAssetParts).toHaveBeenLastCalledWith({
			learningAssetId: "book",
			settings: SETTINGS,
			joined: [{ split: 1, block: 0 }],
		});
	});

	it("Should make a joined part a part again when its join is undone", async () => {
		// Arrange

		const start = { split: 1, block: 0 };
		const joinedPreview = previewOf("One", "Three");
		joinedPreview.parts[0].joined = [
			{ title: "Two", wordCount: 500, start, byHand: true, joined: [] },
		];
		vi.mocked(previewLearningAssetParts)
			.mockResolvedValueOnce(previewOf("One", "Two", "Three"))
			.mockResolvedValueOnce(joinedPreview)
			.mockResolvedValue(previewOf("One", "Two", "Three"));
		const user = userEvent.setup();
		renderModal();
		await user.click(
			await screen.findByRole("button", {
				name: "Join Two with the part above",
			}),
		);

		// Act

		await user.click(
			await screen.findByRole("button", {
				name: "Make Two a part again",
			}),
		);

		// Assert

		expect(
			await screen.findByRole("button", { name: "Create 3 parts" }),
		).toBeEnabled();
		expect(previewLearningAssetParts).toHaveBeenLastCalledWith({
			learningAssetId: "book",
			settings: SETTINGS,
			joined: [],
		});
	});

	it("Should keep the undo button when joining leaves one part", async () => {
		// Arrange

		const start = { split: 1, block: 0 };
		const joinedPreview = previewOf("One");
		joinedPreview.parts[0].joined = [
			{ title: "Two", wordCount: 500, start, byHand: true, joined: [] },
		];
		vi.mocked(previewLearningAssetParts)
			.mockResolvedValueOnce(previewOf("One", "Two"))
			.mockResolvedValue(joinedPreview);
		const user = userEvent.setup();
		renderModal();

		// Act

		await user.click(
			await screen.findByRole("button", {
				name: "Join Two with the part above",
			}),
		);

		// Assert

		expect(
			await screen.findByRole("button", {
				name: "Make Two a part again",
			}),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Create parts" }),
		).toBeDisabled();
	});

	it("Should uncheck the focused part once when Space is pressed", async () => {
		// Arrange

		vi.mocked(previewLearningAssetParts).mockResolvedValue(
			previewOf("One", "Two", "Three"),
		);
		const user = userEvent.setup();
		renderModal();
		const checkbox = await screen.findByRole("checkbox", { name: "Two" });

		// Act

		act(() => checkbox.closest("li")?.focus());
		await user.keyboard(" ");

		// Assert

		expect(checkbox).not.toBeChecked();
	});

	it("Should join and not uncheck a part when Space is pressed on its button", async () => {
		// Arrange

		vi.mocked(previewLearningAssetParts).mockResolvedValue(
			previewOf("One", "Two", "Three"),
		);
		const user = userEvent.setup();
		renderModal();
		const button = await screen.findByRole("button", {
			name: "Join Two with the part above",
		});

		// Act

		act(() => button.focus());
		await user.keyboard(" ");

		// Assert

		expect(screen.getByRole("checkbox", { name: "Two" })).toBeChecked();
		await waitFor(() =>
			expect(previewLearningAssetParts).toHaveBeenLastCalledWith(
				expect.objectContaining({ joined: [{ split: 1, block: 0 }] }),
			),
		);
	});

	it("Should show the error and stay open when splitting fails", async () => {
		// Arrange

		vi.mocked(previewLearningAssetParts).mockResolvedValue(
			previewOf("One", "Two", "Three"),
		);
		vi.mocked(splitLearningAsset).mockRejectedValue("It failed");
		const user = userEvent.setup();
		renderModal();

		// Act

		await user.click(
			await screen.findByRole("button", { name: "Create 3 parts" }),
		);

		// Assert

		expect(await screen.findByText("It failed")).toBeInTheDocument();
	});
});
