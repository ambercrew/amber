import { ElementFilter } from "../api/savedQueries/dto/elementFilter";
import { SavedQueryFilterDto } from "../api/savedQueries/dto/savedQueryFilterDto";

export function toSavedQueryFilterDtos(
	filters: ElementFilter[],
): SavedQueryFilterDto[] {
	return filters.map((filter, index) => ({ index, filter }));
}

export function fromSavedQueryFilterDtos(
	filterDtos: SavedQueryFilterDto[],
): ElementFilter[] {
	return [...filterDtos]
		.sort((a, b) => a.index - b.index)
		.map(dto => dto.filter);
}
