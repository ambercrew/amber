import { useRef, useState } from "react";
import { $generateJSONFromSelectedNodes } from "@lexical/clipboard";
import {
	$getSelection,
	$getNodeByKey,
	$isRangeSelection,
	$setSelection,
	LexicalEditor,
} from "lexical";
import {
	createExtract,
	getElementById,
	updateExtract,
} from "../../../api/elements/api/elementsApi";
import {
	serializedNodesToLexicalJson,
	SerializedLexicalNodeTree,
} from "../../../components/Editor/lexicalJsonConversion";
import { CREATE_HIGHLIGHT_COMMAND } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { $trimSelectionWhitespace } from "../../../components/Editor/plugins/HighlightPlugin/trimSelectionWhitespace";
import useApi from "../../../hooks/useApi";
import { ElementId } from "../../../types/elements/elementId";
import { EXTRACT_COLOR } from "../utils/highlightColors";
import { $stripOtherHighlights } from "./useHighlightCreatedHandler";

/** A saved extract receiving selections from any editor in the open element. */
export function useExtractCollection(source: ElementId) {
	const [collection, setCollection] = useState<{
		id: string;
		count: number;
	} | null>(null);
	const pending = useRef(false);
	const { callApi, errorMessage, clearErrorMessage, isSendingRequest } =
		useApi();
	const [linkWarning, setLinkWarning] = useState<string | null>(null);

	async function add(editor: LexicalEditor) {
		if (pending.current) return;
		const captured = editor.getEditorState().read(() => {
			const selection = $getSelection();
			if (
				!$isRangeSelection(selection) ||
				selection.isCollapsed() ||
				!selection.getTextContent().trim()
			)
				return null;
			return {
				selection: selection.clone(),
				nodes: $generateJSONFromSelectedNodes<SerializedLexicalNodeTree>(
					editor,
					selection,
				).nodes,
				sourceJson: JSON.stringify(editor.getEditorState().toJSON()),
			};
		});
		if (!captured) return;
		pending.current = true;
		clearErrorMessage();
		setLinkWarning(null);
		try {
			await callApi(async () => {
				const id = collection?.id ?? crypto.randomUUID();
				const piece = serializedNodesToLexicalJson(captured.nodes, () =>
					$stripOtherHighlights(""),
				);
				if (collection) {
					// Read afresh so edits made to the saved extract are retained.
					const target = await getElementById({
						type: "extract",
						id,
					});
					if (target.type !== "extract")
						throw new Error(
							"The collected extract is no longer available.",
						);
					const previous = target.data.content.trim()
						? (
								JSON.parse(target.data.content) as {
									root: {
										children: SerializedLexicalNodeTree[];
									};
								}
							).root.children
						: [];
					const added = (
						JSON.parse(piece) as {
							root: { children: SerializedLexicalNodeTree[] };
						}
					).root.children;
					await updateExtract({
						id,
						content: serializedNodesToLexicalJson([
							...previous,
							...added,
						]),
					});
				} else {
					await createExtract({
						id,
						meta: {
							name: null,
							parent: source,
							origin: { type: "inherited" },
						},
						content: piece,
					});
				}
				setCollection({ id, count: (collection?.count ?? 0) + 1 });
				// Never apply old selection offsets to content edited during the save.
				if (
					!editor.getRootElement() ||
					JSON.stringify(editor.getEditorState().toJSON()) !==
						captured.sourceJson ||
					editor
						.getEditorState()
						.read(
							() =>
								$getNodeByKey(captured.selection.anchor.key) ===
									null ||
								$getNodeByKey(captured.selection.focus.key) ===
									null,
						)
				) {
					setLinkWarning(
						"Selection saved. Its source highlight was skipped because the source changed or closed while saving.",
					);
					return;
				}
				editor.update(
					() => {
						const current = $getSelection()?.clone() ?? null;
						$setSelection(captured.selection.clone());
						const selection = $getSelection();
						if ($isRangeSelection(selection))
							$trimSelectionWhitespace(selection);
						editor.dispatchCommand(CREATE_HIGHLIGHT_COMMAND, {
							id,
							color: EXTRACT_COLOR,
						});
						$setSelection(current);
					},
					{ discrete: true },
				);
			});
		} finally {
			pending.current = false;
		}
	}

	function finish() {
		if (pending.current) return;
		setCollection(null);
		setLinkWarning(null);
		clearErrorMessage();
	}

	return {
		add,
		finish,
		collection,
		errorMessage,
		linkWarning,
		busy: isSendingRequest,
	};
}
