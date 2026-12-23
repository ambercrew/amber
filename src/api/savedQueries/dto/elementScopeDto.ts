import { ElementFilter } from "./elementFilter";

/** Narrows a search or the study queue to a saved query's elements or a query's. */
export type ElementScopeDto =
	| { type: "savedQuery"; savedQueryId: string }
	| { type: "custom"; filters: ElementFilter[] };
