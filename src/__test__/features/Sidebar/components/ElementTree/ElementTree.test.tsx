import { MantineProvider } from "@mantine/core";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { listen } from "@tauri-apps/api/event";
import { NodeDto } from "../../../../../api/elements/dto/nodeDto";
import ElementTreeHarness from "../../../../test-utils/ElementTreeHarness";
import {
	setTree,
	setTreeError,
	setTreeLoading,
} from "../../../../../stores/elements/elementsReducer";
import { requestFocus } from "../../../../../hooks/useFocusRequest";
import { ElementId } from "../../../../../types/elements/elementId";
import { findTreeNode } from "../../../../../utils/elementTree";
import {
	LOCATION_DISPLAY_TEST_ID,
	renderWithProviders,
} from "../../../../test-utils/renderWithProviders";

vi.mock(import("@tauri-apps/api/event"));
vi.mock(
	import("../../../../../features/Sidebar/components/ElementTree/ElementTreeMenuItems"),
	() => ({ default: () => <></> }),
);
vi.mock(
	import("../../../../../features/Sidebar/components/TrashElementModal"),
	() => ({ default: () => <></> }),
);
vi.mock(
	import("../../../../../features/Sidebar/components/ElementTree/RenameElementForm"),
	() => ({ default: () => <></> }),
);

function makeNode(
	id: ElementId,
	name: string,
	children: Partial<NodeDto["children"]> = {},
	position = "0",
): NodeDto {
	return {
		meta: { elementId: id, name, position },
		children: {
			folders: [],
			learningAssets: [],
			extracts: [],
			cards: [],
			...children,
		},
	};
}

const TREE: NodeDto[] = [
	makeNode({ type: "folder", id: "folder-science" }, "Science", {
		learningAssets: [
			makeNode(
				{ type: "learningAsset", id: "learningAsset-biology" },
				"Biology Basics",
			),
		],
	}),
	makeNode({ type: "folder", id: "folder-art" }, "Art", {
		extracts: [
			makeNode(
				{ type: "extract", id: "extract-impressionism" },
				"Impressionism",
				{
					cards: [
						makeNode({ type: "card", id: "card-1" }, "Monet"),
						makeNode({ type: "card", id: "card-2" }, "Renoir"),
					],
				},
			),
		],
	}),
];

describe("ElementTree empty label", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(listen).mockResolvedValue(() => {
			/* Empty */
		});
	});

	it("Should say there are no elements when the tree is empty", () => {
		// Arrange & Act

		renderWithProviders(<ElementTreeHarness tree={[]} />);

		// Assert

		expect(screen.getByText("No elements yet.")).toBeInTheDocument();
	});

	it("Should show no label when the empty tree is still loading", () => {
		// Arrange

		const { store } = renderWithProviders(<ElementTreeHarness tree={[]} />);

		// Act

		act(() => {
			store.dispatch(setTreeLoading());
		});

		// Assert

		expect(screen.queryByText("No elements yet.")).not.toBeInTheDocument();
	});

	it("Should show no label when the tree failed to load", () => {
		// Arrange

		const { store } = renderWithProviders(<ElementTreeHarness tree={[]} />);

		// Act

		act(() => {
			store.dispatch(setTreeError("Failed"));
		});

		// Assert

		expect(screen.queryByText("No elements yet.")).not.toBeInTheDocument();
	});

	it("Should say nothing matches when the filter hides every element", async () => {
		// Arrange

		const user = userEvent.setup();
		renderWithProviders(<ElementTreeHarness tree={TREE} />);

		// Act

		await user.type(
			screen.getByPlaceholderText("Filter elements..."),
			"zzz",
		);

		// Assert

		expect(
			screen.getByText("No elements match the filter."),
		).toBeInTheDocument();
	});
});

describe("ElementTree filter focus", () => {
	it("Should focus the filter with its text selected when focus is requested", async () => {
		// Arrange

		vi.mocked(listen).mockResolvedValue(() => {
			/* Empty */
		});
		const user = userEvent.setup();
		const { store } = renderWithProviders(
			<ElementTreeHarness tree={TREE} />,
		);
		const filter =
			screen.getByPlaceholderText<HTMLInputElement>("Filter elements...");
		await user.type(filter, "Art");
		act(() => filter.blur());

		// Act

		act(() => {
			store.dispatch(requestFocus("treeFilter"));
		});

		// Assert

		expect(filter).toHaveFocus();
		expect(filter.selectionStart).toBe(0);
		expect(filter.selectionEnd).toBe(3);
	});
});

describe("ElementTree search", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(listen).mockResolvedValue(() => {
			/* Empty */
		});
	});

	function render() {
		return renderWithProviders(
			<MantineProvider>
				<ElementTreeHarness tree={TREE} />
			</MantineProvider>,
		);
	}

	it("Should show all root nodes when no search is active", () => {
		// Arrange

		// Act

		render();

		// Assert

		expect(screen.getByLabelText("Science")).toBeInTheDocument();
		expect(screen.getByLabelText("Art")).toBeInTheDocument();
	});

	it("Should highlight matching text when search term is typed", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await user.type(
			screen.getByPlaceholderText("Filter elements..."),
			"Science",
		);

		// Assert

		expect(document.querySelector("mark")).toHaveTextContent("Science");
	});

	it("Should not highlight non-matching nodes", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await user.type(
			screen.getByPlaceholderText("Filter elements..."),
			"Science",
		);

		// Assert

		const marks = document.querySelectorAll("mark");
		const markTexts = Array.from(marks).map(m => m.textContent);
		expect(markTexts.every(t => t === "Science")).toBe(true);
	});

	it("Should remove irrelevant nodes from the DOM when searching", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Assert pre-condition — both root nodes visible before searching
		expect(screen.getByLabelText("Science")).toBeInTheDocument();
		expect(screen.getByLabelText("Art")).toBeInTheDocument();

		// Act

		await user.type(
			screen.getByPlaceholderText("Filter elements..."),
			"Science",
		);

		// Assert — Art does not match and must not be in the DOM at all

		expect(screen.queryByLabelText("Art")).not.toBeInTheDocument();
		expect(screen.getByLabelText("Science")).toBeInTheDocument();
	});

	it("Should restore pre-search expanded state when search is cleared", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Verifying that the element is hidden before anything is done.
		expect(screen.queryByLabelText("Biology Basics")).toBeNull();

		const input = screen.getByPlaceholderText("Filter elements...");

		// Expand Science before searching via its accessible expand button.
		await user.click(screen.getAllByRole("button", { name: "Expand" })[0]);

		expect(screen.getByLabelText("Biology Basics")).toBeInTheDocument();

		// Act — search for something that matches neither Science nor Biology Basics,
		// collapsing the Science folder during the search.
		await user.type(input, "Art");

		expect(
			screen.queryByLabelText("Biology Basics"),
		).not.toBeInTheDocument();

		await user.clear(input);

		// Assert — pre-search expanded state restored: Science still expanded.
		expect(screen.getByLabelText("Biology Basics")).toBeInTheDocument();
	});

	it("Should remove highlight when search is cleared", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		const input = screen.getByPlaceholderText("Filter elements...");
		await user.type(input, "Science");

		// Act

		await user.clear(input);

		// Assert

		expect(document.querySelector("mark")).toBeNull();
	});

	it("Should navigate to the element when its name is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await user.click(screen.getByLabelText("Science"));

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/folder/folder-science",
		);
	});

	function renderAt(initialEntry: string) {
		return renderWithProviders(
			<MantineProvider>
				<Routes>
					<Route
						path="/:type/:id"
						element={<ElementTreeHarness tree={TREE} />}
					/>
				</Routes>
			</MantineProvider>,
			{ memoryRouterProps: { initialEntries: [initialEntry] } },
		);
	}

	it("Should highlight the collapsed parent of the open element without expanding it", () => {
		// Arrange / Act

		renderAt("/card/card-1");

		// Assert

		expect(
			screen.queryByLabelText("Impressionism"),
		).not.toBeInTheDocument();
		expect(row("Art")).toHaveAttribute("data-active");
		expect(row("Science")).not.toHaveAttribute("data-active");
	});

	it("Should highlight the parents of the open element when it is nested", () => {
		// Arrange

		window.localStorage.setItem(
			"element-tree-expanded",
			JSON.stringify({
				"folder-art": true,
				"extract-impressionism": true,
			}),
		);

		// Act

		renderAt("/card/card-1");

		// Assert

		expect(
			["Art", "Impressionism", "Monet", "Renoir", "Science"].map(name =>
				row(name).hasAttribute("data-active"),
			),
		).toEqual([true, true, true, false, false]);
	});

	it("Should show the full name in a tooltip when a row's name is hovered", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await user.hover(screen.getByLabelText("Science"));

		// Assert

		expect(await screen.findByRole("tooltip")).toHaveTextContent("Science");
	});

	it("Should remember expanded state after unmount and remount", async () => {
		// Arrange

		const user = userEvent.setup();
		const { unmount } = render();

		await user.click(screen.getAllByRole("button", { name: "Expand" })[0]);
		expect(screen.getByLabelText("Biology Basics")).toBeInTheDocument();

		// Act

		unmount();
		render();

		// Assert — localStorage restores the expanded state on remount.
		await waitFor(() => {
			expect(screen.getByLabelText("Biology Basics")).toBeInTheDocument();
		});
	});

	it("Should leave a folder collapsed when an element is created under it", async () => {
		// Arrange

		render();

		expect(
			screen.queryByLabelText("Biology Basics"),
		).not.toBeInTheDocument();

		// Act — simulate the backend's `elementCreated` event firing for an
		// extract/cloze created under Science while the tree is collapsed.

		const handler = vi.mocked(listen).mock.calls[0][1];
		act(() => {
			handler({
				event: "elementCreated",
				id: 0,
				payload: {
					parentId: "folder-science",
					element: {
						elementId: { type: "card", id: "card-new" },
						name: "New",
						position: "9",
					},
				},
			});
		});

		// Assert — Science stays collapsed once the batch lands

		await waitFor(() =>
			expect(screen.getByLabelText("Science")).toBeInTheDocument(),
		);
		await act(() => new Promise(resolve => setTimeout(resolve, 100)));
		expect(
			screen.queryByLabelText("Biology Basics"),
		).not.toBeInTheDocument();
	});

	it("Should still add a queued element to the tree when the sidebar unmounts", () => {
		// Arrange

		const { store, unmount } = render();
		store.dispatch(setTree(TREE));
		const handler = vi.mocked(listen).mock.calls[0][1];
		act(() => {
			handler({
				event: "elementCreated",
				id: 0,
				payload: {
					parentId: "folder-science",
					element: {
						elementId: { type: "card", id: "card-queued" },
						name: "Queued",
						position: "9",
					},
				},
			});
		});

		// Act

		unmount();

		// Assert

		expect(
			findTreeNode(store.getState().elements.tree, "card-queued"),
		).toBeDefined();
	});

	it("Should not add a queued element to the tree when it was trashed meanwhile", () => {
		// Arrange

		const { store, unmount } = render();
		store.dispatch(setTree(TREE));
		const emit = (event: string, payload: unknown) =>
			vi
				.mocked(listen)
				.mock.calls.filter(([name]) => name === event)
				.forEach(([, handler]) => handler({ event, id: 0, payload }));
		const elementId = { type: "card", id: "card-undone" };
		act(() =>
			emit("elementCreated", {
				parentId: "folder-science",
				element: { elementId, name: "Undone", position: "9" },
			}),
		);

		// Act

		act(() => emit("elementsTrashed", { elementIds: [elementId] }));
		unmount();

		// Assert

		expect(
			findTreeNode(store.getState().elements.tree, "card-undone"),
		).toBeFalsy();
	});

	function row(name: string) {
		return screen.getByLabelText(name).closest<HTMLElement>("[draggable]")!;
	}

	it("Should show the child count in a badge beside the name when a folder has children", () => {
		// Arrange

		// Act

		render();

		// Assert — Science has 1 learning asset child.
		expect(screen.getByLabelText("Science")).toHaveTextContent(/^Science$/);
		expect(within(row("Science")).getByText("1")).toBeVisible();
	});

	it("Should show the child count of an extract when it has children", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await user.click(screen.getAllByRole("button", { name: "Expand" })[1]);

		// Assert — Impressionism has 2 card children.
		expect(within(row("Impressionism")).getByText("2")).toBeVisible();
	});

	it("Should show no count badge when an element has no children", async () => {
		// Arrange

		const user = userEvent.setup();
		render();

		// Act

		await user.click(screen.getAllByRole("button", { name: "Expand" })[0]);

		// Assert

		expect(
			row("Biology Basics").querySelector(".mantine-Badge-root"),
		).toBeNull();
	});

	it("Should swap the count badge for the actions menu when a row is hovered", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		const science = row("Science");

		// Act

		await user.hover(science);

		// Assert

		expect(within(science).getByText("1")).not.toBeVisible();
		expect(
			within(science).getByRole("button", { name: "Open actions menu" }),
		).toBeVisible();
	});
});

describe("ElementTree sorting", () => {
	beforeEach(() => window.localStorage.clear());

	it("Should sort mixed-type children by position", async () => {
		// Arrange — a folder with children of all four types, positioned out of
		// insertion order so the sort shows.

		const tree: NodeDto[] = [
			{
				meta: {
					elementId: { type: "folder", id: "root" },
					name: "Root",
					position: "0",
				},
				children: {
					folders: [
						makeNode(
							{ type: "folder", id: "child-folder" },
							"Child Folder",
							{},
							"c",
						),
					],
					learningAssets: [
						makeNode(
							{
								type: "learningAsset",
								id: "child-learningAsset",
							},
							"Child LearningAsset",
							{},
							"a",
						),
					],
					extracts: [
						makeNode(
							{ type: "extract", id: "child-extract" },
							"Child Extract",
							{},
							"d",
						),
					],
					cards: [
						makeNode(
							{ type: "card", id: "child-card" },
							"Child Card",
							{},
							"b",
						),
					],
				},
			},
		];
		const user = userEvent.setup();
		renderWithProviders(
			<MantineProvider>
				<ElementTreeHarness tree={tree} />
			</MantineProvider>,
		);

		// Act — expand Root to reveal all children.

		await user.click(screen.getByRole("button", { name: "Expand" }));

		// Assert — children appear in position order: LearningAsset(a) < Card(b) < Folder(c) < Extract(d)

		const items = screen
			.getAllByRole("treeitem")
			.map(li =>
				li.querySelector("p[aria-label]")?.getAttribute("aria-label"),
			)
			.filter(Boolean);

		const childIndex = (name: string) => items.indexOf(name);
		expect(childIndex("Child LearningAsset")).toBeLessThan(
			childIndex("Child Card"),
		);
		expect(childIndex("Child Card")).toBeLessThan(
			childIndex("Child Folder"),
		);
		expect(childIndex("Child Folder")).toBeLessThan(
			childIndex("Child Extract"),
		);
	});

	it("Should sort root-level nodes by position regardless of type", () => {
		// Arrange — two folders and a learning asset at root, with positions that
		// put the learning asset between the two folders.

		const tree: NodeDto[] = [
			makeNode(
				{ type: "folder", id: "folder-first" },
				"First Folder",
				{},
				"a",
			),
			makeNode(
				{ type: "learningAsset", id: "learningAsset-middle" },
				"Middle LearningAsset",
				{},
				"b",
			),
			makeNode(
				{ type: "folder", id: "folder-last" },
				"Last Folder",
				{},
				"c",
			),
		];
		renderWithProviders(
			<MantineProvider>
				<ElementTreeHarness tree={tree} />
			</MantineProvider>,
		);

		// Assert

		const items = screen
			.getAllByRole("treeitem")
			.map(li =>
				li.querySelector("p[aria-label]")?.getAttribute("aria-label"),
			)
			.filter(Boolean);

		const idx = (name: string) => items.indexOf(name);
		expect(idx("First Folder")).toBeLessThan(idx("Middle LearningAsset"));
		expect(idx("Middle LearningAsset")).toBeLessThan(idx("Last Folder"));
	});
});

describe("ElementTree keyboard", () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(listen).mockResolvedValue(() => {
			/* Empty */
		});
	});

	function render() {
		return renderWithProviders(
			<MantineProvider>
				<ElementTreeHarness tree={TREE} />
			</MantineProvider>,
		);
	}

	it("Should open the next element when alt+ArrowDown is pressed on a focused tree item", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		act(() => screen.getAllByRole("treeitem")[1].focus());

		// Act

		await user.keyboard("{Alt>}{ArrowDown}{/Alt}");

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/folder/folder-science",
		);
	});

	it("Should open the focused element when Enter is pressed on a tree item", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		act(() => screen.getAllByRole("treeitem")[1].focus());

		// Act

		await user.keyboard("{Enter}");

		// Assert

		expect(screen.getByTestId(LOCATION_DISPLAY_TEST_ID)).toHaveTextContent(
			"/folder/folder-art",
		);
	});
});
