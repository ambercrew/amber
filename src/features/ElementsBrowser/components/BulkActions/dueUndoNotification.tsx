import { Button, Group, Text } from "@mantine/core";
import { notifications, notificationsStore } from "@mantine/notifications";
import { countNoun } from "../../../../utils/countNoun";

const UNDO_AUTO_CLOSE_IN_MILLISECONDS = 10_000;
const NOTIFICATION_ID_PREFIX = "bulk-due-undo-";

/** Confirms a spread of due dates with an Undo button, replacing any earlier one. */
export function showDueUndoNotification(count: number, onUndo: () => void) {
	notifications.updateState(notificationsStore, shown =>
		shown.filter(({ id }) => !id?.startsWith(NOTIFICATION_ID_PREFIX)),
	);
	const id = `${NOTIFICATION_ID_PREFIX}${crypto.randomUUID()}`;
	notifications.show({
		id,
		autoClose: UNDO_AUTO_CLOSE_IN_MILLISECONDS,
		message: (
			<Group justify="space-between" wrap="nowrap">
				<Text size="sm">
					Due dates spread for {countNoun(count, "element")}
				</Text>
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
