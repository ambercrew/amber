/** Whether the text holds a letter or digit, so more than punctuation. */
export function hasWords(text: string): boolean {
	return /[\p{L}\p{N}]/u.test(text);
}
