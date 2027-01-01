import { useCallback } from "react";
import { useStore } from "react-redux";
import { $unwrapMarkNode } from "@lexical/mark";
import { $dfs } from "@lexical/utils";
import { $createTextNode } from "lexical";
import {
	serializedNodesToLexicalJson,
	type SerializedLexicalNodeTree,
} from "../../../components/Editor/lexicalJsonConversion";
import { HighlightCreatedPayload } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { ClozePartNode } from "../../../components/Editor/plugins/ClozePlugin/ClozePartNode";
import { ClozeTokenNode } from "../../../components/Editor/plugins/ClozePlugin/ClozeTokenNode";
import {
	escapeClozeAnswer,
	escapeClozeText,
} from "../../../components/Editor/plugins/ClozePlugin/clozeSyntax";
import {
	$blockText,
	$isSyntaxText,
	$textBlocks,
	$unwrapClozes,
} from "../../../components/Editor/plugins/ClozePlugin/clozeText";
import {
	$isHighlightNode,
	type HighlightNode,
} from "../../../components/Editor/plugins/HighlightPlugin/HighlightNode";
import { $addHistoryEffect } from "../../../components/Editor/plugins/HistoryPlugin/HistoryEffectsExtension";
import useAppDispatch from "../../../hooks/useAppDispatch";
import {
	createCardAction,
	createExtractAction,
} from "../../../stores/elements/elementsActions";
import { RootState } from "../../../stores/store";
import { ElementId } from "../../../types/elements/elementId";
import { clozeCardMeta } from "../utils/clozeCardMeta";
import { elementCreatedEffect } from "../utils/elementHistoryEffects";
import { CLOZE_COLOR } from "../utils/highlightColors";
import { $keepClozePassage } from "../utils/keepClozePassage";
import { $prepareCopiedContent } from "../utils/prepareCopiedContent";

/** Makes the element of a new highlight. Runs inside the update that made it, so undoing that trashes the element. */
export function useHighlightCreatedHandler(elementId: ElementId | undefined) {
	const dispatch = useAppDispatch();
	const store = useStore<RootState>();

	return useCallback(
		({
			id,
			selectionNodes,
			fullNodes,
			color,
			existingElement,
		}: HighlightCreatedPayload) => {
			if (existingElement) return;
			if (color === CLOZE_COLOR) {
				const fromClozeText = hasMarkedCloze(fullNodes);
				let hidesText = false;
				let extractId: string | null = null;
				const text = serializedNodesToLexicalJson(fullNodes, () => {
					// Before the extracts' highlights are unwrapped, as it goes by them.
					if (elementId?.type === "learningAsset")
						extractId = $keepClozePassage(id);
					$prepareCopiedContent(id);
					if (fromClozeText) $unwrapClozes();
					hidesText = $turnHighlightIntoCloze(id);
				});
				// Only a hint or syntax was selected, which isn't in the new card's text.
				if (!hidesText) {
					$highlightsOf(id).forEach($unwrapMarkNode);
					return;
				}
				const created = dispatch(
					createCardAction({
						id,
						meta: clozeCardMeta(
							elementId!,
							extractId,
							store.getState().elements.tree,
						),
						content: {
							type: "cloze",
							text,
							extra: null,
						},
					}),
				);
				$addHistoryEffect(
					elementCreatedEffect(
						dispatch,
						{ type: "card", id },
						created,
					),
				);
				return;
			}

			const created = dispatch(
				createExtractAction({
					id,
					meta: {
						name: null,
						parent: elementId!,
						origin: { type: "inherited" },
					},
					content: serializedNodesToLexicalJson(selectionNodes, () =>
						$prepareCopiedContent(id),
					),
				}),
			);
			$addHistoryEffect(
				elementCreatedEffect(
					dispatch,
					{ type: "extract", id },
					created,
				),
			);
		},
		[dispatch, store, elementId],
	);
}

/** Whether the editor reads clozes in this text, as a cloze card's does; braces are only text elsewhere. */
function hasMarkedCloze(nodes: SerializedLexicalNodeTree[]): boolean {
	return nodes.some(
		({ type, children }) =>
			type === ClozePartNode.getType() ||
			type === ClozeTokenNode.getType() ||
			hasMarkedCloze(children ?? []),
	);
}

/** Hides the highlight's text, giving whether it had any. The rest of the text stays, so the phrase is
 * recalled in context. */
function $turnHighlightIntoCloze(highlightId: string): boolean {
	const clozes = $highlightsOf(highlightId);
	const answers = new Set(
		clozes.flatMap(cloze =>
			cloze.getAllTextNodes().map(node => node.getKey()),
		),
	);
	// Before escaping, as code is read only once it holds a cloze, and what's beside the braces may join them.
	const braces = new Set<string>();
	for (const cloze of clozes) {
		const [open, close] = ["{{", "}}"].map(text => $createTextNode(text));
		cloze.insertBefore(open);
		cloze.insertAfter(close);
		braces.add(open.getKey()).add(close.getKey());
	}
	// Only the highlight is a cloze, so what reads as syntax elsewhere, or in it (`{{Vec::std}}`), is escaped.
	for (const block of $textBlocks()) {
		const { text, runs, isRead } = $blockText(block);
		if (!isRead) continue;
		for (const { node, start, end } of runs) {
			if (!$isSyntaxText(node) || braces.has(node.getKey())) continue;
			const escape = answers.has(node.getKey())
				? escapeClozeAnswer
				: escapeClozeText;
			const escaped = escape(text, start, end);
			if (escaped !== node.getTextContent()) node.setTextContent(escaped);
		}
	}
	clozes.forEach($unwrapMarkNode);
	return clozes.length > 0;
}

function $highlightsOf(id: string): HighlightNode[] {
	return $dfs()
		.map(({ node }) => node)
		.filter(
			(node): node is HighlightNode =>
				$isHighlightNode(node) && node.getHighlightId() === id,
		);
}
