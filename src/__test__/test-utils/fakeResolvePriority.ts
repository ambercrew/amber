import {
	ResolvedPriorityResponseDto,
	ResolvePriorityRequestDto,
} from "../../api/elements/dto/resolvePriorityDto";

/** Answers `resolvePriority` as the backend does for a queue of `total`. */
export function fakeResolvePriority(total: number) {
	return ({
		target,
	}: ResolvePriorityRequestDto): Promise<ResolvedPriorityResponseDto> => {
		const percentileStep = 100 / (total - 1);
		const position =
			target.type === "position"
				? target.position
				: Math.round(target.percentile / percentileStep) + 1;
		return Promise.resolve({
			position,
			total,
			percentile: (position - 1) * percentileStep,
			percentileStep,
		});
	};
}
