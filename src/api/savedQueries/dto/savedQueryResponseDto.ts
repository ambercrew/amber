import { SearchSortDto } from "../../search/dto/searchSortDto";

export interface SavedQueryResponseDto {
	id: string;
	createdAt: string;
	modifiedAt: string;
	name: string;
	/** `null` for queries saved before sorting existed. */
	sort: SearchSortDto | null;
	/** `null` for queries saved before columns were kept; another version's may be unknown here. */
	columns: string[] | null;
}
