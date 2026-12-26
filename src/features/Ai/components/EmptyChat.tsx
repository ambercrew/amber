import { Button, Stack, Text } from "@mantine/core";
import { COMPACT_SPACING } from "../../../components/FloatingMenuBar/floatingMenuBarItems";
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
		<Stack
			flex={1}
			mih={0}
			pl="md"
			// Into the panel's padding, so a scrollbar is at its edge.
			pr="calc(var(--mantine-spacing-md) + var(--mantine-spacing-sm))"
			mr="calc(-1 * var(--mantine-spacing-sm))"
			style={{ overflowY: "auto" }}>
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
						// Wraps where the panel is too narrow for one line.
						h="auto"
						mih="var(--button-height)"
						py={COMPACT_SPACING}
						styles={{
							label: {
								whiteSpace: "normal",
								lineHeight: "var(--mantine-line-height-xs)",
							},
						}}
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
