import { ElementFilter } from "./elementFilter";

/** Narrows a search or the study queue to a saved search's elements or a query's. */
export type ElementScopeDto =
	| { type: "savedSearch"; savedSearchId: string }
	| { type: "custom"; filters: ElementFilter[] };
