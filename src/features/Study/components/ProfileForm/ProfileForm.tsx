import { useState } from "react";
import { Button, Divider, Stack, Tabs, Text } from "@mantine/core";
import ModalActions from "../../../../components/AppModal/ModalActions";
import { useForm } from "@mantine/form";
import { updateStudyProfile } from "../../../../api/study/api/studyProfileApi";
import { StudyProfileDto } from "../../../../api/study/dto/studyProfileDto";
import CardsTab from "./CardsTab";
import QueueTab from "./QueueTab";
import ReadingScheduleTab from "./ReadingScheduleTab";
import RecallCheckpointsFields from "./RecallCheckpointsFields";
import { useFsrsOptimization } from "./useFsrsOptimization";
import {
	VIEW_SLIDE_OFFSET_PX,
	VIEW_TRANSITION_DURATION_MS,
} from "../../../../config/motion";
import { useViewReveal } from "../../../../hooks/useViewReveal";
import {
	fsrsParamCount,
	initialValues,
	isValidFsrsParams,
	isValidCount,
	isValidInitialInterval,
	isValidIntervalMultiplier,
	isValidMaximumInterval,
	MAX_INTERVAL_MULTIPLIER,
	MAX_LEECH_THRESHOLD,
	MAX_RECALL_MIN_WORDS,
	MAX_MAXIMUM_INTERVAL_DAYS,
	MAX_NEW_CARDS_PER_DAY,
	isValidSteps,
	ProfileFormValues,
	toRequestDto,
} from "./profileFormValues";

interface ProfileFormProps {
	profile: StudyProfileDto;
	onSaved: () => void;
	onSubmitted: () => void;
}

type TabValue = "learningAssets" | "extracts" | "cards" | "queue";

const TABS: { value: TabValue; label: string; description: string }[] = [
	{
		value: "learningAssets",
		label: "Learning assets",
		description:
			"When learning assets come back into the queue, and the recall checkpoints while reading them.",
	},
	{
		value: "extracts",
		label: "Extracts",
		description: "When extracts come back into the queue.",
	},
	{
		value: "cards",
		label: "Cards",
		description: "How cards and clozes are reviewed, using FSRS.",
	},
	{
		value: "queue",
		label: "Queue",
		description: "Where new extracts and cards land in the priority queue.",
	},
];

// Which tab owns each validated field, by its form path, so a failed submit can reveal the error
// rather than leaving it on a tab the user isn't looking at.
const FIELD_TABS: Partial<Record<string, TabValue>> = {
	"learningAssetSchedule.initialIntervalDays": "learningAssets",
	"learningAssetSchedule.initialIntervalMultiplier": "learningAssets",
	"learningAssetSchedule.minIntervalDays": "learningAssets",
	recallMinWords: "learningAssets",
	"extractSchedule.initialIntervalDays": "extracts",
	"extractSchedule.initialIntervalMultiplier": "extracts",
	"extractSchedule.minIntervalDays": "extracts",
	desiredRetention: "cards",
	fsrsParams: "cards",
	learningSteps: "cards",
	relearningSteps: "cards",
	maximumIntervalDays: "cards",
	newCardsPerDay: "cards",
	cardInitialIntervalDays: "cards",
	leechThreshold: "cards",
	placementPercentile: "queue",
	ceilingPercentile: "queue",
};

function initialIntervalError(value: number | string): string | null {
	return isValidInitialInterval(value)
		? null
		: `Enter a number of days from 0 to ${MAX_MAXIMUM_INTERVAL_DAYS}`;
}

const readingScheduleRules = {
	initialIntervalDays: initialIntervalError,
	initialIntervalMultiplier: (value: number | string) =>
		isValidIntervalMultiplier(value)
			? null
			: `Enter a number from 0 to ${MAX_INTERVAL_MULTIPLIER}`,
	// Bounded like the initial interval, so a due date can't overflow.
	minIntervalDays: initialIntervalError,
};

function ProfileForm({ profile, onSaved, onSubmitted }: ProfileFormProps) {
	const [tab, setTab] = useState<TabValue>(TABS[0].value);
	// A later tab slides in from the right, an earlier one from the left.
	const [tabDirection, setTabDirection] = useState<1 | -1>(1);
	function selectTab(next: TabValue) {
		const index = (value: TabValue) =>
			TABS.findIndex(candidate => candidate.value === value);
		setTabDirection(index(next) < index(tab) ? -1 : 1);
		setTab(next);
	}
	const tabStyle = useViewReveal(tab, {
		offsetX: tabDirection * VIEW_SLIDE_OFFSET_PX,
		durationMs: VIEW_TRANSITION_DURATION_MS,
	});
	const form = useForm<ProfileFormValues>({
		initialValues: initialValues(profile),
		validate: {
			fsrsParams: (value, values) =>
				isValidFsrsParams(value, values.fsrsVersion)
					? null
					: `Enter exactly ${fsrsParamCount(values.fsrsVersion)} comma-separated numbers`,
			learningSteps: value =>
				isValidSteps(value)
					? null
					: "Each space-separated step must be a number followed by m, h or d (e.g. 1m 10m 1d)",
			relearningSteps: value =>
				isValidSteps(value)
					? null
					: "Each space-separated step must be a number followed by m, h or d (e.g. 1m 10m 1d)",
			maximumIntervalDays: value =>
				isValidMaximumInterval(value)
					? null
					: `Enter a whole number of days from 1 to ${MAX_MAXIMUM_INTERVAL_DAYS}`,
			learningAssetSchedule: readingScheduleRules,
			extractSchedule: readingScheduleRules,
			cardInitialIntervalDays: initialIntervalError,
			newCardsPerDay: value =>
				isValidCount(value, MAX_NEW_CARDS_PER_DAY)
					? null
					: `Enter a whole number from 0 to ${MAX_NEW_CARDS_PER_DAY}`,
			leechThreshold: value =>
				isValidCount(value, MAX_LEECH_THRESHOLD)
					? null
					: `Enter a whole number from 0 to ${MAX_LEECH_THRESHOLD}`,
			recallMinWords: value =>
				isValidCount(value, MAX_RECALL_MIN_WORDS)
					? null
					: `Enter a whole number of words from 0 to ${MAX_RECALL_MIN_WORDS}`,
		},
	});

	const optimization = useFsrsOptimization(form, profile.id);

	async function handleSubmit(values: ProfileFormValues) {
		await updateStudyProfile(
			profile.id,
			toRequestDto(values, profile.name),
		);
		onSaved();
		onSubmitted();
	}

	function handleErrors(errors: typeof form.errors) {
		const firstInvalid = Object.keys(errors)[0];
		const owner = firstInvalid && FIELD_TABS[firstInvalid];
		if (owner) selectTab(owner);
	}

	return (
		<form
			onSubmit={form.onSubmit(
				values => void handleSubmit(values),
				handleErrors,
			)}
			style={{
				display: "flex",
				flexDirection: "column",
				flex: 1,
				minHeight: 0,
			}}>
			<Stack gap="sm" flex={1} mih={0}>
				{/* Only the open tab scrolls, keeping the buttons at the bottom. */}
				<Tabs
					value={tab}
					onChange={value => value && selectTab(value as TabValue)}
					style={{
						display: "flex",
						flexDirection: "column",
						flex: 1,
						minHeight: 0,
					}}>
					<Tabs.List grow>
						{TABS.map(({ value, label }) => (
							<Tabs.Tab key={value} value={value}>
								{label}
							</Tabs.Tab>
						))}
					</Tabs.List>

					{TABS.map(({ value, description }) => (
						// Hides the sideways slide so it doesn't flash a scrollbar; the gutter keeps focus rings visible.
						<Tabs.Panel
							key={value}
							value={value}
							pt="sm"
							pb={4}
							mx={-4}
							px={4}
							style={{
								flex: 1,
								minHeight: 0,
								overflowX: "hidden",
								overflowY: "auto",
							}}>
							<Stack gap="sm" style={tabStyle}>
								<Text size="sm" c="dimmed">
									{description}
								</Text>
								{value === "cards" && (
									<CardsTab
										form={form}
										optimization={optimization}
									/>
								)}
								{value === "learningAssets" && (
									<>
										<ReadingScheduleTab
											form={form}
											schedule="learningAssetSchedule"
										/>
										<RecallCheckpointsFields form={form} />
									</>
								)}
								{value === "extracts" && (
									<ReadingScheduleTab
										form={form}
										schedule="extractSchedule"
									/>
								)}
								{value === "queue" && <QueueTab form={form} />}
							</Stack>
						</Tabs.Panel>
					))}
				</Tabs>

				<Divider />

				<ModalActions>
					<Button type="submit" size="sm">
						Save
					</Button>
				</ModalActions>
			</Stack>
		</form>
	);
}

export default ProfileForm;
