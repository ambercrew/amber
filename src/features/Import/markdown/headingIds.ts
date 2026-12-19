const HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";

/**
 * Gives each heading without an id GitHub's (`## Setup Guide` → `setup-guide`, then `-1`, `-2` for repeats),
 * as Markdown's in-document links (`[Setup](#setup-guide)`) are written for it and marked makes none.
 */
export function addHeadingIds(html: string): string {
	const doc = new DOMParser().parseFromString(html, "text/html");
	const headings = Array.from(doc.body.querySelectorAll(HEADING_SELECTOR));
	if (headings.length === 0) return html;

	const taken = new Set(
		Array.from(doc.body.querySelectorAll("[id]"), element => element.id),
	);
	for (const heading of headings) {
		if (heading.id) continue;
		const slug = githubSlug(heading.textContent ?? "");
		let id = slug;
		for (let repeat = 1; !id || taken.has(id); repeat++)
			id = `${slug}-${repeat}`;
		taken.add(id);
		heading.id = id;
	}
	return doc.body.innerHTML;
}

/** Lowercased, punctuation dropped (but `-` and `_`), each space a `-`, as GitHub's slugger does. */
function githubSlug(text: string): string {
	return text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
		.replace(/ /g, "-");
}
