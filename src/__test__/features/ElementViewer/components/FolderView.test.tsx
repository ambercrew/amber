import { screen } from "@testing-library/react";
import { NodeDto } from "../../../../api/elements/dto/nodeDto";
import FolderView from "../../../../features/ElementViewer/components/FolderView";
import { newTreeNode } from "../../../../utils/elementTree";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";

vi.mock(
	import("../../../../features/ElementViewer/HomeStatistics/HomeStatistics"),
	() => ({ default: () => <></> }),
);

const TREE_NODE = newTreeNode({
	elementId: { type: "folder", id: "folder-1" },
	name: "Biology",
	position: "0",
});

function renderHome(tree: NodeDto[], isLoading = false) {
	renderWithProviders(<FolderView />, {
		preloadedState: {
			elements: {
				tree,
				isLoading,
				error: null,
				currentElement: null,
				zoomOwnedByCurrentView: false,
			},
		},
	});
}

describe("FolderView", () => {
	it("Should suggest importing when the collection is empty", () => {
		// Arrange & Act

		renderHome([]);

		// Assert

		expect(screen.getByText(/to get started/)).toBeInTheDocument();
	});

	it("Should not suggest importing when the tree is still loading", () => {
		// Arrange & Act

		renderHome([], true);

		// Assert

		expect(screen.queryByText(/to get started/)).not.toBeInTheDocument();
	});

	it("Should show no description when the collection has elements", () => {
		// Arrange & Act

		renderHome([TREE_NODE]);

		// Assert

		expect(screen.queryByText(/to get started/)).not.toBeInTheDocument();
		expect(screen.queryByText(/your collection/)).not.toBeInTheDocument();
	});
});
