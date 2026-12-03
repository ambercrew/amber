import { default_w } from "ts-fsrs";
import { FSRS7_DEFAULT_WEIGHTS } from "ts-fsrs/models/fsrs-7";
import { FsrsVersion } from "../../../api/study/dto/fsrsVersion";

// Equal to the `fsrs` crate's defaults, which the backend falls back to.
export const FSRS_DEFAULT_PARAMS: Record<FsrsVersion, readonly number[]> = {
	fsrs6: default_w,
	fsrs7: FSRS7_DEFAULT_WEIGHTS,
};

export const FSRS_VERSION_OPTIONS: { value: FsrsVersion; label: string }[] = [
	{ value: "fsrs7", label: "FSRS-7" },
	{ value: "fsrs6", label: "FSRS-6" },
];

/** A profile stores no version: 34 weights are FSRS-7's, any other count (21, or none) FSRS-6's. */
export function fsrsVersionOf(params: readonly number[]): FsrsVersion {
	return params.length === FSRS_DEFAULT_PARAMS.fsrs7.length
		? "fsrs7"
		: "fsrs6";
}
