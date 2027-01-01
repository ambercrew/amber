import {
	$applyNodeReplacement,
	$getEditor,
	$getSelection,
	$isElementNode,
	$isRangeSelection,
	$parseSerializedNode,
	DecoratorNode,
	type DOMExportOutput,
	type LexicalNode,
	type NodeKey,
	type SerializedLexicalNode,
	type Spread,
} from "lexical";
import type { SerializedEquationNode } from "../EquationPlugin/EquationNode";
import { renderEquation } from "../EquationPlugin/renderEquation";
import {
	CLOSE,
	EMPTY_HINT,
	escapeClozeHint,
	HINT_SEPARATOR,
	isEmptyHint,
	OPAQUE,
	unescapeCloze,
} from "./clozeSyntax";
import styles from "./ClozeSyntax.module.css";

/** On the wrapper of a cloze's text while it's asked: the one place its tokens stay tokens. */
export const ANSWER_HIDDEN_ATTRIBUTE = "data-answer-hidden";
export const CLOZE_TOKEN_ATTRIBUTE = "data-cloze-token";
/** On the editable hint in a token. */
export const CLOZE_HINT_ATTRIBUTE = "data-cloze-hint";
const HINT_EQUATION_ATTRIBUTE = "data-hint-equation";

export interface SerializedTree extends SerializedLexicalNode {
	text?: string;
	children?: SerializedTree[];
}

export type SerializedClozeTokenNode = Spread<
	{ answer: SerializedTree[]; hint: SerializedTree[] },
	SerializedLexicalNode
>;

export function $serializeTree(node: LexicalNode): SerializedTree {
	const json: SerializedTree = node.exportJSON();
	if ($isElementNode(node))
		json.children = node.getChildren().map($serializeTree);
	return json;
}

type HintPiece = string | SerializedEquationNode;

/** What's shown of a hint, in order: its text as read, and its equations. */
function hintPieces(nodes: SerializedTree[]): HintPiece[] {
	const pieces: HintPiece[] = [""];
	const walk = (node: SerializedTree) => {
		const last = pieces[pieces.length - 1];
		if (node.type === "equation")
			pieces.push(node as SerializedEquationNode, "");
		else if (typeof last === "string")
			pieces[pieces.length - 1] = last + (node.text ?? "");
		node.children?.forEach(walk);
	};
	nodes.forEach(walk);
	const end = pieces.length - 1;
	return pieces.map((piece, index) => {
		if (typeof piece !== "string") return piece;
		const from = index === 0 && piece.startsWith(HINT_SEPARATOR) ? 2 : 0;
		const to = index === end ? piece.length - CLOSE.length : piece.length;
		return unescapeCloze(piece.slice(from, to));
	});
}

/** A hint's element's content, as it was edited. */
export function readHint(field: HTMLElement): HintPiece[] {
	return Array.from(field.childNodes, node => {
		const equation =
			node instanceof Element &&
			node.getAttribute(HINT_EQUATION_ATTRIBUTE);
		return equation
			? (JSON.parse(equation) as SerializedEquationNode)
			: (node.textContent ?? "").replace(/\n/g, "");
	});
}

/** A hint's pieces, none when it's only the dots an empty one is given to edit. */
export const withoutDots = (pieces: HintPiece[]): HintPiece[] =>
	pieces.length === 1 && pieces[0] === EMPTY_HINT ? [] : pieces;

/** The DOM range of a token's `getHintText` between two offsets. */
export function createHintRange(
	token: HTMLElement | null,
	from: number,
	to: number,
): Range | null {
	const range = document.createRange();
	let hasStart = false;
	let start = 0;
	for (const node of token?.firstElementChild?.childNodes ?? []) {
		const isText = node instanceof Text;
		// An equation counts as one character, which no search matches.
		const end = start + (isText ? node.data.length : OPAQUE.length);
		if (isText && !hasStart && from < end) {
			range.setStart(node, from - start);
			hasStart = true;
		}
		if (isText && hasStart && to <= end) {
			range.setEnd(node, to - start);
			return range;
		}
		start = end;
	}
	return null;
}

/** Whether two hints read alike; the dots put in an empty one to edit are still none. */
const isSameHint = (a: HintPiece[], b: HintPiece[]) => {
	const asText = (pieces: HintPiece[]) =>
		withoutDots(pieces)
			.map(piece =>
				typeof piece === "string" ? piece : JSON.stringify(piece),
			)
			.join("");
	return asText(a) === asText(b);
};

/**
 * A cloze while its card is asked: one unit in the text, shown as `[hint]`, its hint editable in
 * place (`registerClozeHints`), holding its `{{answer::hint}}` as the
 * nodes it was written with. Outside an asked text it turns back into them, so it's never saved.
 */
export class ClozeTokenNode extends DecoratorNode<null> {
	/** Up to the answer's end, `{{` included. */
	__answer: SerializedTree[];
	/** The rest: `::hint}}`, or `}}` alone. */
	__hint: SerializedTree[];

	static getType(): string {
		return "cloze-token";
	}

	static clone(node: ClozeTokenNode): ClozeTokenNode {
		return new ClozeTokenNode(node.__answer, node.__hint, node.__key);
	}

	/** Wherever a copy lands (an extract, another editor), and once the answer is shown. */
	static transform() {
		return (node: LexicalNode) => {
			const root = $getEditor().getRootElement();
			if (
				$isClozeTokenNode(node) &&
				!root?.closest(`[${ANSWER_HIDDEN_ATTRIBUTE}]`)
			)
				node.expand();
		};
	}

	constructor(
		answer: SerializedTree[] = [],
		hint: SerializedTree[] = [],
		key?: NodeKey,
	) {
		super(key);
		this.__answer = answer;
		this.__hint = hint;
	}

	createDOM(): HTMLElement {
		const element = document.createElement("span");
		element.setAttribute(CLOZE_TOKEN_ATTRIBUTE, "");
		element.className = styles["cloze-token"];
		// An editable island in the token, which Lexical leaves to the browser as it does an input.
		const field = document.createElement("span");
		field.className = styles["cloze-token-hint"];
		field.contentEditable = "true";
		field.setAttribute(CLOZE_HINT_ATTRIBUTE, "");
		field.setAttribute("role", "textbox");
		field.setAttribute("aria-label", "Hint of a hidden answer");
		field.dataset.placeholder = EMPTY_HINT;
		element.append(field);
		this.#draw(field);
		return element;
	}

	updateDOM(prevNode: ClozeTokenNode, dom: HTMLElement): boolean {
		const field = dom.firstElementChild;
		if (
			prevNode.__hint !== this.__hint &&
			field instanceof HTMLElement &&
			// Drawing again what was just typed would lose the caret.
			!isSameHint(readHint(field), hintPieces(this.__hint))
		)
			this.#draw(field);
		return false;
	}

	#draw(field: HTMLElement) {
		const pieces = hintPieces(this.__hint);
		const empty = pieces.every(
			piece => typeof piece === "string" && isEmptyHint(piece),
		);
		field.replaceChildren(
			...(empty ? [] : pieces)
				.filter(piece => piece !== "")
				.map(piece => {
					if (typeof piece === "string") return piece;
					const equation = document.createElement("span");
					equation.contentEditable = "false";
					equation.setAttribute(
						HINT_EQUATION_ATTRIBUTE,
						JSON.stringify(piece),
					);
					equation.innerHTML = renderEquation(piece.equation, false);
					return equation;
				}),
		);
	}

	exportDOM(): DOMExportOutput {
		const element = document.createElement("span");
		element.textContent = this.getTextContent();
		return { element };
	}

	exportJSON(): SerializedClozeTokenNode {
		return {
			...super.exportJSON(),
			answer: this.__answer,
			hint: this.__hint,
		};
	}

	static importJSON(serialized: SerializedClozeTokenNode): ClozeTokenNode {
		return $createClozeTokenNode(serialized.answer, serialized.hint);
	}

	/** The syntax as written, as copying it as text gives. */
	getTextContent(): string {
		const textOf = (node: SerializedTree): string =>
			node.type === "equation"
				? `$${(node as SerializedEquationNode).equation}$`
				: (node.type === "linebreak" ? "\n" : (node.text ?? "")) +
					(node.children ?? []).map(textOf).join("");
		const { __answer, __hint } = this.getLatest();
		return [...__answer, ...__hint].map(textOf).join("");
	}

	/** The hint as shown, to search in, an equation as one character; empty when there's none. */
	getHintText(): string {
		const text = hintPieces(this.getLatest().__hint)
			.map(piece => (typeof piece === "string" ? piece : OPAQUE))
			.join("");
		return isEmptyHint(text) ? "" : text;
	}

	setHint(pieces: HintPiece[]): this {
		const text = (written: string) =>
			({ type: "text", version: 1, text: written }) as SerializedTree;
		const written = pieces.filter(piece => piece !== "");
		const writable = this.getWritable();
		writable.__hint =
			written.length === 0
				? [text(CLOSE)]
				: [
						text(HINT_SEPARATOR),
						...written.map(piece =>
							typeof piece === "string"
								? text(escapeClozeHint(piece))
								: piece,
						),
						text(CLOSE),
					];
		return writable;
	}

	/** Puts back the text it stands for. */
	expand() {
		for (const json of [...this.__answer, ...this.__hint])
			this.insertBefore($parseSerializedNode(json));
		this.remove();
	}

	isInline(): true {
		return true;
	}

	// Deleted at once, rather than selected first.
	isKeyboardSelectable(): boolean {
		return false;
	}

	decorate(): null {
		return null;
	}
}

export function $createClozeTokenNode(
	answer: SerializedTree[],
	hint: SerializedTree[],
): ClozeTokenNode {
	return $applyNodeReplacement(new ClozeTokenNode(answer, hint));
}

export function $isClozeTokenNode(
	node: LexicalNode | null | undefined,
): node is ClozeTokenNode {
	return node instanceof ClozeTokenNode;
}

/** Whether the caret or an end of the selection is in one of `nodes`. */
export function $isSelectionIn(nodes: LexicalNode[]): boolean {
	const selection = $getSelection();
	if (!$isRangeSelection(selection)) return false;
	return [selection.anchor, selection.focus].some(point => {
		const at = point.getNode();
		return nodes.some(node => node.is(at) || node.isParentOf(at));
	});
}
