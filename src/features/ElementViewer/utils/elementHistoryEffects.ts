import { notifications } from "@mantine/notifications";
import { HistoryEffect } from "../../../components/Editor/plugins/HistoryPlugin/HistoryEffectsExtension";
import { AppDispatch } from "../../../stores/store";
import {
	restoreElementAction,
	trashElementAction,
} from "../../../stores/trash/trashActions";
import { ElementId } from "../../../types/elements/elementId";

/** Trashes elements made from highlights, telling the reader of any that fails. Resolves to those trashed. */
export async function trashMadeElements(
	dispatch: AppDispatch,
	elementIds: ElementId[],
): Promise<ElementId[]> {
	const trashed: ElementId[] = [];
	for (const elementId of elementIds)
		if (await dispatch(trashElementAction(elementId)))
			trashed.push(elementId);
		else
			notifications.show({
				message: `Couldn't move the ${elementId.type} made from this highlight to the trash.`,
				color: "red",
			});
	return trashed;
}

/** Restores elements made from highlights, telling the reader of any that fails. Resolves to those restored. */
export async function restoreMadeElements(
	dispatch: AppDispatch,
	elementIds: ElementId[],
): Promise<ElementId[]> {
	const restored: ElementId[] = [];
	for (const elementId of elementIds)
		if (await dispatch(restoreElementAction(elementId)))
			restored.push(elementId);
		else
			notifications.show({
				message: `Couldn't restore the ${elementId.type} made from this highlight.`,
				color: "red",
			});
	return restored;
}

/** For an edit that made an element: undoing it trashes the element. `created` resolves to whether it was made. */
export function elementCreatedEffect(
	dispatch: AppDispatch,
	elementId: ElementId,
	created: Promise<boolean>,
): HistoryEffect {
	return {
		undo: async () => {
			if (await created) await trashMadeElements(dispatch, [elementId]);
		},
		redo: async () => {
			if (await created) await restoreMadeElements(dispatch, [elementId]);
		},
	};
}
