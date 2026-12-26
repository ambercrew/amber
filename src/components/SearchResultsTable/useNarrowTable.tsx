import { useState } from "react";
import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import ResultDetailsDrawer from "./ResultDetailsDrawer";
import { knownColumns, SearchResultColumn } from "./searchResultColumns";
import { NarrowTableLayout } from "./SearchResultsTable";

/** The column picked in a narrow table's header, with what it was picked for. */
export interface NarrowColumnPick {
	column: SearchResultColumn;
	sortColumn: SearchSortDto["column"];
	columns: SearchResultColumn[];
}

/** The sorted column, unless another was picked for this sort. Sorting by name keeps the pick. */
function narrowColumn(
	columns: SearchResultColumn[],
	sort: SearchSortDto,
	pick: NarrowColumnPick | null,
): SearchResultColumn {
	const byName = sort.column === "name";
	const pickApplies =
		pick !== null &&
		knownColumns(pick.columns).join() === knownColumns(columns).join() &&
		(byName || pick.sortColumn === sort.column) &&
		// Profiles are only looked up while that column is shown or sorted by.
		(pick.column !== "studyProfile" ||
			!byName ||
			columns.includes("studyProfile"));
	if (pickApplies) return pick.column;
	if (sort.column !== "name") return sort.column;
	return knownColumns(columns)[0] ?? "due";
}

interface NarrowTableOptions {
	columns: SearchResultColumn[];
	sort: SearchSortDto;
	pick: NarrowColumnPick | null;
	onPick: (pick: NarrowColumnPick) => void;
	profileNames?: Map<string, string>;
	sourceTitles?: Map<string, string>;
}

/**
 * How `SearchResultsTable` is laid out where it's narrow, and the sheet its details buttons open, to be
 * rendered outside the table's context menu, which would hear the sheet's touches.
 */
export function useNarrowTable({
	columns,
	sort,
	pick,
	onPick,
	profileNames,
	sourceTitles,
}: NarrowTableOptions) {
	const [detailsResult, setDetailsResult] =
		useState<SearchElementResultDto | null>(null);
	const [detailsOpened, setDetailsOpened] = useState(false);

	const narrowLayout: NarrowTableLayout = {
		column: narrowColumn(columns, sort, pick),
		onColumnPick: column =>
			onPick({
				column,
				// Picking any other column sorts by it.
				sortColumn: column === "tags" ? sort.column : column,
				columns,
			}),
		onShowDetails: result => {
			setDetailsResult(result);
			setDetailsOpened(true);
		},
	};

	const detailsSheet = (
		<ResultDetailsDrawer
			result={detailsResult}
			opened={detailsOpened}
			onClose={() => setDetailsOpened(false)}
			profileNames={profileNames}
			sourceTitles={sourceTitles}
		/>
	);

	return { narrowLayout, detailsSheet };
}
