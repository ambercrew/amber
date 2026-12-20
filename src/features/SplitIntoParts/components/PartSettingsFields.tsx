import {
	Checkbox,
	NumberInput,
	Select,
	SimpleGrid,
	Stack,
} from "@mantine/core";
import { LearningAssetPartSettings } from "../../../types/elements/learningAssetPartSettings";

const NO_HEADINGS = "none";

interface PartSettingsFieldsProps {
	settings: LearningAssetPartSettings;
	/** The heading levels in the text, highest first. */
	headingLevels: number[];
	hasHorizontalRules: boolean;
	onChange: (changes: Partial<LearningAssetPartSettings>) => void;
}

/** Where to split the text, and how short a part may be. */
function PartSettingsFields({
	settings,
	headingLevels,
	hasHorizontalRules,
	onChange,
}: PartSettingsFieldsProps) {
	const headingOptions = [
		{ value: NO_HEADINGS, label: "No headings" },
		...headingLevels.map(level => ({
			value: level.toString(),
			label:
				level === headingLevels[0]
					? `Heading ${level}`
					: `Heading ${level} and above`,
		})),
	];

	return (
		<Stack gap="sm">
			<SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
				<Select
					label="Split at"
					allowDeselect={false}
					disabled={headingLevels.length === 0}
					value={settings.headingLevel?.toString() ?? NO_HEADINGS}
					data={headingOptions}
					onChange={value =>
						onChange({
							headingLevel:
								value === NO_HEADINGS ? null : Number(value),
						})
					}
				/>
				<NumberInput
					label="Join parts shorter than"
					suffix=" words"
					min={0}
					allowDecimal={false}
					allowNegative={false}
					value={settings.minWords}
					onChange={value =>
						onChange({ minWords: Number(value) || 0 })
					}
				/>
			</SimpleGrid>
			{hasHorizontalRules && (
				<Checkbox
					label="Also split at horizontal lines"
					checked={settings.atHorizontalRules}
					onChange={event =>
						onChange({
							atHorizontalRules: event.currentTarget.checked,
						})
					}
				/>
			)}
		</Stack>
	);
}

export default PartSettingsFields;
