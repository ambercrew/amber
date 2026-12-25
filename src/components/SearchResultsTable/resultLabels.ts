import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import {
	ElementStatus,
	elementStatusOptions,
} from "../../types/study/elementStatus";
import { elementTypeOptions } from "../../utils/elementTypeOptions";

export const NO_VALUE = "—";

export function elementTypeLabel(type: SearchElementResultDto["type"]): string {
	return (
		elementTypeOptions.find(option => option.value === type)?.label ?? type
	);
}

export function statusLabel(status: ElementStatus | null): string {
	return (
		elementStatusOptions.find(option => option.value === status)?.label ??
		NO_VALUE
	);
}
