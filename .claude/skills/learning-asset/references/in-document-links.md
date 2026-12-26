# In-document links

An imported link to a spot in the same document (`#methods`, a PDF's `#page-3`, a footnote) stays a LinkNode with that URL, and its target is kept as an anchor on a block.

## Keeping targets through an import

1. Before sanitizing drops ids, `markLinkTargets` (`features/Import/normalize/linkTargets.ts`) wraps each target's leading content in `<amber-anchor data-anchor>`.
2. The headless converter's `anchorImportConversions` marks the first node made from it.
3. `$liftAnchorsToBlocks` moves the mark to its block's `anchorsState`, a list saved as `"$": {"anchors": […]}` (`components/Editor/plugins/AnchorPlugin/`).

A target missing from the article leaves its link resolved against the page. Each import has to supply the ids itself:

- **URL:** Defuddle drops headings' ids, so they're given back by matching heading text (`rememberHeadingTargets`/`restoreHeadingIds`), the n-th heading of a text taking the n-th one's id.
- **PDF:** each page is wrapped in `id="page-N"`, with footnote ids scoped per page (`wrap_page`).
- **EPUB:** each chapter is wrapped in `id="chapter-N"`, its ids prefixed with that and links between chapters pointed at them (`scope_chapter_links`), as chapters reuse ids.
- **Markdown:** marked gives headings no ids, so GitHub's are added (`addHeadingIds`), which Markdown's links are written for.

## Following a link

- Ctrl/cmd+click, or the link menu's "Go to target", goes through `LinkOpenerProvider`: in a split to `AnchorNavigatorContext`, which covers only the splits' registered editors; in any other editor it scrolls within it.
- `plugins/anchors/` looks in the mounted splits' editors first, which hold unsaved edits, then asks `find_learning_asset_anchor`, ignoring a hit in a mounted split, whose live editor wins.
- It lands on the anchored node itself (`landOnAnchor`), as a book's endnotes are the items of one list; the block is the fallback.
- A lookup answering after the page changed or the view closed is dropped (`lookupRef`).

## Back and forward

- Following a link pushes a history entry for the same page, so back and forward step between spots.
- `AnchorsProvider` saves where each entry was left by `location.key` in the `linkHistory` slice, before the jump or before anything scrolls, so it outlives the view, and lands there on a pop.
- Same-page entries are otherwise harmless: `useStudySessionAway` keeps the element under review, and `sourceReveal` reveals an entry's highlight only once (`revealedKeys`).
