import { notifications, notificationsStore } from "@mantine/notifications";
import PriorityUndoMessage from "./PriorityUndoMessage";

const UNDO_AUTO_CLOSE_IN_MILLISECONDS = 10_000;
const NOTIFICATION_ID_PREFIX = "bulk-priority-undo-";

/** Confirms a bulk priority change with an Undo button, replacing any earlier one, which it outdates. */
export function showPriorityUndoNotification(
	count: number,
	onUndo: () => void,
) {
	notifications.updateState(notificationsStore, shown =>
		shown.filter(({ id }) => !id?.startsWith(NOTIFICATION_ID_PREFIX)),
	);
	// A new id each time, or this one would take over the earlier one's timer and outdated Undo.
	const id = `${NOTIFICATION_ID_PREFIX}${crypto.randomUUID()}`;
	notifications.show({
		id,
		autoClose: UNDO_AUTO_CLOSE_IN_MILLISECONDS,
		message: (
			<PriorityUndoMessage
				count={count}
				onUndo={() => {
					notifications.hide(id);
					onUndo();
				}}
			/>
		),
	});
}
