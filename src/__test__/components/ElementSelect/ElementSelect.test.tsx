import { useState } from "react";
import { SEARCH_RESULT_DEFAULTS } from "../../test-utils/searchResultDefaults";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ElementSelect from "../../../components/ElementSelect/ElementSelect";
import { SearchElementResultDto } from "../../../api/search/dto/searchElementResultDto";
import { searchElements } from "../../../api/search/api/searchApi";
import { getElementName } from "../../../api/elements/api/elementsApi";
import { NodeDto } from "../../../api/elements/dto/nodeDto";
import { newTreeNode } from "../../../utils/elementTree";
import { setTree } from "../../../stores/elements/elementsReducer";
import { setupStore } from "../../../stores/store";
import { ElementId } from "../../../types/elements/elementId";
import { renderWithProviders } from "../../test-utils/renderWithProviders";

vi.mock(import("../../../api/search/api/searchApi"));
vi.mock(import("../../../api/elements/api/elementsApi"));

// The backend rejects filter ids that aren't UUIDs.
const UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const NAME_MATCH_SORT = { column: "nameMatch", direction: "asc" };

const RESULTS: SearchElementResultDto[] = [
	{
		type: "folder",
		id: "folder-1",
		name: "Physics",
		priority: { position: 1, total: 2, percentile: 0 },
		due: null,
		tags: [],
		...SEARCH_RESULT_DEFAULTS,
	},
	{
		type: "learningAsset",
		id: "asset-1",
		name: "Mechanics",
		priority: { position: 2, total: 2, percentile: 100 },
		due: null,
		tags: [],
		...SEARCH_RESULT_DEFAULTS,
	},
];

function render(
	props: Partial<Parameters<typeof ElementSelect>[0]> = {},
	value: ElementId | null = null,
) {
	const onChange = vi.fn();

	renderWithProviders(
		<ElementSelect value={value} onChange={onChange} {...props} />,
	);

	return { onChange };
}

function folder(id: string, name: string, folders: NodeDto[] = []): NodeDto {
	const node = newTreeNode({
		elementId: { type: "folder", id },
		name,
		position: "0",
	});
	return { ...node, children: { ...node.children, folders } };
}

describe("ElementSelect", () => {
	beforeEach(() => {
		vi.mocked(searchElements).mockResolvedValue(RESULTS);
	});

	it("Should not search when the dropdown was never opened", () => {
		// Arrange, Act

		render();

		// Assert

		expect(searchElements).not.toHaveBeenCalled();
	});

	it("Should fetch the top elements with a limit when the dropdown opens", async () => {
		// Arrange

		const user = userEvent.setup();
		render({ limit: 5 });

		// Act

		await user.click(screen.getByRole("textbox"));

		// Assert

		expect(await screen.findByText("Physics")).toBeInTheDocument();
		expect(searchElements).toHaveBeenCalledWith({
			filters: [],
			sort: NAME_MATCH_SORT,
			limit: 5,
		});
	});

	it("Should search by name and element type when a query is typed", async () => {
		// Arrange

		const user = userEvent.setup();
		render({ types: ["folder"] });

		// Act

		await user.type(screen.getByRole("textbox"), "phy");

		// Assert

		await waitFor(() =>
			expect(searchElements).toHaveBeenCalledWith({
				filters: [
					{
						id: expect.stringMatching(UUID_PATTERN) as string,
						field: "name",
						operator: "contains",
						value: "phy",
					},
					{
						id: expect.stringMatching(UUID_PATTERN) as string,
						field: "elementType",
						operator: "isAnyOf",
						types: ["folder"],
					},
				],
				sort: NAME_MATCH_SORT,
				limit: 20,
			}),
		);
	});

	it("Should call onChange with the element id when an option is clicked", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onChange } = render();

		// Act

		await user.click(screen.getByRole("textbox"));
		await user.click(await screen.findByText("Mechanics"));

		// Assert

		expect(onChange).toHaveBeenCalledWith({
			type: "learningAsset",
			id: "asset-1",
		});
	});

	it("Should show the selected element's name when a value is given", async () => {
		// Arrange

		vi.mocked(getElementName).mockResolvedValue("Physics");

		// Act

		render({}, { type: "folder", id: "folder-1" });

		// Assert

		await waitFor(() =>
			expect(screen.getByRole("textbox")).toHaveValue("Physics"),
		);
		expect(getElementName).toHaveBeenCalledWith({
			type: "folder",
			id: "folder-1",
		});
	});

	it("Should show the error when fetching the selected element's name fails", async () => {
		// Arrange

		vi.mocked(getElementName).mockRejectedValue("Database locked");

		// Act

		render({}, { type: "folder", id: "folder-1" });

		// Assert

		expect(await screen.findByText("Database locked")).toBeInTheDocument();
	});

	it("Should show the error and drop stale options when a search fails", async () => {
		// Arrange

		const user = userEvent.setup();
		render();
		await user.click(screen.getByRole("textbox"));
		await screen.findByText("Physics");
		vi.mocked(searchElements).mockRejectedValue("Search failed");

		// Act

		await user.type(screen.getByRole("textbox"), "x");

		// Assert

		expect(await screen.findByText("Search failed")).toBeInTheDocument();
		expect(screen.queryByText("Mechanics")).not.toBeInTheDocument();
	});

	it("Should show no results instead of an earlier error when a later search finds nothing", async () => {
		// Arrange

		const user = userEvent.setup();
		vi.mocked(searchElements).mockRejectedValueOnce("Search failed");
		render();
		await user.click(screen.getByRole("textbox"));
		await screen.findByText("Search failed");
		vi.mocked(searchElements).mockResolvedValue([]);

		// Act

		await user.type(screen.getByRole("textbox"), "x");

		// Assert

		expect(
			await screen.findByText("No elements found"),
		).toBeInTheDocument();
		expect(screen.queryByText("Search failed")).not.toBeInTheDocument();
	});

	it("Should show where each element is when several have the same name", async () => {
		// Arrange

		const store = setupStore();
		store.dispatch(
			setTree([
				folder("notes-1", "Notes"),
				folder("science", "Science", [
					folder("physics", "Physics", [folder("notes-2", "Notes")]),
				]),
			]),
		);
		vi.mocked(getElementName).mockResolvedValue("Notes");
		vi.mocked(searchElements).mockResolvedValue(
			["notes-1", "notes-2"].map(id => ({
				...RESULTS[0],
				id,
				name: "Notes",
			})),
		);
		const user = userEvent.setup();
		renderWithProviders(
			<ElementSelect
				value={{ type: "folder", id: "notes-1" }}
				onChange={vi.fn()}
			/>,
			{ store },
		);

		// Act

		await user.click(screen.getByRole("textbox"));

		// Assert

		expect(
			await screen.findByRole("option", {
				name: /Notes\s*Science › Physics/,
			}),
		).toBeInTheDocument();
		expect(
			screen.getByRole("option", { name: /Notes\s*Top level/ }),
		).toBeInTheDocument();
	});

	it("Should show the picked element's full name and location in a tooltip when hovering the field", async () => {
		// Arrange

		const store = setupStore();
		store.dispatch(
			setTree([folder("science", "Science", [folder("notes", "Notes")])]),
		);
		vi.mocked(getElementName).mockResolvedValue("Notes");
		const user = userEvent.setup();
		renderWithProviders(
			<ElementSelect
				value={{ type: "folder", id: "notes" }}
				onChange={vi.fn()}
			/>,
			{ store },
		);
		const beforeHover = screen.queryByText("Science");

		// Act

		await user.hover(screen.getByRole("textbox"));

		// Assert

		expect(beforeHover).not.toBeInTheDocument();
		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			/Notes\s*Science/,
		);
	});

	it("Should keep the input focused when the picked element is cleared", async () => {
		// Arrange

		const store = setupStore();
		store.dispatch(setTree([folder("notes", "Notes")]));
		vi.mocked(getElementName).mockResolvedValue("Notes");
		const user = userEvent.setup();
		function Picker() {
			const [value, setValue] = useState<ElementId | null>({
				type: "folder",
				id: "notes",
			});
			return (
				<ElementSelect value={value} onChange={setValue} clearable />
			);
		}
		renderWithProviders(<Picker />, { store });
		const input = screen.getByRole("textbox");
		await user.click(input);

		// Act

		await user.click(screen.getByLabelText("Clear element"));

		// Assert

		expect(input).toHaveFocus();
	});

	it("Should replace the picked element's name when typing after a click", async () => {
		// Arrange

		vi.mocked(getElementName).mockResolvedValue("Physics");
		const user = userEvent.setup();
		render({}, { type: "folder", id: "folder-1" });
		const input = screen.getByRole("textbox");
		await waitFor(() => expect(input).toHaveValue("Physics"));

		// Act

		await user.click(input);
		await user.keyboard("bio");

		// Assert

		expect(input).toHaveValue("bio");
	});

	it("Should pick the first result when Enter is pressed after typing", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onChange } = render();
		await user.type(screen.getByRole("textbox"), "phy");
		await waitFor(() =>
			expect(
				screen.getByRole("option", { name: "Physics" }),
			).toHaveAttribute("data-combobox-selected"),
		);

		// Act

		await user.keyboard("{Enter}");

		// Assert

		expect(onChange).toHaveBeenCalledWith({
			type: "folder",
			id: "folder-1",
		});
	});

	it("Should pick nothing when Enter is pressed before the typed text's results arrive", async () => {
		// Arrange

		const user = userEvent.setup();
		const { onChange } = render();
		await user.type(screen.getByRole("textbox"), "phy");
		await waitFor(() =>
			expect(
				screen.getByRole("option", { name: "Physics" }),
			).toHaveAttribute("data-combobox-selected"),
		);
		vi.mocked(searchElements).mockReturnValue(new Promise(() => {}));

		// Act

		await user.keyboard("x{Enter}");

		// Assert

		expect(onChange).not.toHaveBeenCalled();
	});

	it("Should mark only the picked element when the dropdown opens", async () => {
		// Arrange

		vi.mocked(getElementName).mockResolvedValue("Physics");
		const user = userEvent.setup();
		render({}, { type: "folder", id: "folder-1" });

		// Act

		await user.click(screen.getByRole("textbox"));

		// Assert

		const picked = await screen.findByRole("option", { name: "Physics" });
		const other = screen.getByRole("option", { name: "Mechanics" });
		// The type's icon, and the check.
		expect(picked.querySelectorAll("svg")).toHaveLength(2);
		expect(other.querySelectorAll("svg")).toHaveLength(1);
	});

	it("Should show the picked element's name at once when its name is still being fetched", async () => {
		// Arrange

		vi.mocked(getElementName).mockReturnValue(new Promise(() => {}));
		const user = userEvent.setup();
		function Picker() {
			const [value, setValue] = useState<ElementId | null>(null);
			return <ElementSelect value={value} onChange={setValue} />;
		}
		renderWithProviders(<Picker />);
		await user.click(screen.getByRole("textbox"));

		// Act

		await user.click(await screen.findByText("Mechanics"));

		// Assert

		expect(screen.getByRole("textbox")).toHaveValue("Mechanics");
	});
});
