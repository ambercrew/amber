import type { ModelResult } from "@vscode/vscode-languagedetection";
import {
	LANGUAGE_ATTRIBUTE,
	namedCodeLanguage,
	namesUnknownLanguage,
} from "../../../components/Editor/plugins/CodePlugin/codeBlocks";
import {
	knownCodeLanguage,
	PLAIN_TEXT,
} from "../../../components/Editor/plugins/CodePlugin/codeLanguages";
import { detectCodeLanguages } from "./detectCodeLanguages";

// The model's ids Shiki doesn't know, or knows as another language.
const SHIKI_LANGUAGES: Record<string, string> = {
	cbl: "cobol",
	ex: "elixir",
	ml: "ocaml",
	mm: "objective-c",
	pas: "pascal",
	pl: "perl",
	pm: "perl",
	v: "verilog",
	vba: "vb",
};
// What the model takes prose, program output and code fragments for.
const IGNORED_LANGUAGES = new Set(["bat", "csv", "ini", "md"]);

// The model's confidences are low even when it's right, as they're spread over 54 languages. What a language gains from
// being the document's is on top. Chosen on a book mixing languages and on short programs in 28 of them.
const MIN_CONFIDENCE = 0.25;
const DOCUMENT_WEIGHT = 5;
// Below this, a block says nothing about the document.
const TELLING_CONFIDENCE = 0.1;
// What a block with a named language counts for, more than a guessed one, as it's certain.
const NAMED_EVIDENCE = 0.5;
// With less evidence than this in all, a document's languages count for less.
const FULL_EVIDENCE = 1;

/**
 * Sets the language of code blocks whose markup names none, leaving unsure ones.
 * A short block fits many languages, so those the document's other blocks are in weigh in.
 */
export async function guessCodeLanguages(doc: Document): Promise<void> {
	const evidence = new Map<string, number>();
	const addEvidence = (language: string, amount: number) =>
		evidence.set(language, (evidence.get(language) ?? 0) + amount);

	const unnamed: { pre: HTMLElement; code: string }[] = [];
	for (const pre of doc.querySelectorAll("pre")) {
		const named = namedCodeLanguage(pre);
		if (named) {
			if (named !== PLAIN_TEXT) addEvidence(named, NAMED_EVIDENCE);
			continue;
		}
		if (namesUnknownLanguage(pre)) continue;
		const code = codeOf(pre);
		if (isJsonObject(code)) {
			pre.setAttribute(LANGUAGE_ATTRIBUTE, "json");
			addEvidence("json", NAMED_EVIDENCE);
		} else if (code) {
			unnamed.push({ pre, code });
		}
	}
	if (unnamed.length === 0) return;

	const results = await detectCodeLanguages(unnamed.map(({ code }) => code));
	const guesses = unnamed.map(({ pre }, i) => ({
		pre,
		confidences: toConfidences(results[i]),
	}));
	for (const { confidences } of guesses)
		for (const [language, confidence] of confidences)
			if (confidence > TELLING_CONFIDENCE)
				addEvidence(language, confidence - TELLING_CONFIDENCE);

	for (const { pre, confidences } of guesses) {
		const language = pickLanguage(confidences, evidence);
		if (language) pre.setAttribute(LANGUAGE_ATTRIBUTE, language);
	}
}

/** The block's text, with the line breaks some books mark as `<br>`. */
function codeOf(pre: HTMLElement): string {
	const copy = pre.cloneNode(true) as HTMLElement;
	for (const lineBreak of copy.querySelectorAll("br"))
		lineBreak.replaceWith("\n");
	return copy.textContent.trim();
}

/** Whether it's a JSON object or a list of them, which the model is often unsure of. A plain list is as likely a program's output. */
function isJsonObject(code: string): boolean {
	if (!/^\[?\s*\{/.test(code)) return false;
	try {
		JSON.parse(code);
		return true;
	} catch {
		return false;
	}
}

/** By Shiki's ids. */
function toConfidences(results: ModelResult[]): Map<string, number> {
	const confidences = new Map<string, number>();
	for (const { languageId, confidence } of results) {
		if (IGNORED_LANGUAGES.has(languageId)) continue;
		const language =
			SHIKI_LANGUAGES[languageId] ?? knownCodeLanguage(languageId);
		if (language)
			confidences.set(
				language,
				Math.max(confidence, confidences.get(language) ?? 0),
			);
	}
	return confidences;
}

function pickLanguage(
	confidences: Map<string, number>,
	evidence: Map<string, number>,
): string | null {
	const total = [...evidence.values()].reduce((a, b) => a + b, 0);
	let picked: string | null = null;
	let highest = MIN_CONFIDENCE;
	for (const [language, confidence] of confidences) {
		const share =
			(evidence.get(language) ?? 0) / Math.max(total, FULL_EVIDENCE);
		const weighted = confidence * (1 + DOCUMENT_WEIGHT * share);
		if (weighted >= highest) {
			picked = language;
			highest = weighted;
		}
	}
	return picked;
}
