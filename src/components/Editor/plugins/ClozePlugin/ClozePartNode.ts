import {
	$applyNodeReplacement,
	$createTextNode,
	type EditorConfig,
	type LexicalNode,
	type NodeKey,
	type SerializedTextNode,
	TextNode,
} from "lexical";
import { ClozeTokenNode } from "./ClozeTokenNode";
import styles from "./ClozeSyntax.module.css";

/** What a run of a cloze's `{{answer::hint}}` text is: `open` is `{{`, `separator` a `::` or an Anki number, and `escape` a `\\`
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
	part?: ClozePart;
	children?: SerializedChild[];
	/** A token's. */
	answer?: SerializedChild[];
	hint?: SerializedChild[];
}

function toPlain(node: SerializedChild): SerializedChild[] {
	if (node.type === ClozeTokenNode.getType())
		return [...(node.answer ?? []), ...(node.hint ?? [])].flatMap(toPlain);
	if (node.children) node.children = node.children.flatMap(toPlain);
	if (node.type === ClozePartNode.getType()) {
		node.type = "text";
		delete node.part;
	}
	return [node];
}

/** A cloze text's Lexical JSON as the plain syntax it is: its marked runs, and its tokens while it's asked, as
 * the text they stand for. */
export function toPlainSyntax(json: string): string {
	const state = JSON.parse(json) as { root: SerializedChild };
	toPlain(state.root);
	return JSON.stringify(state);
}
