import { ElementId } from "../../../types/elements/elementId";

export type Placement =
	| { type: "aboveParent" }
	| { type: "belowParent" }
	| { type: "offsetFromParent"; offsetPercentile: number }
	| { type: "fixedPercentile"; percentile: number };

export type PlacementType = Placement["type"];

export interface PriorityInheritancePolicy {
	placement: Placement;
	ceilingPercentile: number | null;
}

/** What happens to a card on becoming a leech; it's tagged `leech` either way. */
export type LeechAction = "tagOnly" | "suspend";

/** When a learning asset or an extract comes back into the queue; a profile keeps one for each. */
export interface ReadingSchedule {
	initialIntervalMultiplier: number;
	initialIntervalDays: number;
	minIntervalDays: number;
}

export interface StudyProfileDto {
	id: string;
	createdAt: string;
	modifiedAt: string;
	name: string;
	isDefault: boolean;
	desiredRetention: number;
	fsrsParams: number[];
	learningSteps: string[];
	relearningSteps: string[];
	maximumIntervalDays: number;
	newCardsPerDay: number;
	leechThreshold: number;
	leechAction: LeechAction;
	cardInitialIntervalDays: number;
	buryNewSiblings: boolean;
	buryReviewSiblings: boolean;
	learningAssetSchedule: ReadingSchedule;
	extractSchedule: ReadingSchedule;
	priorityInheritancePolicy: PriorityInheritancePolicy;
	/** Whether the reader is asked to recall each section of a learning asset after reading it. */
	recallEnabled: boolean;
	/** The heading level (1 to 6) that starts a section: a heading at this level or above ends the one before. */
	recallHeadingLevel: number;
	/** The fewest words a section holds before its checkpoint; a shorter one joins the next. */
	recallMinWords: number;
}

export interface StudyProfileRequestDto {
	name: string;
	desiredRetention: number;
	fsrsParams: number[];
	learningSteps: string[];
	relearningSteps: string[];
	maximumIntervalDays: number;
	newCardsPerDay: number;
	leechThreshold: number;
	leechAction: LeechAction;
	cardInitialIntervalDays: number;
	buryNewSiblings: boolean;
	buryReviewSiblings: boolean;
	learningAssetSchedule: ReadingSchedule;
	extractSchedule: ReadingSchedule;
	priorityInheritancePolicy: PriorityInheritancePolicy;
	/** Whether the reader is asked to recall each section of a learning asset after reading it. */
	recallEnabled: boolean;
	/** The heading level (1 to 6) that starts a section: a heading at this level or above ends the one before. */
	recallHeadingLevel: number;
	/** The fewest words a section holds before its checkpoint; a shorter one joins the next. */
	recallMinWords: number;
}

export type ProfileSource = "direct" | "inherited" | "default";

export interface EffectiveProfileDto {
	profile: StudyProfileDto;
	source: ProfileSource;
	inheritedFrom: ElementId | null;
}

export interface OptimizedFsrsParamsDto {
	fsrsParams: number[];
	reviewCount: number;
}
