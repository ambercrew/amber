import { ElementScopeDto } from "../../savedQueries/dto/elementScopeDto";

export interface SearchContentRequestDto {
	query: string;
	caseSensitive: boolean;
	/** Only elements in this scope are searched, in its sort; every live element when `null`. */
	scope: ElementScopeDto | null;
}
