import {
	$applyNodeReplacement,
	$createTextNode,
	type EditorConfig,
	type LexicalNode,
	type NodeKey,
	type SerializedTextNode,
	TextNode,
} from "lexical";
import { isEmptyHint } from "./clozeSyntax";
import styles from "./ClozeSyntax.module.css";

/** What a run of a cloze's `{{answer::hint}}` text is: `open` is `{{` with any Anki number, and `escape` a `\\`
 * making the `{`, `}`, `:` or `\\` after it text, in a cloze or not. */
export type ClozePart =
	"open" | "answer" | "separator" | "hint" | "close" | "escape";

type SerializedClozePartNode = SerializedTextNode & { part: ClozePart };

/**
 * Text in a cloze card's `{{answer::hint}}` syntax, marked so it can be styled and its answer hidden. Only
 * the editor marks it (`ClozeSyntaxPlugin`): it's saved and read back as plain text, so the syntax is all
 * that's stored.
 */
export class ClozePartNode extends TextNode {
	__part: ClozePart;

	static getType(): string {
		return "cloze-part";
	}

	static clone(node: ClozePartNode): ClozePartNode {
		return new ClozePartNode(node.__text, node.__part, node.__key);
	}

	constructor(text = "", part: ClozePart = "answer", key?: NodeKey) {
		super(text, key);
		this.__part = part;
	}

	createDOM(config: EditorConfig): HTMLElement {
		const element = super.createDOM(config);
		element.classList.add(styles[`cloze-${this.__part}`]);
		return element;
	}

	updateDOM(prevNode: this, dom: HTMLElement, config: EditorConfig): boolean {
		return (
			prevNode.__part !== this.__part ||
			super.updateDOM(prevNode, dom, config)
		);
	}

	// Saved with its part, which `toPlainSyntax` needs, but read back as plain text, as the marks are the editor's own.
	exportJSON(): SerializedClozePartNode {
		return { ...super.exportJSON(), part: this.__part };
	}

	static importJSON(serialized: SerializedTextNode): TextNode {
		return $createTextNode().updateFromJSON(serialized);
	}

	getPart(): ClozePart {
		return this.getLatest().__part;
	}
}

export function $createClozePartNode(
	text: string,
	part: ClozePart,
): ClozePartNode {
	return $applyNodeReplacement(new ClozePartNode(text, part));
}

export function $isClozePartNode(
	node: LexicalNode | null | undefined,
): node is ClozePartNode {
	return node instanceof ClozePartNode;
}

interface SerializedChild {
	type: string;
	text?: string;
	part?: ClozePart;
	children?: SerializedChild[];
}

const isPart = (node: SerializedChild | undefined, part: ClozePart) =>
	node?.type === ClozePartNode.getType() && node.part === part;

/** `children` without the `::...` the editor gave each cloze written without a hint. */
function withoutEmptyHints(children: SerializedChild[]): SerializedChild[] {
	const kept: SerializedChild[] = [];
	for (let index = 0; index < children.length; index++) {
		if (isPart(children[index], "separator")) {
			let next = index + 1;
			let hint = "";
			while (isPart(children[next], "hint"))
				hint += children[next++].text ?? "";
			if (isEmptyHint(hint) && isPart(children[next], "close")) {
				index = next - 1;
				continue;
			}
		}
		kept.push(children[index]);
	}
	return kept;
}

function toPlain(node: SerializedChild): SerializedChild {
	if (node.children)
		node.children = withoutEmptyHints(node.children).map(toPlain);
	if (node.type === ClozePartNode.getType()) {
		node.type = "text";
		delete node.part;
	}
	return node;
}

/** A cloze text's Lexical JSON as the plain syntax it is: its marked runs as text, and a hint not written
 * yet left out, as `{{answer}}` says the same. */
export function toPlainSyntax(json: string): string {
	const state = JSON.parse(json) as { root: SerializedChild };
	toPlain(state.root);
	return JSON.stringify(state);
}
