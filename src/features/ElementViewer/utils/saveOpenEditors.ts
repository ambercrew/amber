import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../managers/syncEventManager";

/** What a `PreSyncStart` listener resolves to when what was typed in its editors still isn't saved. */
export const SAVE_FAILED = "save-failed";

/** Saves what was typed in the open editors, as a sync does first; for a change that reads what's saved. Throws when that failed. */
export async function saveOpenEditors(): Promise<void> {
	const save = () =>
		defaultGlobalSyncEventManager.notifyListeners(
			ListenerType.PreSyncStart,
		);
	await save();
	// Asked again once every editor has handed its edits over, as a view may answer before its editors do.
	if ((await save()).includes(SAVE_FAILED))
		throw new Error(
			"Your last changes couldn't be saved, so nothing was changed.",
		);
}
