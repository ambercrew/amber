import { FsrsVersion } from "../../../../api/study/dto/fsrsVersion";
import {
	LeechAction,
	Placement,
	PlacementType,
	ReadingSchedule,
	StudyProfileDto,
	StudyProfileRequestDto,
} from "../../../../api/study/dto/studyProfileDto";
import { FSRS_DEFAULT_PARAMS, fsrsVersionOf } from "../../utils/fsrsVersion";

// A new profile starts on FSRS-7, as the backend's own default profile does.
const DEFAULT_FSRS_VERSION: FsrsVersion = "fsrs7";

// Mirrors ts-fsrs's default steps, so a new profile starts with them.
const DEFAULT_LEARNING_STEPS = ["1m", "10m"];
const DEFAULT_RELEARNING_STEPS = ["10m"];

// Mirror DEFAULT_MAXIMUM_INTERVAL_DAYS and MAX_MAXIMUM_INTERVAL_DAYS in study_profile.rs (src-tauri).
export const DEFAULT_MAXIMUM_INTERVAL_DAYS = 36500;
export const MAX_MAXIMUM_INTERVAL_DAYS = 36500;

// Mirrors DEFAULT_INITIAL_INTERVAL_DAYS (src-tauri), the card one.
const DEFAULT_INITIAL_INTERVAL_DAYS = 1;

// Mirror ReadingSchedule's LEARNING_ASSET_DEFAULT and EXTRACT_DEFAULT in reading_schedule.rs (src-tauri).
const DEFAULT_LEARNING_ASSET_SCHEDULE: ReadingSchedule = {
	initialIntervalMultiplier: 1.2,
	initialIntervalDays: 0,
	minIntervalDays: 1,
};
const DEFAULT_EXTRACT_SCHEDULE: ReadingSchedule = {
	initialIntervalMultiplier: 1.2,
	initialIntervalDays: 1,
	minIntervalDays: 1,
};

/** The form's two reading schedules, one per tab. */
export type ReadingScheduleField = "learningAssetSchedule" | "extractSchedule";

// Mirror the DEFAULT_ and MAX_ new-card and leech constants in study_profile.rs (src-tauri).
export const DEFAULT_NEW_CARDS_PER_DAY = 20;
export const MAX_NEW_CARDS_PER_DAY = 9999;
export const DEFAULT_LEECH_THRESHOLD = 8;
export const MAX_LEECH_THRESHOLD = 99;

// Mirrors DEFAULT_BURY_NEW_SIBLINGS in study_profile.rs (src-tauri).
const DEFAULT_BURY_NEW_SIBLINGS = true;

// Mirror the DEFAULT_RECALL_ and MAX_RECALL_ constants in study_profile.rs (src-tauri).
const DEFAULT_RECALL_ENABLED = true;
const DEFAULT_RECALL_HEADING_LEVEL = 2;
const DEFAULT_RECALL_MIN_WORDS = 600;
export const MAX_RECALL_MIN_WORDS = 10000;
const MAX_RECALL_HEADING_LEVEL = 6;

export const RECALL_HEADING_LEVEL_OPTIONS = Array.from(
	{ length: MAX_RECALL_HEADING_LEVEL },
	(_, index) => ({ value: String(index + 1), label: `H${index + 1}` }),
);

export interface ProfileFormValues extends Omit<
	StudyProfileRequestDto,
	| "name"
	| "fsrsParams"
	| "learningSteps"
	| "relearningSteps"
	| "priorityInheritancePolicy"
> {
	fsrsParams: string;
	// Form-only: the profile stores none, its weight count decides.
	fsrsVersion: FsrsVersion;
	learningSteps: string;
	relearningSteps: string;
	placementType: PlacementType;
	// The percentile the chosen placement takes, ignored by the two that take none.
	placementPercentile: number;
	capPriority: boolean;
	ceilingPercentile: number;
}

export const PLACEMENT_OPTIONS: {
	value: PlacementType;
	label: string;
}[] = [
	{ value: "aboveParent", label: "Above parent" },
	{ value: "belowParent", label: "Below parent" },
	{ value: "offsetFromParent", label: "Offset from parent" },
	{ value: "fixedPercentile", label: "Fixed percentile" },
];

export const PLACEMENT_PERCENTILE_LABELS: Partial<
	Record<PlacementType, string>
> = {
	offsetFromParent: "Offset (percentile points)",
	fixedPercentile: "Percentile",
};

export const PLACEMENT_TOOLTIP =
	"Where a new element lands in the priority queue, relative to the element it was extracted from (or its parent). Percentiles run from 0% (front of the queue) to 100% (back).";

export const CEILING_TOOLTIP =
	"The new element never lands ahead of this percentile, however high its parent sits: with a cap at 20%, a parent at 3% still yields 20%.";

function placementPercentileOf(placement: Placement | undefined): number {
	switch (placement?.type) {
		case "offsetFromParent":
			return placement.offsetPercentile;
		case "fixedPercentile":
			return placement.percentile;
		case "aboveParent":
		case "belowParent":
		case undefined:
			return 0;
	}
}

function toPlacement(type: PlacementType, percentile: number): Placement {
	switch (type) {
		case "offsetFromParent":
			return { type, offsetPercentile: percentile };
		case "fixedPercentile":
			return { type, percentile };
		case "aboveParent":
		case "belowParent":
			return { type };
	}
}

export function parseFsrsParams(raw: string): number[] {
	return raw
		.split(",")
		.map(part => part.trim())
		.filter(part => part.length > 0)
		.map(Number);
}

export function fsrsParamCount(version: FsrsVersion): number {
	return FSRS_DEFAULT_PARAMS[version].length;
}

export function formatFsrsParams(params: readonly number[]): string {
	return params.join(", ");
}

export function isValidFsrsParams(raw: string, version: FsrsVersion): boolean {
	const parts = parseFsrsParams(raw);
	return (
		parts.length === fsrsParamCount(version) &&
		parts.every(value => !Number.isNaN(value))
	);
}

// Matches ts-fsrs's StepUnit: a positive number followed by a time unit
// (minutes, hours or days), e.g. "1m", "10m", "1d".
const STEP_UNIT_PATTERN = /^\d+(\.\d+)?[mhd]$/;

export function parseSteps(raw: string): string[] {
	return raw.split(/\s+/).filter(step => step.length > 0);
}

export function isValidSteps(raw: string): boolean {
	return parseSteps(raw).every(step => STEP_UNIT_PATTERN.test(step));
}

export function isValidMaximumInterval(value: number): boolean {
	return (
		Number.isInteger(value) &&
		value >= 1 &&
		value <= MAX_MAXIMUM_INTERVAL_DAYS
	);
}

/** A first due date from 0 to the longest interval; a cleared input gives "". */
export function isValidInitialInterval(value: number | string): boolean {
	return (
		typeof value === "number" &&
		Number.isFinite(value) &&
		value >= 0 &&
		value <= MAX_MAXIMUM_INTERVAL_DAYS
	);
}

// Mirrors MAX_INTERVAL_MULTIPLIER in study_profile.rs (src-tauri).
export const MAX_INTERVAL_MULTIPLIER = 100;

/** A multiplier from 0 to MAX_INTERVAL_MULTIPLIER; a cleared input gives "". */
export function isValidIntervalMultiplier(value: number | string): boolean {
	return (
		typeof value === "number" &&
		Number.isFinite(value) &&
		value >= 0 &&
		value <= MAX_INTERVAL_MULTIPLIER
	);
}

/** A whole number from 0 to `max`. */
export function isValidCount(value: number, max: number): boolean {
	return Number.isInteger(value) && value >= 0 && value <= max;
}

export const LEECH_ACTION_OPTIONS: { value: LeechAction; label: string }[] = [
	{ value: "tagOnly", label: "Tag only" },
	{ value: "suspend", label: "Tag and suspend" },
];

export function initialValues(
	profile: StudyProfileDto | null,
): ProfileFormValues {
	const fsrsVersion = profile
		? fsrsVersionOf(profile.fsrsParams)
		: DEFAULT_FSRS_VERSION;
	return {
		desiredRetention: profile?.desiredRetention ?? 0.9,
		fsrsParams: formatFsrsParams(
			profile?.fsrsParams ?? FSRS_DEFAULT_PARAMS[fsrsVersion],
		),
		fsrsVersion,
		learningSteps: (profile?.learningSteps ?? DEFAULT_LEARNING_STEPS).join(
			" ",
		),
		relearningSteps: (
			profile?.relearningSteps ?? DEFAULT_RELEARNING_STEPS
		).join(" "),
		maximumIntervalDays:
			profile?.maximumIntervalDays ?? DEFAULT_MAXIMUM_INTERVAL_DAYS,
		newCardsPerDay: profile?.newCardsPerDay ?? DEFAULT_NEW_CARDS_PER_DAY,
		leechThreshold: profile?.leechThreshold ?? DEFAULT_LEECH_THRESHOLD,
		leechAction: profile?.leechAction ?? "tagOnly",
		cardInitialIntervalDays:
			profile?.cardInitialIntervalDays ?? DEFAULT_INITIAL_INTERVAL_DAYS,
		buryNewSiblings: profile?.buryNewSiblings ?? DEFAULT_BURY_NEW_SIBLINGS,
		buryReviewSiblings: profile?.buryReviewSiblings ?? false,
		recallEnabled: profile?.recallEnabled ?? DEFAULT_RECALL_ENABLED,
		recallHeadingLevel:
			profile?.recallHeadingLevel ?? DEFAULT_RECALL_HEADING_LEVEL,
		recallMinWords: profile?.recallMinWords ?? DEFAULT_RECALL_MIN_WORDS,
		learningAssetSchedule:
			profile?.learningAssetSchedule ?? DEFAULT_LEARNING_ASSET_SCHEDULE,
		extractSchedule: profile?.extractSchedule ?? DEFAULT_EXTRACT_SCHEDULE,
		placementType:
			profile?.priorityInheritancePolicy.placement.type ?? "aboveParent",
		placementPercentile: placementPercentileOf(
			profile?.priorityInheritancePolicy.placement,
		),
		capPriority:
			profile?.priorityInheritancePolicy.ceilingPercentile != null,
		ceilingPercentile:
			profile?.priorityInheritancePolicy.ceilingPercentile ?? 20,
	};
}

/** Drops the form-only fields, so only what the backend declares is sent. The name is edited outside the form. */
export function toRequestDto(
	values: ProfileFormValues,
	name: string,
): StudyProfileRequestDto {
	const {
		fsrsVersion: _fsrsVersion,
		placementType,
		placementPercentile,
		capPriority,
		ceilingPercentile,
		...rest
	} = values;
	return {
		...rest,
		name,
		fsrsParams: parseFsrsParams(values.fsrsParams),
		learningSteps: parseSteps(values.learningSteps),
		relearningSteps: parseSteps(values.relearningSteps),
		priorityInheritancePolicy: {
			placement: toPlacement(placementType, placementPercentile),
			ceilingPercentile:
				capPriority && placementType !== "fixedPercentile"
					? ceilingPercentile
					: null,
		},
	};
}
