import { Font } from "../../../api/settings/dto/settingsDto";

/**
 * CSS `font-family` value for the font, or `null` to fall back to Mantine's default stack. Characters
 * the font lacks, as an Arabic one may the Latin letters, show in `fallback`.
 */
export function fontToCssFamily(font: Font, fallback: string): string | null {
	return font.type === "named" ? `"${font.value}", ${fallback}` : null;
}

export function applyFontVariable(
	cssVariable: string,
	font: Font,
	fallback: string,
) {
	const fontFamily = fontToCssFamily(font, fallback);
	if (fontFamily) {
		document.documentElement.style.setProperty(cssVariable, fontFamily);
	} else {
		document.documentElement.style.removeProperty(cssVariable);
	}
}
