import { useCallback, useEffect, useRef } from "react";
import { addListener } from "@reduxjs/toolkit";
import { notifications } from "@mantine/notifications";
import { findLearningAssetHighlights } from "../../../../../api/elements/api/elementsApi";
import useApi from "../../../../../hooks/useApi";
import useAppDispatch from "../../../../../hooks/useAppDispatch";
import { collectedPiecesCommitted } from "../../../../../stores/collectedPieces/collectedPiecesReducer";
import {
	addPendingSourceEdits,
	dropPendingSourceEdits,
	isSourceEditSaved,
	loadPendingSourceEdits,
	SourceEdit,
} from "../../../utils/pendingSourceEdits";
import { useReaderCore } from "../../core/readerCoreContext";
import { useRemoveHighlightsCommand } from "../../../hooks/useRemoveHighlightsCommand";
import { ApplySourceEdit, RegisterEditor } from "../../../collect/collectHost";
import { useHighlightGroups } from "../../../collect/useHighlightGroups";

const KEEP_MOUNTED_OWNER = "collect";

/**
 * Carries out the learning asset's pending source edits, mounting the splits they're in one at a time, and
 * picks up any left from an earlier visit. Returns how a split registers to be edited.
 */
export function useSourceEdits(): RegisterEditor {
	const {
		learningAssetId,
		splits,
		keepMounted,
		onSplitSaved,
		hasSplitFailedToLoad,
	} = useReaderCore();
	const dispatch = useAppDispatch();
	const mountedRef = useRef(new Map<number, ApplySourceEdit>());
	/** The edits made in an editor this visit, which stay pending until their split is saved. */
	const appliedRef = useRef(new Set<string>());

	const { applyEdit, startCreation, startRemoval } =
		useHighlightGroups(learningAssetId);

	const dropPending = useCallback(
		(isDone: (edit: SourceEdit) => boolean) =>
			dropPendingSourceEdits(learningAssetId, isDone),
		[learningAssetId],
	);

	/** Applies what it can, then mounts the next split; its registering resumes this. */
	const applyPending = useCallback(() => {
		// The splits couldn't be loaded; the edits wait for the next visit.
		if (splits.length === 0) return;
		const seqs = new Set(splits.map(({ seq }) => seq));
		for (const edit of loadPendingSourceEdits(learningAssetId)) {
			if (appliedRef.current.has(edit.id)) continue;
			if (hasSplitFailedToLoad(edit.seq)) continue;
			if (seqs.has(edit.seq)) {
				const apply = mountedRef.current.get(edit.seq);
				if (!apply) {
					keepMounted(KEEP_MOUNTED_OWNER, [edit.seq]);
					return;
				}
				if (applyEdit(edit, apply)) {
					appliedRef.current.add(edit.id);
					continue;
				}
			}
			dropPending(({ id }) => id === edit.id);
		}
		keepMounted(KEEP_MOUNTED_OWNER, []);
	}, [
		learningAssetId,
		splits,
		keepMounted,
		hasSplitFailedToLoad,
		dropPending,
		applyEdit,
	]);

	// Checked against the content, as a save begun before an edit was made doesn't have it.
	useEffect(
		() =>
			onSplitSaved((seq, content) =>
				dropPending(
					edit =>
						edit.seq === seq && isSourceEditSaved(edit, content),
				),
			),
		[onSplitSaved, dropPending],
	);

	const registerEditor = useCallback<RegisterEditor>(
		(seq, apply) => {
			const mounted = mountedRef.current;
			mounted.set(seq, apply);
			// Once the split's other plugins are set up too, as they save the edit.
			queueMicrotask(() => {
				if (mounted.get(seq) === apply) applyPending();
			});
			return () => {
				if (mounted.get(seq) === apply) mounted.delete(seq);
			};
		},
		[applyPending],
	);

	useEffect(
		() =>
			dispatch(
				addListener({
					actionCreator: collectedPiecesCommitted,
					effect: ({ payload }) => {
						startCreation(payload, applyPending);
						applyPending();
					},
				}),
			),
		[dispatch, startCreation, applyPending],
	);
	// Those left from an earlier visit.
	useEffect(() => applyPending(), [applyPending]);
	useEffect(() => () => keepMounted(KEEP_MOUNTED_OWNER, []), [keepMounted]);

	const { callApi, errorMessage, clearErrorMessage } = useApi();
	useEffect(() => {
		if (!errorMessage) return;
		notifications.show({
			message: `Couldn't remove every highlight. ${errorMessage}`,
			color: "red",
		});
		clearErrorMessage();
	}, [errorMessage, clearErrorMessage]);

	useRemoveHighlightsCommand(
		learningAssetId,
		({ highlightIds, trashed = [] }) => {
			const { removal, cancelled } = startRemoval(
				highlightIds,
				trashed,
				applyPending,
			);
			// The live splits at once, as their latest highlights may not be saved yet for the search to find.
			const removals: SourceEdit[] = [];
			for (const [seq, apply] of mountedRef.current) {
				const edit = removal.removalFor(seq);
				if (!applyEdit(edit, apply)) continue;
				appliedRef.current.add(edit.id);
				removals.push(edit);
			}
			// Nor may those made in a split that has unmounted since.
			for (const { id, seq } of cancelled)
				if (
					appliedRef.current.has(id) &&
					!removals.some(edit => edit.seq === seq)
				)
					removals.push(removal.removalFor(seq));
			addPendingSourceEdits(learningAssetId, removals);
			void callApi(async () => {
				const positions = await Promise.all(
					highlightIds.map(id =>
						findLearningAssetHighlights(learningAssetId, id),
					),
				);
				const queued = new Set(removals.map(({ seq }) => seq));
				const found = new Set(
					positions.flat().map(({ split }) => split),
				);
				// Made even if it was undone meanwhile, so redoing it covers these splits too.
				const others = [...found]
					.filter(seq => !queued.has(seq))
					.map(removal.removalFor);
				if (removal.isRemoved())
					addPendingSourceEdits(learningAssetId, others);
			}).then(applyPending);
		},
	);

	return registerEditor;
}
