import {
	RecallFeedbackDto,
	RecallPointKind,
} from "../../../../../api/aiIntegration/dto/recallCoachDto";

/** Right in blue, missed in orange, wrong in red. */
export type RecallRowTone = "right" | "missed" | "wrong";

const POINTS: Record<RecallPointKind, { tone: RecallRowTone; label: string }> =
	{
		covered: { tone: "right", label: "Covered" },
		missed: { tone: "missed", label: "Missed" },
		incorrect: { tone: "wrong", label: "Not quite" },
	};

export function pointTone(kind: RecallPointKind): RecallRowTone {
	return POINTS[kind].tone;
}

export function pointLabel(kind: RecallPointKind): string {
	return POINTS[kind].label;
}

/** "1 covered · 2 missed · 1 not quite", for a collapsed feedback step. */
export function feedbackSummary(feedback: RecallFeedbackDto): string {
	const parts = (Object.keys(POINTS) as RecallPointKind[])
		.map(kind => {
			const count = feedback.points.filter(
				point => point.kind === kind,
			).length;
			return count > 0
				? `${count} ${POINTS[kind].label.toLowerCase()}`
				: null;
		})
		.filter(part => part !== null);
	return parts.length > 0 ? parts.join(" · ") : "Nothing to point out";
}
