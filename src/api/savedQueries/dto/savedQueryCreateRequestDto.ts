import { SavedQueryFilterDto } from "./savedQueryFilterDto";
import { SearchSortDto } from "../../search/dto/searchSortDto";

export interface SavedQueryCreateRequestDto {
	name: string;
	filters: SavedQueryFilterDto[];
	sort: SearchSortDto;
	columns: string[];
}
