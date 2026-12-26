import Defuddle from "defuddle";
import { fetchPage } from "../../../api/import/api/importApi";
import { createBibliographicalSourceAction } from "../../../stores/bibliographicalSources/bibliographicalSourcesActions";
import errorToString from "../../../utils/errorToString";
import { base64ToArrayBuffer } from "../../../utils/base64ToArrayBuffer";
import { normalize } from "../normalize";
import { hydrateLazyImages } from "../normalize/hydrateLazyImages";
import { markCodeLanguages } from "../../../components/Editor/plugins/CodePlugin/codeBlocks";
import { markMath } from "../normalize/convertMath";
import {
	rememberHeadingTargets,
	restoreHeadingIds,
} from "../normalize/linkTargets";
import { hasContent } from "../html/extract";
import { deriveTitle } from "../utils/deriveTitle";
import { createImportedLearningAsset } from "../utils/createImportedLearningAsset";
import { ImportContext } from "../utils/importContext";
import { ImportResult } from "../utils/importResult";
import { ElementId } from "../../../types/elements/elementId";
import { runFileImport, FileImportError } from "./file";
import { FileFormat, hasExtension } from "../utils/fileFormat";
import { pdfFormat } from "../pdf/format";
import { epubFormat } from "../epub/format";
import { markdownFormat } from "../markdown/format";

export type UrlImportError =
	| { kind: "pdf-options"; file: File; sourceUrl: string }
	| { kind: "fetch-failed"; message: string }
	| { kind: "no-article"; rawHtml: string; sourceUrl: string }
	| FileImportError;

export async function runUrlImport(
	url: string,
	ctx: ImportContext,
): Promise<ImportResult<UrlImportError>> {
	let page;
	try {
		page = await fetchPage(url);
	} catch (err) {
		return {
			ok: false,
			error: { kind: "fetch-failed", message: errorToString(err) },
		};
	}

	const resolvedUrl = page.finalUrl || url;

	if (page.kind === "pdf" || page.kind === "epub") {
		const format = page.kind === "pdf" ? pdfFormat : epubFormat;
		const file = asFile(
			base64ToArrayBuffer(page.bytesBase64),
			resolvedUrl,
			format,
		);
		// The downloaded PDF goes back to the import list, to be extracted or kept as the user chooses.
		if (page.kind === "pdf")
			return {
				ok: false,
				error: { kind: "pdf-options", file, sourceUrl: resolvedUrl },
			};
		return runFileImport(file, ctx, true, undefined, resolvedUrl);
	}

	if (page.kind === "markdown") {
		const file = asFile(page.text, resolvedUrl, markdownFormat);
		return runFileImport(file, ctx, true, undefined, resolvedUrl);
	}

	if (page.kind === "other") {
		return {
			ok: false,
			error: {
				kind: "fetch-failed",
				message:
					"This link isn't an article, PDF, EPUB or Markdown file.",
			},
		};
	}

	const doc = new DOMParser().parseFromString(page.text, "text/html");
	const base = doc.createElement("base");
	base.href = resolvedUrl;
	doc.head.prepend(base);

	// Server-rendered HTML keeps lazy images' URLs in data-* attributes; promote them to src
	// before Defuddle, which drops images without one.
	hydrateLazyImages(doc);
	markCodeLanguages(doc);
	markMath(doc);

	// Defuddle mutates the document while parsing, so capture the raw markup
	// for the no-article fallback beforehand.
	const rawHtml = doc.body.innerHTML;
	// Defuddle drops the ids of headings, which links to sections point to.
	const headingTargets = rememberHeadingTargets(doc, resolvedUrl);

	const article = new Defuddle(doc, {
		url: resolvedUrl,
		removeContentPatterns: false,
	}).parse();
	const content = restoreHeadingIds(
		article.content?.trim() ?? "",
		headingTargets,
	);
	if (!hasContent(content)) {
		return {
			ok: false,
			error: { kind: "no-article", rawHtml, sourceUrl: resolvedUrl },
		};
	}

	const created = await importArticleHtml(
		content,
		article.title || null,
		resolvedUrl,
		ctx,
		article.author || null,
		article.published || null,
	);
	return { ok: true, created };
}

export async function importRawPage(
	rawHtml: string,
	sourceUrl: string,
	ctx: ImportContext,
): Promise<ElementId> {
	return importArticleHtml(rawHtml, null, sourceUrl, ctx);
}

async function importArticleHtml(
	html: string,
	title: string | null,
	baseUrl: string,
	ctx: ImportContext,
	authors: string | null = null,
	publicationDate: string | null = null,
): Promise<ElementId> {
	const content = await normalize(html, { baseUrl });
	const trimmedTitle = title?.trim();
	const finalTitle =
		trimmedTitle && trimmedTitle.length > 0
			? trimmedTitle
			: deriveTitle(content, "");

	const bibliographicalSource = await ctx.dispatch(
		createBibliographicalSourceAction({
			title: finalTitle,
			authors,
			publicationDate,
			sourceType: "WebPage",
			location: baseUrl,
		}),
	);

	const id = await createImportedLearningAsset(
		ctx,
		finalTitle,
		content,
		bibliographicalSource.id,
	);
	return { type: "learningAsset", id };
}

/** Names the fetched file after the URL's last path segment, so runFileImport can title it and detect its type. */
function asFile(content: BlobPart, url: string, format: FileFormat): File {
	let name = "document";
	try {
		name = new URL(url).pathname.split("/").filter(Boolean).pop() ?? name;
		name = decodeURIComponent(name);
	} catch {
		// Keep whatever was parsed so far.
	}
	if (!hasExtension(format, name)) name = `${name}.${format.extensions[0]}`;
	return new File([content], name, { type: format.mimeTypes[0] });
}
