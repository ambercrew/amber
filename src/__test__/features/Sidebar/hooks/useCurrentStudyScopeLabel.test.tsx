import { act, screen, waitFor } from "@testing-library/react";
import { useCurrentStudyScopeLabel } from "../../../../features/Sidebar/hooks/useCurrentStudyScopeLabel";
import { listSavedQueries } from "../../../../api/savedQueries/api/savedQueriesApi";
import { getElementName } from "../../../../api/elements/api/elementsApi";
import studyReducer from "../../../../stores/study/studyReducer";
import elementsReducer, {
	setElementName,
} from "../../../../stores/elements/elementsReducer";
import { NodeDto } from "../../../../api/elements/dto/nodeDto";
import { StudyScopeDto } from "../../../../api/study/dto/studyScopeDto";
import { elementStudyScope } from "../../../../utils/studyScope";
import { renderWithProviders } from "../../../test-utils/renderWithProviders";
import { SAVED_QUERIES_CHANGED } from "../../../../types/events/savedQueriesChangedEvent";

vi.mock(import("../../../../api/savedQueries/api/savedQueriesApi"));
vi.mock(import("../../../../api/elements/api/elementsApi"));

const NO_SCOPE = "No scope";

function ScopeLabel() {
	return <p>{useCurrentStudyScopeLabel() ?? NO_SCOPE}</p>;
}

const RUST_ID = "a5d1f0c4-6a8e-4c1e-9d55-0b7c1f5a2e10";

function render(studyScope: StudyScopeDto | null) {
	return renderWithProviders(<ScopeLabel />, {
		preloadedState: {
			study: { ...studyReducer(undefined, { type: "" }), studyScope },
		},
	});
}

describe("useCurrentStudyScopeLabel", () => {
	beforeEach(() => {
		vi.mocked(listSavedQueries).mockResolvedValue([
			{
				id: RUST_ID,
				createdAt: "2026-01-01T00:00:00Z",
				modifiedAt: "2026-01-01T00:00:00Z",
				name: "Rust cards",
				sort: null,
				columns: null,
			},
		]);
		vi.mocked(getElementName).mockResolvedValue("Science");
	});

	it("Should return null when there is no scope", () => {
		// Arrange, Act

		render(null);

		// Assert

		expect(screen.getByText(NO_SCOPE)).toBeInTheDocument();
	});

	it("Should return null when the custom query has no filters", () => {
		// Arrange, Act

		render({ type: "custom", filters: [] });

		// Assert

		expect(screen.getByText(NO_SCOPE)).toBeInTheDocument();
	});

	it("Should return null when the scoped saved query is deleted", async () => {
		// Arrange

		render({ type: "savedQuery", savedQueryId: RUST_ID });
		await screen.findByText("Rust cards");
		vi.mocked(listSavedQueries).mockResolvedValue([]);

		// Act

		act(() => {
			window.dispatchEvent(new Event(SAVED_QUERIES_CHANGED));
		});

		// Assert

		await waitFor(() => {
			expect(screen.getByText(NO_SCOPE)).toBeInTheDocument();
		});
	});

	it("Should return the saved query's name when the scope is a saved query", async () => {
		// Arrange, Act

		render({ type: "savedQuery", savedQueryId: RUST_ID });

		// Assert

		expect(await screen.findByText("Rust cards")).toBeInTheDocument();
	});

	it("Should describe the filters after custom query when the scope is an element", async () => {
		// Arrange, Act

		render(elementStudyScope({ type: "folder", id: "folder-1" }));

		// Assert

		expect(
			await screen.findByText(
				"Custom query: Is or descendant of Science",
			),
		).toBeInTheDocument();
	});

	it("Should read the ancestor's name from the tree and follow renames without fetching when it is loaded", async () => {
		// Arrange

		const folder: NodeDto = {
			meta: {
				elementId: { type: "folder", id: "folder-1" },
				name: "Physics",
				position: "a0",
			},
			children: {
				folders: [],
				learningAssets: [],
				extracts: [],
				cards: [],
			},
		};
		const { store } = renderWithProviders(<ScopeLabel />, {
			preloadedState: {
				study: {
					...studyReducer(undefined, { type: "" }),
					studyScope: elementStudyScope(folder.meta.elementId),
				},
				elements: {
					...elementsReducer(undefined, { type: "" }),
					tree: [folder],
				},
			},
		});
		await screen.findByText("Custom query: Is or descendant of Physics");

		// Act

		act(() => {
			store.dispatch(
				setElementName({
					elementId: folder.meta.elementId,
					name: "Astronomy",
				}),
			);
		});

		// Assert

		expect(
			await screen.findByText(
				"Custom query: Is or descendant of Astronomy",
			),
		).toBeInTheDocument();
		expect(getElementName).not.toHaveBeenCalled();
	});

	it("Should join every filter's description when the custom query has several", async () => {
		// Arrange, Act

		render({
			type: "custom",
			filters: [
				{
					id: "f1",
					field: "name",
					operator: "contains",
					value: "Rust",
				},
				{
					id: "f2",
					field: "tags",
					operator: "isAnyOf",
					tags: ["lang"],
				},
			],
		});

		// Assert

		expect(
			await screen.findByText(
				"Custom query: Name contains Rust and Tags is any of lang",
			),
		).toBeInTheDocument();
	});
});
