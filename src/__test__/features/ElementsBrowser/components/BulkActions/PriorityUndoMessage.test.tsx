import { act, screen } from "@testing-library/react";
import PriorityUndoMessage from "../../../../../features/ElementsBrowser/components/BulkActions/PriorityUndoMessage";
import { removeTreeNode } from "../../../../../stores/elements/elementsReducer";
import { PRIORITY_CHANGED } from "../../../../../types/events/priorityChangedEvent";
import { renderWithProviders } from "../../../../test-utils/renderWithProviders";

function render() {
	return renderWithProviders(
		<PriorityUndoMessage count={2} onUndo={vi.fn()} />,
	);
}

describe("PriorityUndoMessage", () => {
	it("Should offer Undo when the queue hasn't changed", () => {
		// Arrange, Act

		render();

		// Assert

		expect(
			screen.getByText("Priority set for 2 elements"),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Undo" }),
		).toBeInTheDocument();
	});

	it("Should withdraw Undo when an element is trashed", () => {
		// Arrange

		const { store } = render();

		// Act

		act(() => {
			store.dispatch(removeTreeNode("card-1"));
		});

		// Assert

		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});

	it("Should withdraw Undo when another priority changes", () => {
		// Arrange

		render();

		// Act

		act(() => {
			window.dispatchEvent(new Event(PRIORITY_CHANGED));
		});

		// Assert

		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});
});
