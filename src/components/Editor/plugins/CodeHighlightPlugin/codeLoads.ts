import { loadCodeLanguage, loadCodeTheme } from "@lexical/code-shiki";

/** The Shiki theme all code in the app is colored with. */
export function codeThemeFor(colorScheme: "light" | "dark") {
	return colorScheme === "dark"
		? "gruvbox-dark-medium"
		: "gruvbox-light-soft";
}

// In-flight loads, shared by everything that colors code: each Shiki load recompiles its grammar.
const loads = new Map<string, Promise<unknown>>();

function loadOnce(id: string, start: () => Promise<unknown> | undefined) {
	const running = loads.get(id);
	if (running) return running;
	const loading = start();
	if (!loading) return undefined;
	const settled = () => loads.delete(id);
	loading.then(settled, settled);
	loads.set(id, loading);
	return loading;
}

/** Loads a Shiki theme; `undefined` when it's loaded or there's none by that name. */
export function loadThemeOnce(theme: string) {
	return loadOnce(`theme:${theme}`, () => loadCodeTheme(theme));
}

/** Loads a language's grammar; `undefined` when it's loaded or Shiki doesn't know it. */
export function loadLanguageOnce(language: string) {
	return loadOnce(`language:${language}`, () => loadCodeLanguage(language));
}
