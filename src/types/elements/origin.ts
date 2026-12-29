import { ElementId } from "./elementId";

export type Origin =
	| { type: "inherited" }
	/** As `inherited`, but from an element other than the parent. */
	| { type: "inheritedFrom"; element: ElementId }
	| {
			type: "custom";
			derivedFrom?: ElementId | null;
			bibliographicalSourceId?: string | null;
	  };
