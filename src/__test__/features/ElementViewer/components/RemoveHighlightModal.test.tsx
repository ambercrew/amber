import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RemoveHighlightModal from "../../../../features/ElementViewer/components/RemoveHighlightModal";
import { PendingHighlightRemoval } from "../../../../features/ElementViewer/hooks/useElementViewerButtons";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

function makeRemoval(count: number, underCount = 0): PendingHighlightRemoval {
	return {
		highlightIds: Array.from({ length: count }, (_, i) => `id-${i}`),
		elementIds: Array.from({ length: count }, (_, i) => ({
			type: "extract" as const,
			id: `id-${i}`,
		})),
		underCount,
	};
}

describe("RemoveHighlightModal", () => {
	it("Should state a single element when one element will be trashed", () => {
		// Arrange

		const removal = makeRemoval(1);

		// Act

		renderWithProviders(
			<RemoveHighlightModal
				removal={removal}
				onConfirm={vi.fn()}
				onClose={vi.fn()}
			/>,
		);

		// Assert

		expect(
			screen.getByText(/1 element created from this highlight/),
		).toBeInTheDocument();
	});

	it("Should state the element count when several elements will be trashed", () => {
		// Arrange

		const removal = makeRemoval(3);

		// Act

		renderWithProviders(
			<RemoveHighlightModal
				removal={removal}
				onConfirm={vi.fn()}
				onClose={vi.fn()}
			/>,
		);

		// Assert

		expect(
			screen.getByText(/3 elements created from these highlights/),
		).toBeInTheDocument();
	});

	it("Should state how many go along when elements are under the one trashed", () => {
		// Arrange & Act

		renderWithProviders(
			<RemoveHighlightModal
				removal={makeRemoval(1, 2)}
				onConfirm={vi.fn()}
				onClose={vi.fn()}
			/>,
		);

		// Assert

		expect(
			screen.getByText(
				"1 element created from this highlight, and 2 under it, will be moved to the trash, where you can restore them until purged.",
			),
		).toBeInTheDocument();
	});

	it("Should confirm and close when Remove is clicked", async () => {
		// Arrange

		const onConfirm = vi.fn();
		const onClose = vi.fn();
		renderWithProviders(
			<RemoveHighlightModal
				removal={makeRemoval(1)}
				onConfirm={onConfirm}
				onClose={onClose}
			/>,
		);

		// Act

		await userEvent.click(screen.getByRole("button", { name: "Remove" }));

		// Assert

		expect(onConfirm).toHaveBeenCalledOnce();
		expect(onClose).toHaveBeenCalledOnce();
	});
});
