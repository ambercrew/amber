# Collect in the text reader

What Collect does for the reader, and what every text view shares, is in `.claude/rules/editor.md`. This covers the learning asset's own part (`plugins/collect/`), needed because its splits mount on demand: `CollectProvider` and `useSourceEdits` stand where extracts and cards use `useElementCollect`.

## Finding a piece again

- `COLLECT_SELECTION_COMMAND` stores the selection's split, its offsets in the split's text and the text in and around it (`pieceLocation.ts`, which counts an equation or image as one character, unlike find in page's `buildOffsetMap`).
- `findPieceStart` finds it by those after edits elsewhere moved it. A piece whose own text changed is skipped rather than misplaced, which also covers pieces brought back on reopening the asset or after a restart.
- `reveal-collected-piece` navigates to the piece's split and lands on its drawn range (`landOnRange`), found by the piece's place among that split's pieces in list order (`collectRangesKey`).

## While collecting

- Pieces are painted by `CollectedPiecesOverlay` from the view's own `SearchHighlightRegistry`, never written into the split.
- Their splits mount and unmount like any other, as a kept one is a whole live editor.
- Collecting moves the read point to the piece's end at `extract` precedence, as the reader is moving along. Making the extract later doesn't move it again (`existingElement`), in the PDF view too.

## Changing highlights in splits that aren't mounted

Highlights can only change in a mounted editor, so every change is queued per asset as a source edit in local storage (`utils/pendingSourceEdits.ts`): those to add when the extract is made, and those to remove on `remove-highlights`, as one extract can have highlights in several splits. **Never unwrap a highlight outside this queue**, or a failed save brings it back.

- `useSourceEdits` works through it in order, mounting a split that isn't live just for that with `ReaderCore.keepMounted`, and resumes when the asset is opened again.
- An edit leaves the queue only once `onSplitSaved` reports content that has it (`isSourceEditSaved`), or when it has nothing to change, so a failed save is made up for on the next visit.
- Edits wait when the splits or a split's content couldn't be loaded (`hasSplitFailedToLoad`), as its empty editor would look like there's nothing to change.
- A removal asked for after the asset was left waits in local storage (`utils/pendingHighlightRemovals.ts`) for `useRemoveHighlightsCommand` to take on the next visit.

## Undo

A `HighlightGroup` (`collect/highlightGroup.ts`) ties an extract's highlights in all splits together, made or removed. Undoing or redoing one of its edits in any split drops the unsaved opposite edits, trashes or restores the elements, brings the pieces back or takes them, and queues the same change for the other splits. It lasts one visit, so edits resumed on a later one undo alone.
