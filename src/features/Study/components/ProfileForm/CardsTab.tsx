import {
	Button,
	Checkbox,
	Divider,
	Group,
	NumberInput,
	Select,
	SimpleGrid,
	Stack,
	Text,
	Textarea,
	TextInput,
} from "@mantine/core";
import { UseFormReturnType } from "@mantine/form";
import { MagicWandIcon } from "@phosphor-icons/react";
import { FsrsVersion } from "../../../../api/study/dto/fsrsVersion";
import FieldLabel from "../../../../components/FieldLabel/FieldLabel";
import {
	FSRS_DEFAULT_PARAMS,
	FSRS_VERSION_OPTIONS,
} from "../../utils/fsrsVersion";
import {
	DEFAULT_MAXIMUM_INTERVAL_DAYS,
	formatFsrsParams,
	LEECH_ACTION_OPTIONS,
	MAX_LEECH_THRESHOLD,
	MAX_MAXIMUM_INTERVAL_DAYS,
	MAX_NEW_CARDS_PER_DAY,
	ProfileFormValues,
} from "./profileFormValues";
import { FsrsOptimization } from "./useFsrsOptimization";

interface CardsTabProps {
	form: UseFormReturnType<ProfileFormValues>;
	/** `null` while creating a profile, which has no review history to optimize on. */
	optimization: FsrsOptimization | null;
}

/** How cards and clozes are reviewed, using FSRS. */
function CardsTab({ form, optimization }: CardsTabProps) {
	// One version's weights mean nothing to the other, so a switch swaps them: back to the saved ones, else the defaults.
	function changeFsrsVersion(version: FsrsVersion) {
		const saved = form.getInitialValues();
		form.setFieldValue("fsrsVersion", version);
		form.setFieldValue(
			"fsrsParams",
			saved.fsrsVersion === version
				? saved.fsrsParams
				: formatFsrsParams(FSRS_DEFAULT_PARAMS[version]),
		);
	}

	return (
		<Stack gap="md">
			<Stack gap="sm">
				<Divider label="New cards" labelPosition="left" />
				<SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
					<NumberInput
						label={
							<FieldLabel
								label="New cards per day"
								tooltip="The most new cards that can show up each day. A low number stops a big batch of new cards from piling up as reviews later on. Set to 0 to pause new cards."
							/>
						}
						min={0}
						max={MAX_NEW_CARDS_PER_DAY}
						step={1}
						allowDecimal={false}
						allowNegative={false}
						{...form.getInputProps("newCardsPerDay")}
					/>
					<NumberInput
						label={
							<FieldLabel
								label="Initial interval (days)"
								tooltip="Days until a card created under this profile is first due. 0 makes it due today."
							/>
						}
						min={0}
						step={1}
						allowNegative={false}
						{...form.getInputProps("cardInitialIntervalDays")}
					/>
				</SimpleGrid>
				<TextInput
					label={
						<FieldLabel
							label="Learning steps"
							tooltip="Same-day intervals a new card repeats before entering the long-term review schedule, separated by spaces (e.g. 1m 10m). Leave empty to skip them and let FSRS schedule new cards directly."
						/>
					}
					placeholder="None"
					{...form.getInputProps("learningSteps")}
				/>
			</Stack>
			<Stack gap="sm">
				<Divider label="Scheduling" labelPosition="left" />
				<SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
					<NumberInput
						label={
							<FieldLabel
								label="Desired retention"
								tooltip="The probability of recall FSRS aims for when scheduling cards. Higher retention means more frequent reviews."
							/>
						}
						min={0.7}
						max={0.99}
						step={0.01}
						decimalScale={2}
						{...form.getInputProps("desiredRetention")}
					/>
					<NumberInput
						label={
							<FieldLabel
								label="Maximum interval (days)"
								tooltip={`The longest a card can go between reviews, however well you know it. The default, ${DEFAULT_MAXIMUM_INTERVAL_DAYS} days (100 years), leaves it to FSRS.`}
							/>
						}
						min={1}
						max={MAX_MAXIMUM_INTERVAL_DAYS}
						step={1}
						allowDecimal={false}
						allowNegative={false}
						{...form.getInputProps("maximumIntervalDays")}
					/>
				</SimpleGrid>
			</Stack>
			<Stack gap="sm">
				<Divider label="Forgotten cards" labelPosition="left" />
				<Stack gap="sm">
					<TextInput
						label={
							<FieldLabel
								label="Relearning steps"
								tooltip="Same-day intervals a card repeats after being rated Again before returning to the long-term review schedule, separated by spaces (e.g. 10m). Leave empty to skip them and let FSRS reschedule lapsed cards directly."
							/>
						}
						placeholder="None"
						{...form.getInputProps("relearningSteps")}
					/>
					<SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
						<NumberInput
							label={
								<FieldLabel
									label="Leech threshold"
									tooltip="After you forget a card this many times, it's tagged “leech” and Amber offers you to rewrite it. With 8, that happens on the 8th time, then the 12th, 16th and so on. Set to 0 to turn it off."
								/>
							}
							min={0}
							max={MAX_LEECH_THRESHOLD}
							step={1}
							allowDecimal={false}
							allowNegative={false}
							{...form.getInputProps("leechThreshold")}
						/>
						<Select
							label={
								<FieldLabel
									label="Leech action"
									tooltip="What happens to a leech. Tag only: it keeps showing up in your reviews. Tag and suspend: it stops showing up until you set its status back to Active."
								/>
							}
							data={LEECH_ACTION_OPTIONS}
							allowDeselect={false}
							disabled={form.values.leechThreshold === 0}
							{...form.getInputProps("leechAction")}
						/>
					</SimpleGrid>
				</Stack>
			</Stack>
			<Stack gap="sm">
				<Divider label="Siblings" labelPosition="left" />
				<SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
					<Checkbox
						label={
							<FieldLabel
								label="Bury new siblings"
								tooltip="A new card waits for the next day when another card from its image occlusion or extract was reviewed today or comes before it in today's queue, so cards that give each other away don't follow one another."
							/>
						}
						{...form.getInputProps("buryNewSiblings", {
							type: "checkbox",
						})}
					/>
					<Checkbox
						label={
							<FieldLabel
								label="Bury review siblings"
								tooltip="A card due for review waits for the next day when another card from its image occlusion or extract was reviewed today or comes before it in today's queue."
							/>
						}
						{...form.getInputProps("buryReviewSiblings", {
							type: "checkbox",
						})}
					/>
				</SimpleGrid>
			</Stack>
			<Stack gap="sm">
				<Divider label="Advanced" labelPosition="left" />
				<Select
					label={
						<FieldLabel
							label="FSRS version"
							tooltip="The FSRS model that schedules cards. FSRS-7 also models short-term memory, so it can schedule same-day reviews and may skip learning steps it finds too short. Switching replaces the weights below with the new version's, as weights only fit the version they were trained for."
						/>
					}
					data={FSRS_VERSION_OPTIONS}
					allowDeselect={false}
					disabled={optimization?.isOptimizing}
					value={form.values.fsrsVersion}
					onChange={value => {
						if (value) changeFsrsVersion(value as FsrsVersion);
					}}
				/>
				<Stack gap={4}>
					<Textarea
						label={
							<FieldLabel
								label="FSRS weights"
								tooltip="Advanced: the FSRS model weights used to schedule cards. Leave as-is unless you know what you're doing, or use Optimize to train them on your own review history."
							/>
						}
						autosize
						minRows={2}
						// Locked while optimizing so the result can't overwrite an edit.
						disabled={optimization?.isOptimizing}
						{...form.getInputProps("fsrsParams")}
					/>
					{optimization && (
						<Group gap="xs" wrap="nowrap">
							<Button
								type="button"
								variant="default"
								size="xs"
								leftSection={<MagicWandIcon />}
								loading={optimization.isOptimizing}
								onClick={() => void optimization.optimize()}>
								Optimize
							</Button>
							{optimization.errorMessage && (
								<Text size="xs" c="red">
									{optimization.errorMessage}
								</Text>
							)}
							{optimization.reviewCount !== null && (
								<Text size="xs" c="dimmed">
									Trained on {optimization.reviewCount}{" "}
									reviews. Save to apply.
								</Text>
							)}
						</Group>
					)}
				</Stack>
			</Stack>
		</Stack>
	);
}

export default CardsTab;
