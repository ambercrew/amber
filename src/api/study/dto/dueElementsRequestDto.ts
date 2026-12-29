import { StudyScopeDto } from "./studyScopeDto";

export interface DueElementsRequestDto {
	studyScope: StudyScopeDto | null;
	/** Adds what's due up to this many days after today; `null` for only what's due. */
	daysAhead: number | null;
}
