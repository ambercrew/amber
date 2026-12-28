import { sanitizeBody } from "../../../utils/sanitizeHtml";
import { assetIdFromSrc, toCanonicalImageSrc } from "../../../utils/assetUrl";
import { localizeImages } from "../images/localize";
import { convertMath } from "./convertMath";
import { prepareCodeBlocks } from "../../../components/Editor/plugins/CodePlugin/codeBlocks";
import { guessCodeLanguages } from "./guessCodeLanguages";
import { convertInlineSvgs } from "../images/svg";
import { anchorsIn, markLinkTargets } from "./linkTargets";

export interface NormalizeOptions {
	/** Used to resolve relative image URLs and as the Referer header when
	 * fetching them. Absolute image URLs work regardless. */
	baseUrl: string | null;
	/** Replaces `localizeImages`, e.g. to share downloads across fragments. */
	localizeImages?: typeof localizeImages;
}

/** Converts math to equations and inline SVGs to images, prepares code blocks, sanitizes HTML, and localizes its images. The result is stored directly as
 * a LearningAsset's content — the editor already knows how to load HTML. */
export async function normalize(
	html: string,
	opts: NormalizeOptions,
): Promise<string> {
	const raw = new DOMParser().parseFromString(html, "text/html");
	await guessCodeLanguages(raw);
	return (await normalizeDocument(raw, opts)).innerHTML;
}

/** `normalize` for an already parsed document, returning the normalized body so callers needn't re-parse it.
 * It doesn't guess code languages: a card has too little code to tell, and Anki's would change on a sync. */
export async function normalizeDocument(
	raw: Document,
	opts: NormalizeOptions,
): Promise<HTMLElement> {
	// After math, so rendered math's SVGs become equations rather than images.
	convertMath(raw);
	convertInlineSvgs(raw);
	// Before sanitizing, which drops the wrappers that may name the language.
	prepareCodeBlocks(raw);
	// Before sanitizing, which drops the ids in-document links point to.
	markLinkTargets(raw, opts.baseUrl);
	const body = sanitizeBody(raw.body);
	const images = Array.from(body.querySelectorAll("img[src]"));

	const absoluteByAttr = new Map<string, string>();
	const uniqueUrls = new Set<string>();

	for (const img of images) {
		const src = img.getAttribute("src");
		if (!src) continue;
		// Already stored (e.g. by EPUB extraction); only canonicalize a runtime asset URL.
		if (assetIdFromSrc(src) !== null) {
			img.setAttribute("src", toCanonicalImageSrc(src));
			continue;
		}

		const absolute = resolveUrl(src, opts.baseUrl);
		if (absolute === null) {
			img.removeAttribute("src");
			continue;
		}

		absoluteByAttr.set(src, absolute);
		uniqueUrls.add(absolute);
	}

	const localize = opts.localizeImages ?? localizeImages;
	const localizedByUrl = await localize([...uniqueUrls], opts.baseUrl);

	for (const img of images) {
		const src = img.getAttribute("src");
		if (!src) continue;

		const absolute = absoluteByAttr.get(src);
		if (!absolute) continue;

		const result = localizedByUrl.get(absolute);
		if (!result) continue;

		if (result.ok) {
			img.setAttribute("src", result.src);
		} else {
			img.setAttribute("src", result.originalUrl);
			img.setAttribute("data-broken-asset", "true");
		}
	}

	const anchors = anchorsIn(body);
	for (const link of body.querySelectorAll("a[href]")) {
		const href = link.getAttribute("href");
		if (!href) continue;
		// An in-document link whose target survived stays one, followed in the editor.
		if (href.startsWith("#") && anchors.has(href.slice(1))) continue;

		const absolute = resolveUrl(href, opts.baseUrl);
		if (absolute === null) {
			link.removeAttribute("href");
		} else {
			link.setAttribute("href", absolute);
		}
	}

	return body;
}

function resolveUrl(src: string, baseUrl: string | null): string | null {
	if (src.startsWith("data:")) return src;
	try {
		return new URL(src, baseUrl ?? undefined).href;
	} catch {
		return null;
	}
}
