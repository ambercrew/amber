import { useCallback } from "react";
import { useNavigate } from "react-router";
import { notifications, notificationsStore } from "@mantine/notifications";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { paths } from "../../../paths";
import { ElementId } from "../../../types/elements/elementId";
import ElementCreatedMessage from "../components/ElementCreatedMessage";
import { trashMadeElements } from "../utils/elementHistoryEffects";
import { removeHighlights } from "../utils/removeHighlights";

const NOTIFICATION_ID_PREFIX = "element-created.";
const UNDO_AUTO_CLOSE_IN_MILLISECONDS = 6000;

const notificationId = ({ id }: ElementId) => NOTIFICATION_ID_PREFIX + id;

/** Hides an element's confirmation, once it was undone some other way. */
export function hideElementCreatedNotification(elementId: ElementId) {
	notifications.hide(notificationId(elementId));
}

function hideElementCreatedNotifications() {
	const { notifications: shown, queue } = notificationsStore.getState();
	for (const { id } of [...shown, ...queue])
		if (id?.startsWith(NOTIFICATION_ID_PREFIX)) notifications.hide(id);
}

interface CreatedElement {
	elementId: ElementId;
	/** The element it was made from. */
	source: ElementId;
	message: string;
	/** What else Undo does, besides removing the highlights and trashing the element. */
	onUndo?: () => void;
}

/** Confirms an element made where the editor's own undo can't reach, with Open and Undo; the latest replaces any earlier one. */
export function useElementCreatedNotification() {
	const dispatch = useAppDispatch();
	const navigate = useNavigate();

	return useCallback(
		({ elementId, source, message, onUndo }: CreatedElement) => {
			const hide = () => hideElementCreatedNotification(elementId);
			hideElementCreatedNotifications();
			notifications.show({
				id: notificationId(elementId),
				autoClose: UNDO_AUTO_CLOSE_IN_MILLISECONDS,
				message: (
					<ElementCreatedMessage
						message={message}
						source={source}
						onOpen={() => {
							hide();
							void navigate(
								paths.element(elementId.type, elementId.id),
							);
						}}
						onUndo={() => {
							hide();
							void trashMadeElements(dispatch, [elementId]).then(
								trashed => {
									// Still there, it keeps its highlights.
									if (trashed.length === 0) return;
									dispatch(
										removeHighlights(source, {
											highlightIds: [elementId.id],
											trashed,
										}),
									);
									onUndo?.();
								},
							);
						}}
					/>
				),
			});
		},
		[dispatch, navigate],
	);
}
