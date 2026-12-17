import { useEffect } from "react";
import { useStore } from "react-redux";
import { useNavigate } from "react-router";
import { Button, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useReadingCommand } from "../../../commands/readingCommands";
import { paths } from "../../../paths";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import {
	collectedPiecesCommitted,
	collectionClosed,
	collectionOpened,
	discardUndone,
	extractCreationEnded,
	extractCreationStarted,
	piecesCommitted,
	piecesDiscarded,
} from "../../../stores/collectedPieces/collectedPiecesReducer";
import {
	selectCollectedPieces,
	selectCollectedPiecesElementId,
	selectCollectedPiecesOf,
	selectDiscardedPieces,
	selectIsCreatingExtractOf,
} from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { createExtractAction } from "../../../stores/elements/elementsActions";
import { RootState } from "../../../stores/store";
import { ElementId } from "../../../types/elements/elementId";
import {
	buildHighlightAnnotations,
	EXTRACT_HIGHLIGHT_COLOR,
} from "../PdfView/highlights/pdfHighlightAnnotations";
import { combinePieceContents } from "../utils/collectedPieces";
import {
	highlightEditsFor,
	loadPendingSourceEdits,
	savePendingSourceEdits,
} from "../utils/pendingSourceEdits";
import {
	loadCollectedPieces,
	saveCollectedPieces,
} from "../utils/collectedPiecesStorage";

const UNDO_AUTO_CLOSE_IN_MILLISECONDS = 6000;
const DISCARD_NOTIFICATION_ID = "collected-pieces-discarded";
const CREATED_NOTIFICATION_ID = "collected-pieces-extract-created";

function pieceCount(count: number) {
	return count === 1 ? "1 piece" : `${count} pieces`;
}

/**
 * Owns the open element's collected pieces: brings them back when it's opened again (saved but their
 * images across restarts), and makes them into one extract or discards them on request.
 */
export function useCollectedPieces(elementId: ElementId) {
	const dispatch = useAppDispatch();
	const navigate = useNavigate();
	const store = useStore<RootState>();

	const openPieces = useAppSelector(selectCollectedPieces);
	const openElementId = useAppSelector(selectCollectedPiecesElementId);

	useEffect(() => {
		const id = { type: elementId.type, id: elementId.id };
		dispatch(
			collectionOpened({ elementId: id, saved: loadCollectedPieces(id) }),
		);
		return () => {
			dispatch(collectionClosed());
			// Its Undo would bring them back into another element.
			notifications.hide(DISCARD_NOTIFICATION_ID);
		};
	}, [dispatch, elementId.type, elementId.id]);

	useEffect(() => {
		// Until opened, `pieces` are still another element's.
		if (
			openElementId?.type !== elementId.type ||
			openElementId.id !== elementId.id
		)
			return;
		saveCollectedPieces(openElementId, openPieces);
	}, [openPieces, openElementId, elementId.type, elementId.id]);

	useReadingCommand("create-collected-extract", () => {
		const { pieces } = store.getState().collectedPieces;
		if (
			pieces.length === 0 ||
			selectIsCreatingExtractOf(store.getState(), elementId)
		)
			return;
		dispatch(extractCreationStarted(elementId));
		const id = crypto.randomUUID();
		// Each piece keeps its own highlights, even when two come from the same page.
		const pdfRegions = pieces.flatMap(piece =>
			piece.source.kind === "pdf"
				? buildHighlightAnnotations(
						piece.source.regions,
						id,
						"extract",
						EXTRACT_HIGHLIGHT_COLOR,
					)
				: [],
		);
		void dispatch(
			createExtractAction({
				id,
				meta: {
					name: null,
					parent: elementId,
					origin: { type: "inherited" },
				},
				content: combinePieceContents(pieces),
				...(pdfRegions.length > 0 && { pdfRegions }),
			}),
		)
			.then(created => {
				if (!created) return;
				savePendingSourceEdits(elementId.id, [
					...loadPendingSourceEdits(elementId.id),
					...highlightEditsFor(id, pieces),
				]);
				const open = selectCollectedPiecesElementId(store.getState());
				// Left meanwhile, the open view isn't the pieces' source; theirs highlights them once it's opened again.
				if (open?.type === elementId.type && open.id === elementId.id)
					dispatch(
						collectedPiecesCommitted({
							extractId: id,
							pieces,
							pdfHighlights: pdfRegions,
						}),
					);
				dispatch(
					piecesCommitted({
						elementId,
						ids: pieces.map(piece => piece.id),
					}),
				);
				// Discarded while the extract was made, they're in it now.
				if (selectDiscardedPieces(store.getState()).length === 0)
					notifications.hide(DISCARD_NOTIFICATION_ID);
				// The effect above only saves the open element's.
				saveCollectedPieces(
					elementId,
					selectCollectedPiecesOf(store.getState(), elementId),
				);
				notifications.hide(CREATED_NOTIFICATION_ID);
				notifications.show({
					id: CREATED_NOTIFICATION_ID,
					message: (
						<Group justify="space-between" wrap="nowrap">
							<Text size="sm">
								{`Extract created from ${pieceCount(pieces.length)}`}
							</Text>
							<Button
								size="compact-sm"
								variant="subtle"
								onClick={() => {
									notifications.hide(CREATED_NOTIFICATION_ID);
									void navigate(paths.element("extract", id));
								}}>
								Open
							</Button>
						</Group>
					),
				});
			})
			.finally(() => {
				dispatch(extractCreationEnded(elementId));
			});
	});

	useReadingCommand("discard-collected-pieces", () => {
		const { pieces } = store.getState().collectedPieces;
		if (pieces.length === 0) return;
		dispatch(piecesDiscarded());
		notifications.hide(DISCARD_NOTIFICATION_ID);
		notifications.show({
			id: DISCARD_NOTIFICATION_ID,
			autoClose: UNDO_AUTO_CLOSE_IN_MILLISECONDS,
			message: (
				<Group justify="space-between" wrap="nowrap">
					<Text size="sm">{`${pieceCount(pieces.length)} discarded`}</Text>
					<Button
						size="compact-sm"
						variant="subtle"
						onClick={() => {
							notifications.hide(DISCARD_NOTIFICATION_ID);
							dispatch(discardUndone());
						}}>
						Undo
					</Button>
				</Group>
			),
		});
	});
}
