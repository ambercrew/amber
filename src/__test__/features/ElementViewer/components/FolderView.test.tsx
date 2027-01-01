import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getDueElements } from "../../../../api/study/api/studyApi";
import { DueElementDto } from "../../../../api/study/dto/dueElementDto";
import studyReducer from "../../../../stores/study/studyReducer";
import { AnyElementDto } from "../../../../api/elements/dto/anyElementDto";
import { NodeDto } from "../../../../api/elements/dto/nodeDto";
import FolderView from "../../../../features/ElementViewer/components/FolderView";
import { newTreeNode } from "../../../../utils/elementTree";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../test-utils/renderWithProviders";

vi.mock(import("../../../../api/study/api/studyApi"));
vi.mock(import("../../../../api/elements/api/elementsApi"));
vi.mock(
	import("../../../../features/ElementViewer/HomeStatistics/HomeStatistics"),
	() => ({ default: () => <></> }),
);

const TREE_NODE = newTreeNode({
	elementId: { type: "folder", id: "folder-1" },
	name: "Biology",
	position: "0",
});

const FOLDER: AnyElementDto = {
	type: "folder",
	data: {
		meta: {
			elementId: { type: "folder", id: "folder-1" },
			name: "Biology",
			position: "0",
			parent: null,
			tags: [],
			createdAt: "2024-01-01T00:00:00Z",
			modifiedAt: "2024-01-01T00:00:00Z",
			nameSource: "manual",
			bibliographicalSourceId: null,
			derivedFrom: null,
		},
	},
};

const DUE_CARD: DueElementDto = {
	elementId: { type: "card", id: "card-1" },
	title: "Capital of Spain",
};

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

	it("Should open the first due element when studying from Home", async () => {
		// Arrange

		vi.mocked(getDueElements).mockResolvedValue([DUE_CARD]);
		const user = userEvent.setup();
		renderHome([TREE_NODE]);

		// Act

		await user.click(
			screen.getByRole("button", { name: "Study what's due" }),
		);

		// Assert

		await waitFor(() =>
			expect(
				screen.getByTestId(LOCATION_DISPLAY_TEST_ID),
			).toHaveTextContent("/card/card-1"),
		);
	});

	it("Should return to the element under review when a session is running", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<FolderView />, {
			preloadedState: {
				study: {
					...studyReducer(undefined, { type: "" }),
					status: "studying",
					queue: [DUE_CARD],
					totalCount: 1,
					away: true,
					timedElementId: DUE_CARD.elementId,
				},
			},
		});

		// Act

		await user.click(
			screen.getByRole("button", { name: "Return to session" }),
		);

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/card/card-1",
		);
	});

	it("Should not offer to study when a folder is open", () => {
		// Arrange & Act

		renderWithProviders(<FolderView />, {
			preloadedState: {
				elements: {
					tree: [TREE_NODE],
					isLoading: false,
					error: null,
					currentElement: FOLDER,
					zoomOwnedByCurrentView: false,
				},
			},
		});

		// Assert

		expect(
			screen.queryByRole("button", { name: "Study what's due" }),
		).not.toBeInTheDocument();
	});
});
