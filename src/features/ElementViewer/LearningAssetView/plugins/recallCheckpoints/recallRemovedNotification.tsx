import { Button, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { SectionKey } from "../../../../../api/recall/dto/recallSectionDto";

const UNDO_AUTO_CLOSE_IN_MILLISECONDS = 6000;

/** Confirms a removed checkpoint with an Undo button, as the checkpoint itself is gone from the text. */
export function showRecallRemovedNotification(
	sectionKey: SectionKey,
	onUndo: () => void,
) {
	const id = `recall-removed-${sectionKey}`;
	notifications.hide(id);
	notifications.show({
		id,
		autoClose: UNDO_AUTO_CLOSE_IN_MILLISECONDS,
		message: (
			<Group justify="space-between" wrap="nowrap">
				<Text size="sm">Recall checkpoint removed</Text>
				<Button
					size="compact-sm"
					variant="subtle"
					onClick={() => {
						notifications.hide(id);
						onUndo();
					}}>
					Undo
				</Button>
			</Group>
		),
	});
}
