import { useCallback } from "react";
import { $unwrapMarkNode } from "@lexical/mark";
import { $dfs } from "@lexical/utils";
import { $createTextNode } from "lexical";
import { serializedNodesToLexicalJson } from "../../../components/Editor/lexicalJsonConversion";
import { HighlightCreatedPayload } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import {
	escapeClozeAnswer,
	escapeClozeText,
} from "../../../components/Editor/plugins/ClozePlugin/clozeSyntax";
import { $isSyntaxText } from "../../../components/Editor/plugins/ClozePlugin/clozeText";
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
import { ElementId } from "../../../types/elements/elementId";
import { elementCreatedEffect } from "../utils/elementHistoryEffects";
import { CLOZE_COLOR } from "../utils/highlightColors";
import { $prepareCopiedContent } from "../utils/prepareCopiedContent";

/** Makes the element of a new highlight. Runs inside the update that made it, so undoing that trashes the element. */
export function useHighlightCreatedHandler(elementId: ElementId | undefined) {
	const dispatch = useAppDispatch();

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
				const created = dispatch(
					createCardAction({
						id,
						meta: {
							name: null,
							parent: elementId!,
							origin: { type: "inherited" },
						},
						content: {
							type: "cloze",
							text: serializedNodesToLexicalJson(
								fullNodes,
								() => {
									$prepareCopiedContent(id);
									$turnHighlightIntoCloze(id);
								},
							),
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
		[dispatch, elementId],
	);
}

// A cloze's text is the whole document, so the phrase is recalled in context.
function $turnHighlightIntoCloze(highlightId: string): void {
	const nodes = $dfs().map(({ node }) => node);
	const clozes = nodes.filter(
		(node): node is HighlightNode =>
			$isHighlightNode(node) && node.getHighlightId() === highlightId,
	);
	const answers = new Set(
		clozes.flatMap(cloze =>
			cloze.getAllTextNodes().map(node => node.getKey()),
		),
	);
	// Only the highlight is a cloze, so what reads as syntax elsewhere, or in it (`{{Vec::std}}`), is escaped.
	for (const node of nodes) {
		if (!$isSyntaxText(node)) continue;
		const text = node.getTextContent();
		const escaped = answers.has(node.getKey())
			? escapeClozeAnswer(text)
			: escapeClozeText(text);
		if (escaped !== text) node.setTextContent(escaped);
	}
	for (const cloze of clozes) {
		cloze.insertBefore($createTextNode("{{"));
		cloze.insertAfter($createTextNode("}}"));
		$unwrapMarkNode(cloze);
	}
}
