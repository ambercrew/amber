import {
	Divider,
	Group,
	Input,
	NumberInput,
	SegmentedControl,
	SimpleGrid,
	Stack,
	Switch,
} from "@mantine/core";
import { UseFormReturnType } from "@mantine/form";
import FieldInfoIcon from "../../../../components/FieldLabel/FieldInfoIcon";
import FieldLabel from "../../../../components/FieldLabel/FieldLabel";
import {
	MAX_RECALL_MIN_WORDS,
	ProfileFormValues,
	RECALL_HEADING_LEVEL_OPTIONS,
} from "./profileFormValues";

interface LearningAssetsAndExtractsTabProps {
	form: UseFormReturnType<ProfileFormValues>;
}

/** When learning assets and extracts come back into the queue, and the recall checkpoints while reading them. */
function LearningAssetsAndExtractsTab({
	form,
}: LearningAssetsAndExtractsTabProps) {
	const recallEnabled = form.getValues().recallEnabled;

	return (
		<Stack gap="md">
			<Stack gap="sm">
				<Divider label="Scheduling" labelPosition="left" />
				<NumberInput
					label={
						<FieldLabel
							label="Initial interval (days)"
							tooltip="Days until the first due date for learning assets and extracts created under this profile."
						/>
					}
					min={0}
					step={1}
					{...form.getInputProps("initialIntervalDays")}
				/>
				<NumberInput
					label={
						<FieldLabel
							label="Initial interval multiplier"
							tooltip="Starting multiplier applied to the interval each time an incremental learning asset or extract is revisited. Copied onto each learning asset/extract when it's created; editing this afterwards only affects newly created ones."
						/>
					}
					min={0}
					step={0.1}
					decimalScale={2}
					{...form.getInputProps("initialIntervalMultiplier")}
				/>
				<NumberInput
					label={
						<FieldLabel
							label="Min interval (days)"
							tooltip="Floor applied to computed intervals, so incremental learning asset items are never scheduled sooner than this."
						/>
					}
					min={0}
					step={1}
					{...form.getInputProps("minIntervalDays")}
				/>
			</Stack>

			<Stack gap="sm">
				<Divider label="Recall checkpoints" labelPosition="left" />
				<Group gap={4}>
					<Switch
						label="Ask me to recall at the end of sections"
						{...form.getInputProps("recallEnabled", {
							type: "checkbox",
						})}
					/>
					<FieldInfoIcon tooltip="After each section of a learning asset, a box asks you to write down what you remember with the text hidden. Recalling what you read makes it stick far better than reading it again. You can always skip it." />
				</Group>
				<SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
					<Input.Wrapper
						label={
							<FieldLabel
								label="A section ends at"
								tooltip="The heading level that starts a new section. With H2, every H1 or H2 heading ends the section before it, and H3 headings stay inside it."
							/>
						}>
						<SegmentedControl
							fullWidth
							disabled={!recallEnabled}
							data={RECALL_HEADING_LEVEL_OPTIONS}
							value={String(form.getValues().recallHeadingLevel)}
							onChange={value =>
								form.setFieldValue(
									"recallHeadingLevel",
									Number(value),
								)
							}
						/>
					</Input.Wrapper>
					<NumberInput
						label={
							<FieldLabel
								label="Words between checkpoints"
								tooltip="A checkpoint comes at the end of a section once at least this many words have been read since the last one. Shorter sections join the next, so every part is recalled, and long ones are split at their subheadings. 600 words is about three minutes of reading."
							/>
						}
						// Left enabled while it's invalid, as the form checks it even with recall off.
						disabled={!recallEnabled && !form.errors.recallMinWords}
						min={0}
						max={MAX_RECALL_MIN_WORDS}
						step={50}
						allowDecimal={false}
						allowNegative={false}
						{...form.getInputProps("recallMinWords")}
					/>
				</SimpleGrid>
			</Stack>
		</Stack>
	);
}

export default LearningAssetsAndExtractsTab;
