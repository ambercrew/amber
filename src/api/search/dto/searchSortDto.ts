export const searchSortColumns = [
	"name",
	"type",
	"priority",
	"due",
	"status",
	"created",
	"modified",
	"lastReviewed",
	"lapses",
	"studyProfile",
	"source",
] as const;

export type SearchSortColumn = (typeof searchSortColumns)[number];

export interface SearchSortDto {
	column: SearchSortColumn;
	direction: "asc" | "desc";
}

/** For pickers: names equal to the searched text, then those starting with it, then by priority. */
export interface NameMatchSortDto {
	column: "nameMatch";
	direction: "asc";
}
