---
paths:
    - "src/features/ElementViewer/PdfView/**"
    - "src-tauri/src/elements/**/*pdf*"
---

# PDF view

It mirrors the text view (`learning-asset` skill) without a plugin registry: features are providers nested in `PdfDocumentContent`, one folder each. Marks and the read point are shared with it (`../marks/`, `../readPoint/`), so keep those renderer-agnostic.

- **Jump only with `goToPage(page, options)`** (`usePdfCore()`), which moves embedpdf's `Stage` and hides the header, except for the `opening` jump. A jump a plugin makes itself, like a search match, calls `announceJump()` instead.
- **Highlights never go into the PDF.** They're our own JSON (embedpdf 2's annotation transfer format, which older builds still read), drawn on each page in the editor's translucent tint multiplied onto the page, so overlaps deepen and text stays black.
- **The view saves its highlights with `previousHighlightsJson`**, and `merge_pdf_highlights` applies only what changed between the two. The backend can add highlights the view hasn't loaded (a capture's regions, saved in `create_extract`'s transaction), so a stale save must never drop them. A stored value that isn't a list counts as empty, as the view shows it.
- A highlight is saved as boxes, not characters. To read its text, match them with where the characters are, from our own `pdfTextLayoutPlugin`, as embedpdf's selection plugin doesn't give that.
- Capture area is started from the toolbar or the `capture-area` command. It makes an image extract or attaches the image to the AI chat, so it offers no Cloze or AI cards, which work from text.
- Everything made here is undone from its notification, as the view has no editor history (`.claude/rules/editor.md`).
- `PdfSourceReveal` opens an element's source at its first highlight in reading order, or at the page when a stored highlight has no `rect`.
- Headings go to the side panel through the `tableOfContents` slice, with the `go-to-table-of-contents-entry` reading command handled here, as in the text view.
