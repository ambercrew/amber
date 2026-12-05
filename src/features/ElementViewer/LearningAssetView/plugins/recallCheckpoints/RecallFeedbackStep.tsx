import { Group, Loader, Stack, Text } from "@mantine/core";
import { RecallFeedbackDto } from "../../../../../api/aiIntegration/dto/recallCoachDto";
import RecallPointRow from "./RecallPointRow";
import { pointLabel, pointTone } from "./recallTones";
import { RecallCheckpoint } from "./useRecallCheckpoint";

interface RecallFeedbackStepProps {
	checkpoint: RecallCheckpoint;
	feedback: RecallFeedbackDto | null;
}

/** The AI's check of one try: what was covered, missed or wrong, each with the passage to restudy or extract. */
export default function RecallFeedbackStep({
	checkpoint,
	feedback,
}: RecallFeedbackStepProps) {
	if (!feedback)
		return checkpoint.pending ? (
			<Group gap="xs">
				<Loader size="xs" />
				<Text size="sm" c="dimmed">
					Checking what you wrote against the text…
				</Text>
			</Group>
		) : (
			<Text size="sm" c="dimmed">
				No feedback on this try.
			</Text>
		);

	return (
		<Stack gap="md">
			{feedback.summary && <Text size="sm">{feedback.summary}</Text>}
			{feedback.points.map((point, index) => (
				<RecallPointRow
					key={index}
					tone={pointTone(point.kind)}
					label={pointLabel(point.kind)}
					text={point.point}
					quote={point.quote}
					// Every passage is selected, so the reader sees where it is; only a gap's needs extracting.
					showInTextLabel={
						point.kind === "covered"
							? "Select in text →"
							: "Select in text to extract →"
					}
					onShowInText={() => checkpoint.showInText(point)}
				/>
			))}
		</Stack>
	);
}
