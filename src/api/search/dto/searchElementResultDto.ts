import { ElementStatus } from "../../../types/study/elementStatus";
import { ElementId } from "../../../types/elements/elementId";
import { PriorityInfoDto } from "../../elements/dto/priorityInfoDto";

export type SearchElementResultDto = ElementId & {
	name: string;
	priority: PriorityInfoDto;
	due: string | null;
	tags: string[];
	/** `null` for folders. */
	status: ElementStatus | null;
	createdAt: string;
	modifiedAt: string;
	lastReviewed: string | null;
	/** Cards only. */
	lapses: number | null;
	bibliographicalSourceId: string | null;
	/** The profile in effect; `null` unless asked for with `includeStudyProfile`. */
	studyProfileId: string | null;
};
