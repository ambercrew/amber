import { Button, Stack, Text } from "@mantine/core";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";
import { promptStarters } from "../utils/promptStarters";

interface EmptyChatProps {
	disabled?: boolean;
	onAsk: (prompt: string) => void;
}

/** What a chat shows before its first message: things to ask about what's open, sent with a click. */
function EmptyChat({ disabled, onAsk }: EmptyChatProps) {
	const starters = promptStarters(useAppSelector(selectCurrentElement));

	return (
		<Stack flex={1} mih={0} px="md" style={{ overflowY: "auto" }}>
			{/* Auto margins center it, but unlike `justify` keep its top in reach when it overflows. */}
			<Stack gap="xs" my="auto" align="center">
				<Text size="sm" c="dimmed" ta="center">
					Ask a question to start a conversation.
				</Text>
				{starters.map(starter => (
					<Button
						key={starter}
						variant="default"
						size="xs"
						disabled={disabled}
						onClick={() => onAsk(starter)}>
						{starter}
					</Button>
				))}
			</Stack>
		</Stack>
	);
}

export default EmptyChat;
