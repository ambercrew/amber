---
name: learning-asset
description: >
    How Amber's text learning asset view works and how to extend it. Use when adding a feature to the learning asset
    reader, changing how splits mount, measure or scroll, how an asset opens or a study session returns to it, touching
    its read point, marks, find in page, Collect or links within a document, or working with `LearningAssetView`,
    `useReaderCore`, `navigate`, `LearningAssetPlugin`, `SplitSlot` or `ReadingPosition`. Not for the PDF view
    (`PdfView/`).
---

# Learning asset view

`src/features/ElementViewer/LearningAssetView/` renders a learning asset's **splits** (one Lexical document each) as a virtualized stack: live editors near the viewport, placeholders elsewhere. `core/` (`ReaderCoreProvider`, read with `useReaderCore()`) owns mounting, heights, navigation and reading anchors, and each feature is a plugin. `../marks/` and `../readPoint/` are shared with the PDF view, so keep them renderer-agnostic.

## What breaks most easily

- **Scroll only with `navigate(seq, land)`**, and make `land` safe to repeat: until the reader's first input it runs again whenever the stack's height changes, as real heights replace estimated ones.
- **A split may not be mounted**, even the one at the top (`primarySeq`) after a fast scroll, and an opening asset's neighbours mount only once the first split shows. `getContentRoot(seq)` is then `undefined`: handle that, and never query the DOM instead.
- **Put a feature in a plugin**, never in a prop on `LearningAssetView`, `SplitSlot` or `ElementEditor`. If the core lacks something, add a general capability to `ReaderCore`.
- **Listen to scrolling through `onViewportChange`**, never a raw scroll listener. It fires once a frame, and also when the top split mounts after a fast scroll settles.
- **Never unwrap a highlight outside Collect's queue** ([references/collect.md](references/collect.md)), or a failed save brings it back.

## Adding a feature

Add `plugins/<name>/`, a `LearningAssetPlugin` with only the parts you need, and list it in `learningAssetPlugins`:

- **`Provider`**: view-wide hooks and the plugin's own context. Logic about the whole asset belongs here, using `splits` metadata and `getHeight`.
- **`SplitPlugin`**: a Lexical plugin that exists only while its split is mounted, whose seq comes from `useSplit()`. React to editor events here with a Lexical command listener (`HIGHLIGHT_CREATED_COMMAND` in `ExtractReadPointPlugin`), not a core event bus.
- **`ContextMenuItems`**: a menu section. The host adds the dividers, and `contextMenuOrder` sets its place.
- **`Overlay`**: rendered once, beside the split stack.

List order is nesting order, so a plugin may only read the contexts of those before it (`marks` follows `readPoint` because it draws the read point).

Read point and mark commands are `ReadingCommand`s, sent with `dispatch(runReadingCommand(command))` and handled with `useReadingCommand`. Only the handlers mounted when one is sent hear it. The read point's source and the set marks reach Quick settings through the `app` slice by themselves.

## Read before changing

- [references/collect.md](references/collect.md): the `collect` plugin, how a piece is found again after edits, and the queue that adds and removes highlights in splits that aren't mounted.
- [references/in-document-links.md](references/in-document-links.md): the `anchors` plugin, how each import keeps link targets, and how back and forward step between spots.
- The `recall` skill: `plugins/recallCheckpoints/`, the box after each section.

## Landing on a position

- A `ReadingPosition` is `{ split: seq, block }`, where `block` indexes the Lexical root's top-level children. `NO_READ_POINT` means none (`isNoReadPoint`).
- `navigate` scrolls to the split's estimated offset, mounts it, waits a painted frame, then calls `land(root, scrollElement)`; the last request wins. Land with `landOnBlock`, or `contentTopOf`/`jumpTo` from `scrollGeometry.ts`.
- Past the header's fixed zone a block lands flush with the top and the header hides. Measure the top with `getViewportTop()`, which is below the header while it's shown, never with a fixed header height.
- **The opening landing** (`land`'s `opening` argument) keeps the header and the study footer shown, so Later and Next are at hand without a scroll that would move the read point. The PDF view's `goToPage` has the same option.
- **Nothing shows until the opening landing is done** (`opened`), or the asset's start would show for a moment before the jump. What a plugin draws outside the stack hides itself until `opened`, or until `settled` if the splits' heights place it, like the scrollbar ticks.
- `land` returns the block it landed on: scrolling stops only on whole pixels, so each repeat rounds differently, and `nudgeTo` shifts the stack by that fraction or the text would shake.
- While a jump lands, the mount window is locked onto its split and neighbours. A fast scroll or a long scrollbar drag mounts nothing it flies past: the window waits for it to settle.
- A jump doesn't flash its target: that was tried for the read point, marks and pages, and taken out.
- To keep something in use on screen, which isn't a jump, land with `revealRange`: it scrolls smoothly by the least that shows a range between the header, the footer and an on-screen keyboard.

## Where the reader is

- For "here" actions use `anchors.resolveVisibleAnchor()`. For the block at the viewport's top use `anchors.topVisibleBlock()`, never `primarySeq` with a block of your own: the header can cover the rest of its split, and the top block is then in the next one. `anchors.topVisible()` adds the scroll offset past the block, at the cost of another layout read.
- `getViewPosition()` is where the reader is, with the header's state, for `landOnViewPosition` to go back to.
- **Resuming a review:** `initialViewPosition` opens the asset there instead of at its read point, and `onLeave` reports where the reader was on unmount (`null` if they never scrolled). Scrolling is only measured while `onLeave` is set, so pass it only for the study session's asset under review. `useReviewResume` does both for every way of opening it, along with the read point's precedence (`resumeSource`).
- What's drawn beside a block (in a `BlockLevelBox`, or placed by `useSpaceAfterBlock`) is moved in the DOM from a `ResizeObserver`, so it moves in the same frame as its block, which images loading and recall boxes push around.
- Never call `flushSync` in a `ResizeObserver`: it also applies every other pending update, and what those resize logs "ResizeObserver loop completed with undelivered notifications", as the main `ScrollArea` watches the text's height.
- Per-split ref callbacks must be stable: use `useKeyedRefCallbacks`.

## Opening at a spot

- A navigation that opens an asset at one place, not to read it (a search result, the Origin panel's link), passes `spotNavigationState()` as router state. Outside its review the read point then opens at `lookup` precedence, so only a manual set moves it.
- `revealHighlightOf` scrolls to the highlight that element was made from. `sourceReveal` looks it up with `find_learning_asset_highlights`, the PDF view's `PdfSourceReveal` from its loaded highlights, and an extract with `RevealHighlightPlugin`.
- `revealBlock` (`blockNavigationState`, an AI link to a passage) counts blocks through the whole element, as its text was when the link was written, so later edits above the passage shift it. `sourceReveal` finds the split with `positionOfBlock`, and an extract scrolls with `RevealBlockPlugin`.

## Testing

Tests mirror the source under `src/__test__/features/ElementViewer/LearningAssetView/`. Fake roots as `div`s with stubbed `getBoundingClientRect`, and fake the core contexts as in `SplitSlot.test.tsx`. jsdom has no layout, so check scrolling changes in `npm run tauri dev`.
