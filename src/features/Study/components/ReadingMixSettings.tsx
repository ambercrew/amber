import { Group, Radio, Stack, Text } from "@mantine/core";
import RequiredNumberInput from "../../../components/RequiredNumberInput/RequiredNumberInput";
import SessionSetting from "./SessionSetting";

const MAX_CARDS = 1000;
const CARDS_INPUT_WIDTH = "5rem";

/** Picks how learning assets and extracts are spread among the cards; `cards` shows even when their priority decides. */
export default function ReadingMixSettings({
	isMixed,
	cards,
	onChange,
}: {
	isMixed: boolean;
	cards: number;
	onChange: (isMixed: boolean, cards: number) => void;
}) {
	return (
		<SessionSetting
			label="Learning assets and extracts"
			description="Where they come among the cards.">
			<Radio.Group
				aria-label="Learning assets and extracts"
				value={isMixed ? "mixed" : "priority"}
				onChange={option => onChange(option === "mixed", cards)}>
				<Stack gap="xs">
					<Radio
						value="priority"
						label="Where their priority puts them"
					/>
					<Group gap="xs" wrap="nowrap">
						<Radio value="mixed" label="One after every" />
						<RequiredNumberInput
							size="xs"
							w={CARDS_INPUT_WIDTH}
							min={1}
							max={MAX_CARDS}
							clampBehavior="strict"
							aria-label="Cards before each learning asset or extract"
							value={cards}
							onChange={typed => onChange(true, typed)}
						/>
						<Text size="sm">{cards === 1 ? "card" : "cards"}</Text>
					</Group>
				</Stack>
			</Radio.Group>
		</SessionSetting>
	);
}
