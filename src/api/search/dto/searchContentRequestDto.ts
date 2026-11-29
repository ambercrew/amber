import { ElementScopeDto } from "../../savedSearches/dto/elementScopeDto";

export interface SearchContentRequestDto {
	query: string;
	caseSensitive: boolean;
	/** Only elements in this scope are searched; every live element when `null`. */
	scope: ElementScopeDto | null;
}
