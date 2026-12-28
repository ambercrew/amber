import { ElementFilter } from "../../../api/savedQueries/dto/elementFilter";

/** Whether a filter still lacks the value it needs, so it narrows nothing down; in step with `ElementFilter::is_blank`. */
export function isBlankFilter(filter: ElementFilter): boolean {
	switch (filter.field) {
		case "name":
		case "content":
			return filter.value.trim() === "";
		case "tags":
			return filter.tags.length === 0;
		case "bibliographicalSource":
			return filter.sourceIds.length === 0;
		case "elementType":
		case "cardType":
			return filter.types.length === 0;
		case "studyProfile":
			return filter.profileIds.length === 0;
		case "status":
			return filter.statuses.length === 0;
		case "descendantOf":
			return filter.ancestor === null;
		case "dueDate":
		case "createdDate":
		case "modifiedDate":
		case "lastReviewedDate":
		case "reviewedDate":
			if (["on", "before", "after"].includes(filter.operator))
				return !filter.from;
			return (
				filter.operator === "between" && (!filter.from || !filter.to)
			);
		case "priority":
		case "lapses":
			return false;
	}
}
