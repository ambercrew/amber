---
paths:
    - "src/features/ElementViewer/cardTypes/**"
    - "src/features/ImageOcclusion/**"
    - "src/components/Editor/plugins/ClozePlugin/**"
    - "src/types/elements/card*.ts"
    - "src-tauri/src/image_occlusion/**"
    - "src-tauri/src/elements/value_objects/card_*.rs"
    - "src-tauri/src/elements/entities/card.rs"
    - "src-tauri/src/elements/utils/{cloze,occlusion}_*.rs"
---

# Card types

A card holds a `CardContent` (Rust and `src/types/elements/cardContent.ts`), whose fields are Lexical documents: `basic` a front and a back, `cloze` and `imageOcclusion` one `text`, answered in place, and an optional `extra` shown with the answer (never blank). The type decides how a card is shown, edited and answered, never how it's scheduled.

- `documents()`/`cardDocuments` list the fields in order. Search, naming and find in page all go through them; keep them there.
- `set_card_type` turns a card into another type without losing anything, never to or from an occlusion. `CardTypeField` runs `saveOpenEditors` first, as it converts what's saved, and stops when that fails.
- What knows no types, above all Anki, reads a card as a question and an answer (`CardContent::sides`) and gives it back with `from_sides` (an import, whose back may say more than the answer) or `from_edited_sides` (an edit in Anki, whose back is the answer).
- `CardElementViewer` keeps the content and saves it. It's remounted by a refresh or a type change made here, never because the stored type differs, as a sync's reload changes that before it saves what was typed.

## Adding a type

1. Add a migration with it, so older devices stop syncing until they update: they'd read it as basic and save it back as one, dropping its fields.
2. Add its variant to `CardContent` and `CardType` on both sides and follow the compiler: its renderer (`cardTypes/CardContentView.tsx`; those answered in place share `InPlaceCardView`), `documents`, `sides`, `into_type`, its labels in `cardTypeOptions.ts` (`CARD_FIELD_LABELS` too) and its icon.

## Cards saved before they had content

Before migration 22 a card had two sides in `front`/`back`. `convert_cards_without_content` converts them on opening the database and after a sync, as older rows still arrive; nothing else may read those columns. It keeps `content_modified_at`, so Anki edits are judged by the card's last real change. It assumes every device updates and syncs at about the same time: `cards` syncs whole rows, so converting stale sides can overwrite an edit made elsewhere.

## Cloze syntax

- Clozes are stored as plain text: `{{answer}}`, `{{answer::hint}}` or Anki's `{{c1::answer::hint}}`. The answer may hold formatting and equations. A blank or `...` hint counts as none.
- **`clozeSyntax.ts` and `cloze_syntax.rs` must read it the same way**: a block at a time (a list item or table paragraph too), through an extract's highlight or a link over it (kept around its text, in Anki's sides too), never in inline code or inside an equation. The AI's cloze tools use the same parser.
- `\` before `{`, `}`, `:` or `\` makes it text. **Whatever turns text into a cloze must escape what would read as syntax**: brace pairs in the text (`escapeClozeText`, `escape_cloze_text`), and in the hidden part every brace and `::` (`escapeClozeAnswer`, `escape_cloze_answer`), read with the text around each run, as a pair may be half bold, so a template's `{{name}}` stays text and `{{std\:\:vector}}` hides `std::vector`. A hint is escaped too (`escapeClozeHint`). Anki gets its sides without the escapes.
- Making a cloze from a cloze card makes a new card hiding only the selection: `$unwrapClozes` leaves the source's other clozes as their answers. A selection holding only a hint or syntax makes no card. It runs only when the source's editor marks clozes, as braces in any other text are just text.
- **A cloze made in a learning asset takes only the passage around it**, as the whole split or page is too much for a card: the shortest extract's highlight the selection is inside, or else its blocks in a text (`$keepClozePassage`) and its sentences in a PDF (`readClozePassage`). Something is always left around the cloze, or the card would only be a blank: a highlight that is all selected doesn't count, and a whole paragraph or sentence brings those beside it. A PDF's sentence goes on over the page and past common abbreviations. One made in an extract or card takes the whole text.
- **That card goes under the element its text came from** (`clozeCardMeta`): the extract, or the learning asset when no extract gave it or that one is gone. Its origin stays the learning asset (`inheritedFrom`), where its highlight is; the extract's own text isn't changed. Removing the extract's highlight trashes the card too, so its highlight goes along and the dialog counts it (`elementsToTrash`).
- **A code block is read too, so making a cloze in one escapes the code's own `{{`.** One with no `{{`, escaped or not, is left alone (`codeHoldsSyntax`, `code_holds_syntax`), or the `\\` in its strings and regexes would read as escapes. `CodeHighlightExtension` keeps the marks and tokens, as they're no plain text. Mark a block once per update, in `CodeNode`'s transform, as doing it per token took seconds on long code. Lexical's keys for code refuse anything but code tokens, so `registerCodeKeys` unmarks the block for them first. Anki gets such an answer as plain text.
- All clozes of a card are hidden together, as it has one schedule.

## Clozes in the editor

- **The editor's marks are never stored.** `ClozePartNode` styles the syntax and reads back as plain text; `ClozeCardView` saves through `toPlainSyntax`, and `$prepareCopiedContent` does the same for extracts and cards.
- Shown, a cloze is folded to its tinted answer unless the caret is in it, without brackets, as those mean it's still hidden. Folded braces keep their full height, as a caret beside zero-size text isn't drawn. An escaping `\` is folded away too.
- **While a card is asked, each cloze is a `ClozeTokenNode`** shown as `[hint]`, holding the nodes it was written with, so the answer isn't in the text at all. Don't go back to hiding it with CSS: the caret, deletions, selections and IMEs then each need a guard.
- A token turns back into text once the answer is shown or it's pasted elsewhere. An undo runs no transforms, so the plugin converts again after one.
- A token's hint is edited in place in an island Lexical leaves to the browser; `registerClozeHints` only saves what's typed and moves the caret in and out. An empty one's dots are text while the caret is in it, so they can be edited and kept, and are never saved on their own.
- `ClozeHiddenNode` is only a placeholder on a front in sides.

## Image occlusions

The text holds the image once, its `occlusionTarget` naming the mask the card quizzes. `OcclusionCardView` keeps that one editor mounted and lifts the mask through `renderOcclusionOverlay`, so the image never reloads or moves. The target's stored `revealed` only matters in sides.
