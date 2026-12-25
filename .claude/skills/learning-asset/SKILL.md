---
name: learning-asset
description: >
    How Amber's text learning asset view works and how to extend it. Use when adding a feature to
    the learning asset reader, changing how splits mount, measure or scroll, touching its read point,
    marks or find-in-page, or working with `LearningAssetView`, `useReaderCore`, `navigate`,
    `LearningAssetPlugin`, `SplitSlot` or `ReadingPosition`. Not for the PDF view (`PdfView/`).
---

# Learning asset view

`src/features/ElementViewer/LearningAssetView/` renders a learning asset's **splits** (one Lexical
document each) as a virtualized stack: live editors near the viewport, placeholders elsewhere.

- `core/` — `ReaderCoreProvider` owns mounting, heights, content roots, navigation and reading
  anchors; plugins read it via `useReaderCore()`.
- `plugins/` — features (`readPoint`, `marks`, `search`, `tableOfContents`, `sourceReveal`, `anchors`, `recallCheckpoints` (see the `recall` skill), `collect`, `viewedBlocks` (tells the AI chat what's on screen, from `anchors.visibleBlocks()`)), each a `LearningAssetPlugin`
  (`plugins/types.ts`) listed in `plugins/index.ts`.
- `../marks/`, `../readPoint/` — shared with the PDF view (mark storage and UI, read point
  precedence and saving); keep them renderer-agnostic. `useReadPointPlacement` publishes the
  current precedence to `app.readPointSource` and `useMarks` the set marks and their progress to `app.openMarks`
  (both cleared on unmount) for the header's `QuickSettings`, so a change never needs a
  separate dispatch to show there.

## Adding a feature

Add `plugins/<name>/` and list it in `learningAssetPlugins`, using only the parts you need:
`Provider` (view-wide hooks + its own context), `SplitPlugin` (Lexical plugin in each mounted
split; seq from `useSplit()`), `ContextMenuItems` (a menu section; the host adds dividers and
`contextMenuOrder` sets its place), `Overlay`.

- Never add feature props to `LearningAssetView`, `SplitSlot` or `ElementEditor`. If the core lacks
  something, add a general capability to `ReaderCore`.
- List order is nesting order: a plugin may only read contexts of plugins before it (`marks`
  follows `readPoint` because it draws the read point).
- A `SplitPlugin` exists only while its split is mounted; whole-asset logic belongs in the
  `Provider`, using `splits` metadata and `getHeight`.
- React to editor events with a Lexical command listener in a `SplitPlugin` (e.g.
  `HIGHLIGHT_CREATED_COMMAND` in `readPoint/ExtractReadPointPlugin`), not a core event bus.
- Read point and mark commands are typed `ReadingCommand`s: send with
  `dispatch(runReadingCommand(command))`, handle with `useReadingCommand`
  (`src/commands/readingCommands.ts`). Both views handle the same ones. A command is a Redux request
  with a `seq`, so it reaches a handler after the next render, and never one that mounts later.

## Collect

`plugins/collect/` handles Collect in the text view, on the code every text view shares (`../collect/`: `CollectPlugin` in each
editor, `CollectedPiecesOverlay`; extracts and cards use `useElementCollect` where this has `CollectProvider` and
`useSourceEdits`, as their editors don't mount on demand): Collect (`COLLECT_SELECTION_COMMAND`, sent by the
selection menu) stores the selection's split, its offsets in the split's text and the text in and around it
(`pieceLocation.ts`, which counts an equation or image as one character, unlike find in page's
`buildOffsetMap`). `findPieceStart` finds it again by those after edits elsewhere moved it, while a piece whose
own text changed is skipped rather than misplaced, which also covers pieces brought back on reopening the asset
or after a restart (`useCollectedPieces`). Collecting moves the read point to the piece's end at `extract` precedence, as the
reader is moving along; making the extract later doesn't move it again (`existingElement`), in both views.
`CollectProvider` handles
`reveal-collected-piece`: it navigates to the piece's split and lands on the start of its drawn range (`landOnRange`), found by the
piece's place among that split's pieces in list order (`collectRangesKey`). Pieces are
painted from the view's own `SearchHighlightRegistry` (`useCollectedPieceRanges`) by `CollectedPiecesOverlay`, never written
into the split. Their splits mount and unmount like any other while collecting, as a kept one is a whole live
editor. Highlights can only change in a mounted editor, so they're queued per asset as source edits
(`utils/pendingSourceEdits.ts`, in local storage): those to add, queued when the extract is made, and those to
remove, on the `remove-highlights` command, as one extract can have highlights in several splits. One asked for after the asset was left waits in local storage
(`utils/pendingHighlightRemovals.ts`) for `useRemoveHighlightsCommand` to take on the next visit. A
`HighlightGroup` (`collect/highlightGroup.ts`) ties an extract's highlights in all splits together, made or removed:
undoing or redoing one of its edits in any split drops the unsaved opposite edits, trashes or restores the elements,
brings the pieces back or takes them, and queues the same change for the other splits. It lasts one visit, so edits
resumed on a later one undo alone. Never unwrap a highlight outside this queue, or a failed save brings it back.
`useSourceEdits` works through the queue in order, through what each split registered (`registerEditor`),
mounting one that isn't live just for that with `ReaderCore.keepMounted`, and resumes it when the asset is
opened again. An edit leaves the queue only once `onSplitSaved` reports
content that has it (`isSourceEditSaved`), or when it has nothing to change, so a failed save is made up for on
the next visit. Edits also wait when the splits or a split's content couldn't be loaded
(`hasSplitFailedToLoad`), as its empty editor would look like there's nothing to change.

## In-document links

An imported link to a spot in the same document (`#methods`, a PDF's `#page-3`, a footnote) is kept as a
LinkNode with that URL. Before sanitizing drops ids, `normalize`'s `markLinkTargets`
(`features/Import/normalize/linkTargets.ts`) wraps each target's leading content in `<amber-anchor
data-anchor>`. The headless converter's `anchorImportConversions` then marks the first node made from it, and
`$liftAnchorsToBlocks` moves the mark to its block's `anchorsState`, a list saved as `"$": {"anchors": […]}`
(`components/Editor/plugins/AnchorPlugin/`). A target missing from the article leaves its link resolved against
the page as before. Defuddle drops headings' ids, so the URL import gives them back by matching heading text
(`rememberHeadingTargets`/`restoreHeadingIds`, the n-th heading of a text taking the n-th one's id), the PDF
import wraps each page in `id="page-N"` and scopes footnote ids per page (`wrap_page`), and the EPUB import
wraps each chapter in `id="chapter-N"`, prefixing its ids with that and pointing links between chapters at them
(`scope_chapter_links`), as chapters reuse ids. marked gives Markdown headings no ids, so the Markdown import adds
GitHub's (`addHeadingIds`), which Markdown's links are written for. Ctrl/cmd+click (or the link menu's "Go to target") on such a
link goes through `LinkOpenerProvider`: in a split, to `plugins/anchors/`'s `AnchorNavigatorContext`, which
covers only the splits' registered editors; in any other editor, a scroll within it. `plugins/anchors/` looks
in the mounted splits' editors first, which hold unsaved edits, then asks `find_learning_asset_anchor`, which
matches the same state in the stored splits, ignoring a hit in a mounted split, whose live editor wins.
It lands on the anchored node itself (`landOnAnchor`), not just its top-level block, as a book's endnotes are the
items of one list; the block is the fallback.
Following one pushes a history entry for the same page, so back and forward (the `go-back` command, the mouse,
Android's back button) step between spots: `AnchorsProvider` saves where each entry was left by `location.key`
in the `linkHistory` slice (`getViewPosition`, before the jump, or as back or forward leaves an entry, before
anything scrolls), so it outlives the view, and lands there on a pop. A lookup answering after the page changed
or the view closed is dropped (`lookupRef`). Same-page entries are otherwise harmless: `useStudySessionAway`
keeps the element under review, and `sourceReveal` reveals an entry's highlight only once (`revealedKeys`).

## Recall checkpoints

`plugins/recallCheckpoints/` puts a box after each section asking the reader to write down what
they remember, with AI feedback and gutter markers on what they missed. Load the `recall` skill
before changing it: it covers how sections are placed and keyed, saving, the card's room in the
editor, the text blur and the feedback.

## Positions and scrolling

- `ReadingPosition { split: seq, block }` — `block` indexes the Lexical root's top-level children.
  `NO_READ_POINT` means none (`isNoReadPoint`).
- Always scroll with `navigate(seq, land)`: it pre-scrolls to the split's estimated offset, mounts
  it, waits a painted frame, then calls `land(root, scrollElement)`. Use `landOnBlock`. The last request
  wins. Past the header's fixed zone a block lands flush with the top and the header is hidden
  (`hideHeadroom`); measure "the top" with `getViewportTop()` from `useReaderCore()`, which is below
  the header while it's shown, never a fixed header height.
- **The opening landing** (`land`'s `opening` argument) keeps the header and the study footer shown
  (`showHeadroom`), so Later and Next are at hand without a scroll that would move the read point. It
  lands below the header; the PDF view does the same with `goToPage`'s `opening`.
- The stack is transparent until the opening landing is done (`opened` from `useSplitNavigator`), as the
  asset's start would otherwise show for a moment before the jump. It's still laid out and measured. What a
  plugin draws outside the stack, hides itself until `useReaderCore().opened`, or until
  `settled` if it's placed by the splits' heights, like the scrollbar ticks, which would jump as the neighbours mount.
- On opening, only the initial split mounts; its neighbours follow a painted frame after the landing
  (or the start showing, without a read point), as building three editors at once held up the text. So
  don't expect a neighbour's content root right after `restoredRef` flips.
- Until the reader's first input, `useSplitNavigator` repeats the last landing whenever the stack's height
  changes (`holdLandingRef`): the splits around it swap estimated heights for real ones, WebKit has no
  scroll anchoring, and a landing near the end can be clamped short at first. So a `land` must be safe to repeat. It
  returns the block it landed on: scrolling stops only on whole screen pixels, so each repeat rounds differently,
  and `nudgeTo` shifts the stack by that fraction or the text would shake.
- While a jump (including the read point restore on open) lands, the mount window is locked onto its
  split and neighbours, so the viewport observer can't move it until the jump has landed.
- A fast scroll or a long scrollbar drag doesn't mount the splits it flies past: the mount window
  follows `primarySeq` only while reading, and otherwise waits for the scroll to settle. So a split
  can mount after scrolling stops, and `primarySeq`'s content root may briefly not exist.
- Measure "on scroll" through `onViewportChange(listener)`, never a raw scroll listener, as
  `readPoint` and `tableOfContents` do. It fires once a frame, and also when the top split mounts
  after a fast scroll settles.
- **Resuming a review.** `initialViewPosition` (a `ViewPosition`: top block plus `scrollTop`'s
  offset past it) opens there instead of the read point, shifted below the header if it was left with
  the header hidden (`headerHidden`). `onLeave` reports where the reader was on
  unmount (`null` if they never scrolled). Scrolling is only measured while `onLeave` is set, so
  pass it only for the study session's asset under review. Every open of that asset (Return, the
  sidebar, back) uses both through `useReviewResume`; the read point does the same for its
  precedence (`resumeSource`/`onLeave` on `useReadPointPlacement`).
- `getViewPosition()` is where the reader is, with the header's state, for `landOnViewPosition` to go back to
  (review resume and in-document links' history).
- `getContentRoot(seq)` is `undefined` for unmounted splits — handle it; don't query the DOM.
- **Anchors.** For "here" actions use `anchors.resolveVisibleAnchor()`. For the block at the viewport
  top use `anchors.topVisibleBlock()`, as the read point and the table of contents do, never
  `primarySeq` with a block of your own: the header can cover the rest of `primarySeq`'s split, and the
  top block is then in the next one. `anchors.topVisible()` adds the scroll
  offset past it, at the cost of another layout read, for the remembered view position.
- Land with `scrollGeometry.ts`'s `contentTopOf`/`jumpTo`, which hide the header past its fixed
  zone like every other landing.
- To keep something the reader is using on screen (not a jump), land with `revealRange`: it scrolls
  smoothly by the least that shows a range between the header, the footer and an on-screen keyboard.
- Per-split ref callbacks must be stable: use `useKeyedRefCallbacks`.

## Opening at a spot

A navigation that opens an asset at one place, not to read it (a global search result, the Origin
panel's "Derived from" link), passes `spotNavigationState()` (`src/types/elements/`) as router
state. Outside its review the read point then opens at `lookup` precedence
(`useOpeningReadPointSource`), so only a manual set moves it. `revealHighlightOf` asks the view to
scroll to the highlight that element was made from: `sourceReveal` looks it up with
`find_learning_asset_highlights`, the PDF view's `PdfSourceReveal` from its loaded highlights, and an
extract with `RevealHighlightPlugin`.

`revealBlock` (`blockNavigationState`, an AI link to a passage) asks for a block counted through the whole element
instead: `sourceReveal` finds its split with `positionOfBlock`, and an extract scrolls with `RevealBlockPlugin`. The
count is the text's when the link was written, so later edits above the passage shift it.

What's drawn beside a block (in a `BlockLevelBox`, or placed by `useSpaceAfterBlock`) is moved in the DOM from a
`ResizeObserver`, so it moves in the frame its block does: images loading and recall boxes push blocks
while the text is held in place, and a render later the markers would show a frame off screen. Never call
`flushSync` in a `ResizeObserver`: it also applies every other pending update, and what those resize logs
"ResizeObserver loop completed with undelivered notifications", as the main `ScrollArea` watches the text's height.

The read point's gutter marker shows how far through it is in its tooltip, as marks do, from
`useMarksContext().progressOf`.

## Testing

Tests mirror the source under `src/__test__/features/ElementViewer/LearningAssetView/`. Fake roots
as `div`s with stubbed `getBoundingClientRect`, and fake the core contexts as in
`SplitSlot.test.tsx`. jsdom has no layout, so check scrolling changes in `npm run tauri dev`.
