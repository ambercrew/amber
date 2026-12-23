import { SavedQueryFilterDto } from "./savedQueryFilterDto";
import { SearchSortDto } from "../../search/dto/searchSortDto";

export interface SavedQueryUpdateFiltersRequestDto {
	filters: SavedQueryFilterDto[];
	sort: SearchSortDto;
	columns: string[];
}
