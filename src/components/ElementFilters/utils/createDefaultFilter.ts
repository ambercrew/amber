import {
	ElementFilter,
	ElementFilterField,
} from "../../../api/savedQueries/dto/elementFilter";

export function createDefaultFilter(field: ElementFilterField): ElementFilter {
	const id = crypto.randomUUID();

	switch (field) {
		case "name":
		case "content":
			return { id, field, operator: "contains", value: "" };
		case "tags":
			return { id, field, operator: "isAnyOf", tags: [] };
		case "dueDate":
			return {
				id,
				field,
				operator: "today",
				days: null,
				from: null,
				to: null,
			};
		case "bibliographicalSource":
			return { id, field, operator: "isAnyOf", sourceIds: [] };
		case "elementType":
		case "cardType":
			return { id, field, operator: "isAnyOf", types: [] };
		case "createdDate":
		case "modifiedDate":
		case "lastReviewedDate":
		case "reviewedDate":
			return {
				id,
				field,
				operator: "withinDays",
				days: 7,
				from: null,
				to: null,
			};
		case "priority":
			return { id, field, operator: "between", min: 70, max: 100 };
		case "lapses":
			return { id, field, operator: "between", min: 1, max: null };
		case "studyProfile":
			return { id, field, operator: "isAnyOf", profileIds: [] };
		case "descendantOf":
			return { id, field, operator: "is", ancestor: null };
		case "status":
			return { id, field, operator: "isAnyOf", statuses: [] };
	}
}
