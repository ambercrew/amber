import { useState } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SearchElementResultDto } from "../../../api/search/dto/searchElementResultDto";
import {
	SearchSortColumn,
	SearchSortDto,
} from "../../../api/search/dto/searchSortDto";
import { getEffectiveStudyProfile } from "../../../api/study/api/studyProfileApi";
import { SearchResultColumn } from "../../../components/SearchResultsTable/searchResultColumns";
import {
	NarrowColumnPick,
	useNarrowTable,
} from "../../../components/SearchResultsTable/useNarrowTable";
import SearchResultsTable from "../../../components/SearchResultsTable/SearchResultsTable";
import { renderWithProviders } from "../../test-utils/renderWithProviders";
import { SEARCH_RESULT_DEFAULTS } from "../../test-utils/searchResultDefaults";

vi.mock(import("../../../api/study/api/studyProfileApi"));

const RESULT: SearchElementResultDto = {
	...SEARCH_RESULT_DEFAULTS,
	type: "card",
	id: "card-1",
	name: "Card one",
	priority: { position: 1, total: 10, percentile: 50 },
	due: null,
	tags: ["math", "physics"],
	status: "active",
	lapses: 3,
	studyProfileId: "profile-1",
};

function render({
	initialSort = { column: "name", direction: "asc" },
	columns = ["priority", "status"],
	result = RESULT,
}: {
	initialSort?: SearchSortDto;
	columns?: SearchResultColumn[];
	result?: SearchElementResultDto;
} = {}) {
	const onSortChange = vi.fn();
	const onSelectionChange = vi.fn();

	function Harness() {
		const [sort, setSort] = useState(initialSort);
		const [pick, setPick] = useState<NarrowColumnPick | null>(null);
		const [empty, setEmpty] = useState(false);
		const profileNames = new Map([["profile-1", "Languages"]]);
		const { narrowLayout, detailsSheet } = useNarrowTable({
			columns,
			sort,
			pick,
			onPick: setPick,
			profileNames,
		});
		return (
			<>
				<button type="button" onClick={() => setEmpty(true)}>
					Empty
				</button>
				{detailsSheet}
				<SearchResultsTable
					narrow={narrowLayout}
					results={empty ? [] : [result]}
					sort={sort}
					onSortChange={next => {
						onSortChange(next);
						setSort(next);
					}}
					columns={columns}
					profileNames={profileNames}
					selection={{ selectedIds: [], onSelectionChange }}
				/>
			</>
		);
	}

	renderWithProviders(<Harness />);
	return { onSortChange, onSelectionChange, user: userEvent.setup() };
}

function headers() {
	return screen
		.getAllByRole("columnheader")
		.slice(1)
		.map(header => header.textContent);
}

async function pick(
	user: ReturnType<typeof userEvent.setup>,
	shown: string,
	item: string,
) {
	await user.click(screen.getByRole("button", { name: shown }));
	await user.click(await screen.findByRole("menuitemradio", { name: item }));
}

describe("Narrow SearchResultsTable", () => {
	it("Should show the first picked column when sorted by name", () => {
		// Arrange & Act

		render();

		// Assert

		expect(headers()).toEqual(["Name", "Status", "Details"]);
	});

	it("Should show the sorted column when it isn't among the picked ones", () => {
		// Arrange & Act

		render({ initialSort: { column: "lapses", direction: "desc" } });

		// Assert

		expect(headers()).toEqual(["Name", "Lapses", "Details"]);
		expect(
			screen.getByRole("columnheader", { name: "Lapses" }),
		).toHaveAttribute("aria-sort", "descending");
	});

	it("Should show and sort by a column when it's picked", async () => {
		// Arrange

		const { user, onSortChange } = render();

		// Act

		await pick(user, "Status", "Priority");

		// Assert

		expect(headers()).toEqual(["Name", "Priority", "Details"]);
		expect(onSortChange).toHaveBeenCalledExactlyOnceWith({
			column: "priority",
			direction: "asc",
		});
	});

	it("Should sort by the column shown when it's picked while sorted by name", async () => {
		// Arrange

		const { user, onSortChange } = render();

		// Act

		await pick(user, "Status", "Status");

		// Assert

		expect(onSortChange).toHaveBeenCalledExactlyOnceWith({
			column: "status",
			direction: "asc",
		});
	});

	it("Should keep the sort when tags are picked", async () => {
		// Arrange

		const { user, onSortChange } = render({
			initialSort: { column: "priority", direction: "asc" },
		});

		// Act

		await pick(user, "Priority", "Tags");

		// Assert

		expect(headers()).toEqual(["Name", "Tags", "Details"]);
		expect(onSortChange).not.toHaveBeenCalled();
	});

	it("Should flip the sort when the other direction is picked", async () => {
		// Arrange

		const { user, onSortChange } = render({
			initialSort: { column: "priority", direction: "asc" },
		});

		// Act

		await pick(user, "Priority", "Descending");

		// Assert

		expect(onSortChange).toHaveBeenCalledExactlyOnceWith({
			column: "priority",
			direction: "desc",
		});
	});

	it.each<[SearchSortColumn, string]>([
		["lapses", "Lapses"],
		// Its values are only searched for while it's picked or sorted by.
		["studyProfile", "Status"],
	])(
		"Should show the right column when sorting by name after %s",
		async (column, expected) => {
			// Arrange

			const { user } = render({
				initialSort: { column, direction: "asc" },
			});

			// Act

			await user.click(screen.getByRole("button", { name: "Name" }));

			// Assert

			expect(headers()).toEqual(["Name", expected, "Details"]);
		},
	);

	it("Should show every value without selecting the row when its details are opened", async () => {
		// Arrange

		const { user, onSelectionChange } = render();

		// Act

		await user.click(
			screen.getByRole("button", { name: "Details of Card one" }),
		);

		// Assert

		const sheet = await screen.findByRole("dialog", { name: "Card one" });
		for (const value of ["50.00%", "3", "Languages", "math, physics"])
			expect(within(sheet).getByText(value)).toBeInTheDocument();
		expect(onSelectionChange).not.toHaveBeenCalled();
		expect(getEffectiveStudyProfile).not.toHaveBeenCalled();
	});

	it("Should look up the study profile when the search didn't", async () => {
		// Arrange

		vi.mocked(getEffectiveStudyProfile).mockResolvedValue({
			profile: { name: "Looked up" },
		} as never);
		const { user } = render({
			result: { ...RESULT, studyProfileId: null },
		});

		// Act

		await user.click(
			screen.getByRole("button", { name: "Details of Card one" }),
		);

		// Assert

		expect(await screen.findByText("Looked up")).toBeInTheDocument();
		expect(getEffectiveStudyProfile).toHaveBeenCalledWith({
			type: "card",
			id: "card-1",
		});
	});

	it("Should leave the study profile blank when it hasn't been looked up", async () => {
		// Arrange

		const { user } = render({
			result: { ...RESULT, studyProfileId: null },
		});

		// Act

		await pick(user, "Status", "Study profile");

		// Assert

		expect(headers()).toEqual(["Name", "Study profile", "Details"]);
		expect(screen.queryByText("—")).not.toBeInTheDocument();
	});

	it("Should keep the details open when the results become empty", async () => {
		// Arrange

		const { user } = render();
		await user.click(
			screen.getByRole("button", { name: "Details of Card one" }),
		);
		await screen.findByRole("dialog", { name: "Card one" });

		// Act

		fireEvent.click(screen.getByText("Empty"));

		// Assert

		expect(
			screen.getByText("No elements match the current filters."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("dialog", { name: "Card one" }),
		).toBeInTheDocument();
	});

	it("Should keep a value on one line when it's too long for its column", () => {
		// Arrange & Act

		render({
			initialSort: { column: "type", direction: "asc" },
			result: { ...RESULT, type: "learningAsset" },
		});

		// Assert

		expect(screen.getByText("Learning Asset").closest("td")).toHaveStyle({
			whiteSpace: "nowrap",
		});
	});
});
