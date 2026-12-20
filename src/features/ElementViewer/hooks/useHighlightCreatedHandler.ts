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
import useAppDispatch from "../../../hooks/useAppDispatch";
import {
	createCardAction,
	createExtractAction,
} from "../../../stores/elements/elementsActions";
import { ElementId } from "../../../types/elements/elementId";
import { CLOZE_COLOR } from "../utils/highlightColors";
import { $prepareCopiedContent } from "../utils/prepareCopiedContent";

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
				void dispatch(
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
				return;
			}

			void dispatch(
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
