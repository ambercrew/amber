import { CardType } from "../../../types/elements/cardType";
import { ElementId } from "../../../types/elements/elementId";
import { ElementNodeType } from "../../../types/elements/elementNodeType";
import { ElementStatus } from "../../../types/study/elementStatus";

export type SelectFilterOperator = "isAnyOf" | "isNoneOf";

export type DateFilterOperator =
	"today" | "withinDays" | "before" | "after" | "between";

export type StringFilterOperator =
	"contains" | "equals" | "startsWith" | "endsWith";

export type RangeFilterOperator = "between";

export type DescendantFilterOperator = "is" | "isNot" | "isOrSelf";

export interface NameFilter {
	id: string;
	field: "name";
	operator: StringFilterOperator;
	value: string;
}

export interface TagsFilter {
	id: string;
	field: "tags";
	operator: "isAnyOf" | "isAllOf" | "isNoneOf";
	tags: string[];
}

export interface DateFilter {
	id: string;
	field: "dueDate" | "createdDate";
	operator: DateFilterOperator;
	days: number | null;
	from: string | null;
	to: string | null;
}

export interface BibliographicalSourceFilter {
	id: string;
	field: "bibliographicalSource";
	operator: SelectFilterOperator;
	sourceIds: string[];
}

export interface ElementTypeFilter {
	id: string;
	field: "elementType";
	operator: SelectFilterOperator;
	types: ElementNodeType[];
}

export interface CardTypeFilter {
	id: string;
	field: "cardType";
	operator: SelectFilterOperator;
	types: CardType[];
}

export interface PriorityFilter {
	id: string;
	field: "priority";
	operator: RangeFilterOperator;
	min: number;
	max: number;
}

export interface StudyProfileFilter {
	id: string;
	field: "studyProfile";
	operator: SelectFilterOperator;
	profileIds: string[];
}

export interface DescendantOfFilter {
	id: string;
	field: "descendantOf";
	operator: DescendantFilterOperator;
	ancestor: ElementId | null;
}

export interface StatusFilter {
	id: string;
	field: "status";
	operator: SelectFilterOperator;
	statuses: ElementStatus[];
}

export type ElementFilter =
	| NameFilter
	| TagsFilter
	| DateFilter
	| BibliographicalSourceFilter
	| ElementTypeFilter
	| CardTypeFilter
	| PriorityFilter
	| StudyProfileFilter
	| DescendantOfFilter
	| StatusFilter;

export type ElementFilterField = ElementFilter["field"];
