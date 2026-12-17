/** Whether the whole text is one http(s) URL, so pasting it over a selection links it. */
export function isWebUrl(text: string): boolean {
	return /^https?:\/\/\S+$/i.test(text) && URL.canParse(text);
}
