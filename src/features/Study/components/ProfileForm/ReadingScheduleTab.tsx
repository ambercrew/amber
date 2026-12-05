import { Divider, NumberInput, Stack } from "@mantine/core";
import { UseFormReturnType } from "@mantine/form";
import FieldLabel from "../../../../components/FieldLabel/FieldLabel";
import {
	MAX_INTERVAL_MULTIPLIER,
	MAX_MAXIMUM_INTERVAL_DAYS,
	ProfileFormValues,
	ReadingScheduleField,
} from "./profileFormValues";

interface ReadingScheduleTabProps {
	form: UseFormReturnType<ProfileFormValues>;
	schedule: ReadingScheduleField;
}

const ELEMENTS: Record<ReadingScheduleField, string> = {
	learningAssetSchedule: "learning assets",
	extractSchedule: "extracts",
};

/** When learning assets, or extracts, come back into the queue. */
function ReadingScheduleTab({ form, schedule }: ReadingScheduleTabProps) {
	const elements = ELEMENTS[schedule];
	return (
		<Stack gap="sm">
			<Divider label="Scheduling" labelPosition="left" />
			<NumberInput
				label={
					<FieldLabel
						label="Initial interval (days)"
						tooltip={`Days until the first due date for ${elements} created under this profile.`}
					/>
				}
				min={0}
				max={MAX_MAXIMUM_INTERVAL_DAYS}
				step={1}
				{...form.getInputProps(`${schedule}.initialIntervalDays`)}
			/>
			<NumberInput
				label={
					<FieldLabel
						label="Initial interval multiplier"
						tooltip={`Starting multiplier applied to the interval each time one of the ${elements} is revisited. Copied onto each when it's created; editing this afterwards only affects new ones.`}
					/>
				}
				min={0}
				max={MAX_INTERVAL_MULTIPLIER}
				step={0.1}
				decimalScale={2}
				{...form.getInputProps(`${schedule}.initialIntervalMultiplier`)}
			/>
			<NumberInput
				label={
					<FieldLabel
						label="Min interval (days)"
						tooltip={`Floor applied to computed intervals, so ${elements} are never scheduled sooner than this.`}
					/>
				}
				min={0}
				max={MAX_MAXIMUM_INTERVAL_DAYS}
				step={1}
				{...form.getInputProps(`${schedule}.minIntervalDays`)}
			/>
		</Stack>
	);
}

export default ReadingScheduleTab;
