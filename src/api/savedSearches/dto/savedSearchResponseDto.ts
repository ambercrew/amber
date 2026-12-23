import { SearchSortDto } from "../../search/dto/searchSortDto";

export interface SavedSearchResponseDto {
	id: string;
	createdAt: string;
	modifiedAt: string;
	name: string;
	/** `null` for searches saved before sorting existed. */
	sort: SearchSortDto | null;
	/** `null` for searches saved before columns were kept; another version's may be unknown here. */
	columns: string[] | null;
}
