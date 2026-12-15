import { useCallback, useMemo, useState } from "react";
import { useStore } from "react-redux";
import { useNavigate } from "react-router";
import {
	$getSelection,
	$isRangeSelection,
	LexicalEditor,
	LexicalNode,
	RangeSelection,
} from "lexical";
import { FloatingMenuItem } from "../../../components/Editor/plugins/FloatingMenuPlugin";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import {
	$isHighlightNode,
	HighlightNode,
} from "../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import { runReadingCommand } from "../../../commands/readingCommands";
import { unwrapHighlights } from "../utils/unwrapHighlights";
import { paths } from "../../../paths";
import { CLOZE_COLOR, EXTRACT_COLOR } from "../utils/highlightColors";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectSettings } from "../../../stores/settings/settingsSelectors";
import {
	addAiContextSnippet,
	requestAiPrompt,
} from "../../../stores/aiContext/aiContextReducer";
import { requestFocus } from "../../../hooks/useFocusRequest";
import { CONVERT_SNIPPET_TO_CARDS_PROMPT } from "../../Ai/utils/aiPrompts";
import { existsInTree } from "../../../stores/elements/elementsActions";
import { RootState } from "../../../stores/store";
import { trashElementAction } from "../../../stores/trash/trashActions";
import { ElementId } from "../../../types/elements/elementId";
import {
	ADD_AI_CONTEXT_BUTTON,
	AI_CARDS_BUTTON,
	CLOZE_BUTTON,
	COLLECT_BUTTON,
	EXTRACT_BUTTON,
	NO_HIGHLIGHT_REASON,
	OPEN_HIGHLIGHT_BUTTON,
	REMOVE_HIGHLIGHT_BUTTON,
} from "../utils/highlightFloatingMenuButtons";
import CollectedPiecesStrip from "../components/CollectedPiecesStrip";
import { COLLECT_SELECTION_COMMAND } from "../LearningAssetView/plugins/collect/collectCommands";

function $getHighlightNodeFromSelection(selection: RangeSelection) {
	for (const node of selection.getNodes()) {
		let current: LexicalNode | null = node;
		while (current !== null) {
			if ($isHighlightNode(current)) return current;
			current = current.getParent();
		}
	}
	return null;
}

function $getHighlightNodesFromSelection(selection: RangeSelection) {
	const highlightNodes = new Map<string, HighlightNode>();
	for (const node of selection.getNodes()) {
		let current: LexicalNode | null = node;
		while (current !== null) {
			if ($isHighlightNode(current)) {
				highlightNodes.set(current.getKey(), current);
				break;
			}
			current = current.getParent();
		}
	}
	return Array.from(highlightNodes.values());
}

function selectedText(editor: LexicalEditor): string | null {
	return editor.getEditorState().read(() => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection)) return null;
		const text = selection.getTextContent();
		return text.trim() ? text : null;
	});
}

function highlightElementId(highlightNode: HighlightNode): ElementId {
	return {
		type: highlightNode.getColor() === CLOZE_COLOR ? "card" : "extract",
		id: highlightNode.getHighlightId(),
	};
}

function $getHighlightElementIdsFromSelection(
	selection: RangeSelection,
): Map<string, ElementId> {
	const elementIds = new Map<string, ElementId>();
	for (const highlightNode of $getHighlightNodesFromSelection(selection)) {
		elementIds.set(
			highlightNode.getHighlightId(),
			highlightElementId(highlightNode),
		);
	}
	return elementIds;
}

/** A highlight removal awaiting confirmation, since it also trashes the
 * highlights' extracts/cards. */
export interface PendingHighlightRemoval {
	editor: LexicalEditor;
	highlightIds: string[];
	/** Only the elements that still exist (not deleted or already trashed). */
	elementIds: ElementId[];
}

/** The editor selection menu's items; `collect` adds Collect and the collected pieces, for a text learning asset. */
export function useElementViewerButtons({ collect }: { collect: boolean }) {
	const navigate = useNavigate();
	const dispatch = useAppDispatch();
	const store = useStore<RootState>();
	const aiEnabled = useAppSelector(selectSettings)?.enableAi ?? false;
	const [pendingHighlightRemoval, setPendingHighlightRemoval] =
		useState<PendingHighlightRemoval | null>(null);

	const removeHighlights = useCallback(
		(editor: LexicalEditor, highlightIds: string[]) => {
			// The view's handler covers this split too, keeping the removal pending until it's saved.
			if (collect)
				dispatch(
					runReadingCommand({
						type: "remove-highlights",
						highlightIds,
					}),
				);
			else unwrapHighlights(editor, highlightIds);
		},
		[collect, dispatch],
	);

	const confirmHighlightRemoval = useCallback(() => {
		if (!pendingHighlightRemoval) return;
		const { editor, highlightIds, elementIds } = pendingHighlightRemoval;
		removeHighlights(editor, highlightIds);
		for (const elementId of elementIds) {
			void dispatch(trashElementAction(elementId));
		}
	}, [pendingHighlightRemoval, dispatch, removeHighlights]);

	const cancelHighlightRemoval = useCallback(
		() => setPendingHighlightRemoval(null),
		[],
	);

	const buttons = useMemo<FloatingMenuItem[]>(
		() => [
			// Create a yellow (extract) or blue (cloze) highlight.
			{
				...EXTRACT_BUTTON,
				isActive: () => false,
				onClick: editor => {
					editor.dispatchCommand(
						CREATE_HIGHLIGHT_COMMAND,
						EXTRACT_COLOR,
					);
				},
			},
			...(collect
				? [
						{
							...COLLECT_BUTTON,
							isActive: () => false,
							onClick: (editor: LexicalEditor) => {
								editor.dispatchCommand(
									COLLECT_SELECTION_COMMAND,
									undefined,
								);
							},
						},
					]
				: []),
			{
				...CLOZE_BUTTON,
				isActive: () => false,
				onClick: editor => {
					editor.dispatchCommand(
						CREATE_HIGHLIGHT_COMMAND,
						CLOZE_COLOR,
					);
				},
			},
			...(aiEnabled
				? [
						{
							...ADD_AI_CONTEXT_BUTTON,
							isActive: () => false,
							onClick: (
								editor: LexicalEditor,
								_isActive: boolean,
								closeMenu: () => void,
							) => {
								const text = selectedText(editor);
								if (!text) return;
								dispatch(addAiContextSnippet(text));
								closeMenu();
							},
						},
						{
							...AI_CARDS_BUTTON,
							isActive: () => false,
							onClick: (
								editor: LexicalEditor,
								_isActive: boolean,
								closeMenu: () => void,
							) => {
								const text = selectedText(editor);
								if (!text) return;
								dispatch(addAiContextSnippet(text));
								dispatch(
									requestAiPrompt(
										CONVERT_SNIPPET_TO_CARDS_PROMPT,
									),
								);
								dispatch(requestFocus("aiChat"));
								closeMenu();
							},
						},
					]
				: []),
			{ name: "create-highlight-divider", divider: true, row: 2 },
			// Acts on the highlight (if any) under the current selection.
			{
				...OPEN_HIGHLIGHT_BUTTON,
				actsOnCaret: true,
				isActive: () => false,
				isEnabled: selection =>
					!!$getHighlightNodeFromSelection(selection),
				disabledReason: NO_HIGHLIGHT_REASON,
				onClick: editor => {
					editor.getEditorState().read(() => {
						const selection = $getSelection();
						if (!$isRangeSelection(selection)) return;
						const highlightNode =
							$getHighlightNodeFromSelection(selection);
						if (highlightNode) {
							const { type, id } =
								highlightElementId(highlightNode);
							void navigate(paths.element(type, id));
						}
					});
				},
			},
			{
				...REMOVE_HIGHLIGHT_BUTTON,
				actsOnCaret: true,
				isActive: () => false,
				isEnabled: selection =>
					!!$getHighlightNodeFromSelection(selection),
				disabledReason: NO_HIGHLIGHT_REASON,
				onClick: editor => {
					const highlights = editor.getEditorState().read(() => {
						const selection = $getSelection();
						return $isRangeSelection(selection)
							? $getHighlightElementIdsFromSelection(selection)
							: new Map<string, ElementId>();
					});
					if (highlights.size === 0) return;
					const highlightIds = Array.from(highlights.keys());
					const { tree } = store.getState().elements;
					const elementIds = Array.from(highlights.values()).filter(
						elementId => existsInTree(tree, elementId),
					);
					// Nothing would be trashed, so there's nothing to confirm.
					if (elementIds.length === 0) {
						removeHighlights(editor, highlightIds);
						return;
					}
					setPendingHighlightRemoval({
						editor,
						highlightIds,
						elementIds,
					});
				},
			},
			...(collect
				? [
						{
							section: true as const,
							name: "collected-pieces",
							Content: CollectedPiecesStrip,
						},
					]
				: []),
		],
		[navigate, dispatch, store, aiEnabled, collect, removeHighlights],
	);

	return {
		buttons,
		pendingHighlightRemoval,
		confirmHighlightRemoval,
		cancelHighlightRemoval,
	};
}
