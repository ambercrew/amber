import { SearchSortColumn } from "../../api/search/dto/searchSortDto";

/** Every column but Name, which is always shown first. */
export type SearchResultColumn = Exclude<SearchSortColumn, "name"> | "tags";

interface SearchResultColumnMeta {
	id: SearchResultColumn;
	label: string;
	/** In px. Fixed, as automatic widths would shift as rows mount during scrolling. */
	width: number;
	/** Right-aligned, so its digits line up. */
	numeric?: boolean;
}

/** In the order they're shown; each fits its header and its usual value on one line. */
export const searchResultColumns: SearchResultColumnMeta[] = [
	{ id: "type", label: "Type", width: 120 },
	{ id: "status", label: "Status", width: 120 },
	{ id: "priority", label: "Priority", width: 100, numeric: true },
	{ id: "due", label: "Due", width: 120 },
	{ id: "lastReviewed", label: "Last reviewed", width: 140 },
	{ id: "lapses", label: "Lapses", width: 90, numeric: true },
	{ id: "studyProfile", label: "Study profile", width: 150 },
	{ id: "source", label: "Source", width: 180 },
	{ id: "created", label: "Created", width: 120 },
	{ id: "modified", label: "Last modified", width: 140 },
	{ id: "tags", label: "Tags", width: 140 },
];

export const numericColumns: ReadonlySet<SearchResultColumn> = new Set(
	searchResultColumns.filter(column => column.numeric).map(({ id }) => id),
);

/** What's shown until the user picks other columns. Not the type, as the icon before each name shows it. */
export const DEFAULT_COLUMNS: SearchResultColumn[] = [
	"status",
	"priority",
	"due",
	"tags",
];

/** `columns` without any this version of the app doesn't know, or the defaults when there are none saved. */
export function knownColumns(
	columns: string[] | null | undefined,
): SearchResultColumn[] {
	if (!Array.isArray(columns)) return DEFAULT_COLUMNS;
	return searchResultColumns
		.map(column => column.id)
		.filter(id => columns.includes(id));
}
