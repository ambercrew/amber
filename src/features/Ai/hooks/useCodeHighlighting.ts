import { useComputedColorScheme } from "@mantine/core";
import { RefObject, useLayoutEffect, useRef, useState } from "react";
import {
	codeThemeFor,
	loadLanguageOnce,
	loadThemeOnce,
} from "../../../components/Editor/plugins/CodeHighlightPlugin/codeLoads";
import {
	TokenizedCode,
	tokenizeCode,
} from "../../../components/Editor/plugins/CodeHighlightPlugin/tokenizeCode";
import {
	knownCodeLanguage,
	PLAIN_TEXT,
} from "../../../components/Editor/plugins/CodePlugin/codeLanguages";

/** The language Markdown's fence names, which `marked` writes as a class. */
function languageOf(code: Element) {
	const name = /(?:^|\s)language-(\S+)/.exec(code.className)?.[1];
	return knownCodeLanguage(name ?? "") ?? PLAIN_TEXT;
}

/** `added` is text written since the tokens were made, still in the block's own color. */
function showTokens(
	code: HTMLElement,
	{ tokens, style }: TokenizedCode,
	added = "",
) {
	code.style.cssText = style;
	code.replaceChildren(
		...tokens.map(token => {
			if (!token.style) return token.text;
			const span = document.createElement("span");
			span.style.cssText = token.style;
			span.textContent = token.text;
			return span;
		}),
		`${added}\n`,
	);
}

interface ShownBlock {
	text: string;
	/** What its colors depend on besides its text. */
	look: string;
	tokenized: TokenizedCode;
}

/** Past this length, a block being written is colored again only once it has grown by `REGROWTH` or stopped. */
const LONG_CODE = 2000;
const REGROWTH = 1.1;
const SETTLE_MS = 300;

/** Colors the code blocks of the rendered `html` in `containerRef` as the editor does. */
export function useCodeHighlighting(
	containerRef: RefObject<HTMLElement | null>,
	html: string,
) {
	const theme = codeThemeFor(useComputedColorScheme("light"));
	// The blocks shown now, in order, as a reply being written renders all of them again with every step.
	const shownRef = useRef<(ShownBlock | undefined)[]>([]);
	const [loadCount, setLoadCount] = useState(0);
	const [settledHtml, setSettledHtml] = useState<string | null>(null);

	useLayoutEffect(() => {
		let isCurrent = true;
		let settling: number | undefined;
		const loading = new Set<Promise<unknown>>();
		const blocks =
			containerRef.current?.querySelectorAll<HTMLElement>("pre > code") ??
			[];

		shownRef.current = Array.from(blocks, (code, index) => {
			// `marked` ends every block with a line break, which would come between a growing text's steps.
			const text = code.textContent.replace(/\n$/, "");
			const language = languageOf(code);
			const loads = [loadThemeOnce(theme), loadLanguageOnce(language)];
			const pending = loads.filter(load => load !== undefined);
			if (pending.length > 0) {
				for (const load of pending) loading.add(load);
				return undefined;
			}

			const look = `${theme} ${language}`;
			const previous = shownRef.current[index];
			if (previous?.look === look && text.startsWith(previous.text)) {
				const added = text.slice(previous.text.length);
				const canWait =
					settledHtml !== html &&
					previous.text.length > LONG_CODE &&
					text.length < previous.text.length * REGROWTH;
				if (!added || canWait) {
					showTokens(code, previous.tokenized, added);
					if (added) {
						settling ??= window.setTimeout(
							() => setSettledHtml(html),
							SETTLE_MS,
						);
					}
					return previous;
				}
			}
			const tokenized = tokenizeCode(text, language, theme);
			showTokens(code, tokenized);
			return { text, look, tokenized };
		});

		// Code whose grammar can't be loaded stays plain.
		for (const load of loading) {
			load.then(
				() => isCurrent && setLoadCount(count => count + 1),
				() => undefined,
			);
		}
		return () => {
			isCurrent = false;
			window.clearTimeout(settling);
		};
	}, [containerRef, html, theme, loadCount, settledHtml]);
}
