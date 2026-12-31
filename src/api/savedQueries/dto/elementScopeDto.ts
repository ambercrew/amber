import { SearchSortDto } from "../../search/dto/searchSortDto";
import { ElementFilter } from "./elementFilter";

/** Narrows a search or the study queue to a saved query's elements or a query's. */
export type ElementScopeDto =
	{ type: "savedQuery"; savedQueryId: string } | CustomScopeDto;

export interface CustomScopeDto {
	type: "custom";
	filters: ElementFilter[];
	/** The order the global search lists the elements in; studying has its own. */
	sort?: SearchSortDto;
}
