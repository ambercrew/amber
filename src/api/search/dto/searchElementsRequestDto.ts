import { ElementFilter } from "../../savedQueries/dto/elementFilter";
import { NameMatchSortDto, SearchSortDto } from "./searchSortDto";

export interface SearchElementsRequestDto {
	filters: ElementFilter[];
	sort?: SearchSortDto | NameMatchSortDto;
	limit?: number;
	/** Resolves each result's study profile, which walks the whole tree. */
	includeStudyProfile?: boolean;
}
