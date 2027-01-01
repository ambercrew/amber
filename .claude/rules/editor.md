---
paths:
    - "src/components/Editor/**"
    - "src/features/ElementViewer/{utils,collect}/**"
    - "src-tauri/src/elements/value_objects/lexical_document.rs"
    - "src-tauri/src/elements/utils/lexical_json.rs"
---

# Rich text editor (Lexical)

- It's built with Lexical's extension system (`defineExtension`), not the older plugin-array API.
- `editorExtension.ts` exports the `editorNodes`, `editorExtensionDependencies` and `editorTheme` that both `Editor.tsx` and the headless converter (`lexicalJsonConversion.ts`) use. Put a new node, dependency or static theme key there, never in one of them, or the two read the same content differently.
- Content is stored and passed as Lexical JSON. In Rust it's a `LexicalDocument`, with what's read from it as methods; take and return it rather than a `String`, converting only where it leaves for SQL, the frontend or Anki. Lexical's node names and JSON walkers live in `lexical_json.rs`.

- Find in page's matches and collected pieces are boxes drawn over the text (`SearchHighlightRegistry`), not the CSS Custom Highlight API, which some devices' WebViews lack.
- Text dragged within or between editors is moved, by Lexical. Dragged anywhere else, like into the AI chat, it's copied (`DragOutCopiesExtension`), as the browser would take it out of the source.

## Updates that aren't edits

An update made as the reader scrolls (like highlighting code) needs:

- `SKIP_SCROLL_INTO_VIEW_TAG`, or Lexical scrolls back to the caret;
- `SKIP_DOM_SELECTION_TAG` while the editor isn't focused, as restoring its caret takes the focus from the field being typed in (`SKIP_SELECTION_FOCUS_TAG` doesn't prevent that);
- `HISTORY_MERGE_TAG`, so it isn't saved or undone as an edit.

Highlighting code with Shiki is slow (about 200 ms for a code-heavy asset), so past an editor's first 2,000 characters of code `CodeHighlightExtension` leaves a block plain until it's near the view.

## Undo that reaches beyond the text

- An edit that also changes something outside the editor calls `$addHistoryEffect({ undo, redo })` inside its `editor.update`. That makes it an undo step of its own, whose effects run whenever exactly that step is undone or redone. Making an extract or cloze uses it (undo trashes it, redo restores it), as does collecting a piece.
- Don't work out what to undo from which highlights are in the text: undoing a paste of a highlighted passage would then trash its extract.
- **Remove highlights only through the `remove-highlights` command**, sent with `utils/removeHighlights.ts` once the elements are trashed, so one that can't be trashed keeps its highlights. The helper keeps the removal for the next visit when the source was left meanwhile.
- `collect/highlightGroup.ts` keeps one extract's highlights in every editor together. Undoing in one steps through the others' history (`stepHistoryQuietly`) instead of adding to it, so Ctrl+Z there doesn't reverse the undo.
- The history goes with its editor, so a split scrolled away or an element left can't be undone.
- **What that history can't reach** (an extract made from collected pieces, everything made in the PDF view) is confirmed with `useElementCreatedNotification`, whose Undo is offered only while the source is open and its view can take the command.

## Collect

Collect gathers selections and captured areas, in every text view and the PDF view, into one extract.

- It leaves the selection and its menu in place, its button saying "Added" for a moment, until the extract is made or the reader presses elsewhere.
- Pieces live per element in the `collectedPieces` slice, are set aside on leaving the element, and are kept in local storage for a restart, except captured images, which don't fit. Drop an element's pieces when it's deleted for good, never for being absent from the tree, as each account has its own database.
- They're drawn over the source, never saved into it, until `create-collected-extract` makes the extract and `collectedPiecesCommitted` has each view highlight them.
- Each editor of a text view has a `CollectPlugin`, told which of the element's editors it is (`seq`: a split, 0 in an extract, 0 or 1 for a card's front or back) and given its view's `CollectHost`: from `useElementCollect` for an extract or card, which must be told of each save (`onEditorSaved`), and from the `collect` plugin for a learning asset (`learning-asset` skill).
