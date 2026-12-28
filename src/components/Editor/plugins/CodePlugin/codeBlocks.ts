import { knownCodeLanguage, PLAIN_TEXT } from "./codeLanguages";

// Read by Lexical's `<pre>` conversion.
export const LANGUAGE_ATTRIBUTE = "data-language";
// `data-code-language` is O'Reilly's, in its books.
const LANGUAGE_ATTRIBUTES = [
	LANGUAGE_ATTRIBUTE,
	"data-lang",
	"data-code-language",
];
// E.g. `language-python` (Prism, highlight.js, Defuddle), `highlight-source-python` (GitHub), `mw-highlight-lang-python` (Wikipedia).
const LANGUAGE_CLASS =
	/^(?:mw-highlight-lang|highlight-source|language|lang|source|brush|syntax)-(.+)$/i;
// highlight.js's classes for text it should leave alone.
const NO_HIGHLIGHT_CLASS = /^no-?highlight$/i;
// Wrappers such as GitHub's or Rouge's `div`s name the language a few levels up.
const MAX_ANCESTORS = 3;

/** Sets each code block's language from the markup's hints (plain text when there are none) and unwraps its `<code>`. */
export function prepareCodeBlocks(doc: Document): void {
	for (const pre of doc.querySelectorAll("pre")) {
		pre.setAttribute(
			LANGUAGE_ATTRIBUTE,
			namedCodeLanguage(pre) ?? PLAIN_TEXT,
		);
		// Lexical makes a multi-line `<code>` a second code block, without a language, inside the first.
		for (const code of pre.querySelectorAll("code")) {
			code.replaceWith(...code.childNodes);
		}
		// A browser doesn't show a block's closing line break, but the editor would, as an empty line.
		const last = pre.lastChild;
		if (last?.nodeType === Node.TEXT_NODE)
			last.textContent = last.textContent!.replace(/\n$/, "");
	}
}

/** Sets the languages the markup names, and plain text where it names an unknown one or no highlighting, e.g. for Defuddle, which keeps `data-language` but drops the wrappers and classes that say so. */
export function markCodeLanguages(doc: Document): void {
	for (const pre of doc.querySelectorAll("pre")) {
		const language =
			namedCodeLanguage(pre) ??
			(namesUnknownLanguage(pre) ? PLAIN_TEXT : null);
		if (language) pre.setAttribute(LANGUAGE_ATTRIBUTE, language);
	}
}

/** The language a code block's markup names, or `null` when it names none Shiki knows. */
export function namedCodeLanguage(pre: HTMLElement): string | null {
	// Bare classes, like Pandoc's `sourceCode python`, only on the block itself.
	for (const element of [pre, pre.querySelector("code")]) {
		const language = element && fromElement(element, true);
		if (language) return language;
	}
	let ancestor = pre.parentElement;
	for (let i = 0; ancestor && i < MAX_ANCESTORS; i++) {
		const language = fromElement(ancestor, false);
		if (language) return language;
		ancestor = ancestor.parentElement;
	}
	return null;
}

/** Whether a block's markup says it's in a language Shiki doesn't know, or not code, e.g. `language-output`. */
export function namesUnknownLanguage(pre: HTMLElement): boolean {
	if (namedCodeLanguage(pre)) return false;
	return [pre, pre.querySelector("code")].some(
		element =>
			element &&
			(LANGUAGE_ATTRIBUTES.some(name => element.hasAttribute(name)) ||
				[...element.classList].some(
					name =>
						LANGUAGE_CLASS.test(name) ||
						NO_HIGHLIGHT_CLASS.test(name),
				)),
	);
}

function fromElement(element: Element, bareClasses: boolean): string | null {
	for (const attribute of LANGUAGE_ATTRIBUTES) {
		const value = element.getAttribute(attribute);
		const language = value && knownCodeLanguage(value);
		if (language) return language;
	}
	for (const name of element.classList) {
		const hint =
			LANGUAGE_CLASS.exec(name)?.[1] ?? (bareClasses ? name : null);
		const language = hint && knownCodeLanguage(hint);
		if (language) return language;
	}
	return null;
}
