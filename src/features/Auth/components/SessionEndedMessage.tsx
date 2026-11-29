import { Button, Group, Stack, Text } from "@mantine/core";

interface SessionEndedMessageProps {
	onSignIn: () => void;
}

function SessionEndedMessage({ onSignIn }: SessionEndedMessageProps) {
	return (
		<Stack gap="xs">
			<Text size="sm">
				Your session has ended. Your data stay on this device; sign in
				again to keep syncing them.
			</Text>
			<Group justify="flex-end">
				<Button size="xs" onClick={onSignIn}>
					Sign in
				</Button>
			</Group>
		</Stack>
	);
}

export default SessionEndedMessage;
