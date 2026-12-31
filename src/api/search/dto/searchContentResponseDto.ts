import { ElementId } from "../../../types/elements/elementId";
import { SearchSortDto } from "./searchSortDto";

export interface ContentMatchDto {
	index: number;
	before: string;
	text: string;
	after: string;
}

export interface ElementContentMatchesDto {
	elementId: ElementId;
	name: string;
	matches: ContentMatchDto[];
}

export interface SearchContentResponseDto {
	elements: ElementContentMatchesDto[];
	truncated: boolean;
	/** The scope's order the elements are in; most recently modified first when `null`. */
	sort: SearchSortDto | null;
}
