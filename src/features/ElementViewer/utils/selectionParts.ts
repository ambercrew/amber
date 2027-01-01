import {
	$caretRangeFromSelection,
	$isElementNode,
	$isTextNode,
	RangeSelection,
} from "lexical";
import { $isImageNode } from "../../../components/Editor/plugins/ImagePlugin/ImageNode";

export interface SelectedImage {
	src: string;
}

/** The selection's text as `getTextContent` gives it, cut where an image is, which has no text. */
export function $selectionParts(
	selection: RangeSelection,
): (string | SelectedImage)[] {
	const ends = $caretRangeFromSelection(selection).getTextSlices();
	const parts: (string | SelectedImage)[] = [];
	let text = "";
	let isBlockStart = true;
	for (const node of selection.getNodes()) {
		if ($isElementNode(node) && !node.isInline()) {
			if (!isBlockStart) text += "\n";
			isBlockStart = !node.isEmpty();
			continue;
		}
		if ($isElementNode(node)) continue;
		isBlockStart = false;
		if ($isImageNode(node)) {
			parts.push(text, { src: node.getSrc() });
			text = "";
		} else if ($isTextNode(node)) {
			// Only its first and last text can be selected in part.
			const end = ends.find(slice => slice?.caret.origin.is(node));
			text += end ? end.getTextContent() : node.getTextContent();
		} else {
			text += node.getTextContent();
		}
	}
	return [...parts, text];
}
