---
name: recall
description: How Amber's recall checkpoints work, end to end, and the rules that keep them correct. Use this skill whenever a task touches recall in any way, even if the user doesn't say "recall checkpoint": the box after each section asking the reader what they remember, where sections start and end (`find_sections`, `place`, `rematch`, section keys), the recall settings on a study profile (`recallEnabled`, `recallHeadingLevel`, `recallMinWords`), the `recall_*` tables, their migration or their sync, the AI feedback on a recall and its gutter markers, the text blur while writing, or files under `src-tauri/src/recall/`, `src/api/recall/` and `LearningAssetView/plugins/recallCheckpoints/`.
---

# Recall checkpoints

After each section of a learning asset's text, a box asks the reader to write down what they
remember. Clicking into it blurs the text, so the answer comes from memory. When they're done they
can ask the AI for feedback: what they covered, missed or got wrong, each tied to a quote. Every point's link
selects its quote, so the reader sees where it is; a missed or wrong one's reads "Select in text to
extract", as the reader makes the extract or cloze themselves, as writing them is part of learning. The AI never suggests cards or a quiz. They can try
again (earlier tries stay readable from a picker), skip a checkpoint (it collapses to one line) or
remove it (it disappears, with an Undo notification).

Recall is on by default and set per study profile (`recallEnabled`, `recallHeadingLevel`,
`recallMinWords`; edited in `ProfileForm`'s `RecallCheckpointsFields` (Learning assets tab), capped by
`MAX_RECALL_HEADING_LEVEL` and `MAX_RECALL_MIN_WORDS` in `study_profile.rs`).

Load the `learning-asset` skill too when changing the reader side (mounting, `navigate`, the
gutter), and `amber-ai` when changing the feedback's prompt, schema or AI call.

## Where things are

| Part                       | Files                                                                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Commands                   | `recall/recall_api.rs`: `get_recall_sections`, `get_recall_checkpoints`, `save_recall_checkpoint`; the feedback is `ai_integration_api.rs`'s `get_recall_feedback` |
| Placing sections           | `recall/utils/recall_sections.rs` (`find_sections`), `section_placement.rs` (`place`, `rematch`), `section_keys.rs` (`SectionKeys`), `DefaultRecallSectionService` |
| Saving what the reader did | `DefaultRecallCheckpointService`, `RecallCheckpoint`, `RecallAttempt`, `SectionId`, `RecallAttemptId`                                                              |
| Locating AI quotes         | `recall/utils/quote_locator.rs` (backend), `quoteRange.ts` (frontend, same matching)                                                                               |
| AI feedback                | `ai_integration`'s `RecallCoach` (`prepare_feedback`, `RecallFeedbackJob::run`, its `PREAMBLE`), `json_schemas/recall_feedback.rs`                                 |
| Schema                     | `migrations/0021_add_card_review_stability_fast.sql`; sync config in `sync/bootstrap.rs`                                                                           |
| Frontend                   | `src/api/recall/`, `LearningAssetView/plugins/recallCheckpoints/` (provider, card, slot, gutter)                                                                   |
| Tests                      | inline `mod tests` in each Rust file; `src/__test__/features/ElementViewer/LearningAssetView/plugins/recallCheckpoints/`                                           |

## Tables

| Table                     | Synced        | Holds                                                                                                                        |
| ------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `recall_sections`         | yes, row mode | where each section starts (`RecallSectionStart`: asset, `section_key`, `seq`, block, heading); it ends where the next starts |
| `recall_section_settings` | yes, row mode | the profile settings the asset's sections were placed with                                                                   |
| `recall_stale_splits`     | no, local     | splits edited since they were placed, with an `edits` count, filled by triggers on `learning_asset_splits`                   |
| `recall_checkpoints`      | yes           | a section's `status`: shown, skipped or removed                                                                              |
| `recall_attempts`         | yes           | each try's text, `finished` and feedback (JSON), numbered from 0                                                             |

Sections are stored, not worked out on every look, so every device shows the same checkpoints and
opening an asset stays fast. Everything is keyed by the asset first (sync's `changedKeys` holds the
first primary key value), and `useElementSyncRefresh` skips every `recall_` table, as the plugin
reloads them itself; a new recall table must keep the `recall_` prefix. Attempts reference only the
asset, since sync's foreign keys are single-column, and attempts synced before their checkpoint's row
count as shown.

## Placing sections

`get_recall_sections` keeps the write lock short:

1. A read scope asks `get_placed_sections`. When the asset is placed with the profile's settings and
   nothing is stale, that's the answer. With recall off it's an empty list.
2. Otherwise `prepare_placement` works out the change, still read-only.
3. A short write scope runs `save_placement`. It checks the settings and starts again, and if another
   look saved first, it prepares again. Then it saves only the changed rows, the settings, and clears
   the stale rows whose `edits` count still matches (a split edited meanwhile stays listed).

The first look, and any look after the profile's settings change, runs `place`: `find_sections` over
the whole text.

- Sections start at headings at `recallHeadingLevel` or above, or at the highest level the text has
  when none is that high. The intro before the first heading is a section, and text with no
  headings is one, named after its opening words.
- One longer than `MAX_WORDS_PER_MIN_WORDS` (2.5) × `recallMinWords` is split at its highest
  subheadings that divide it, again while still long, or between paragraphs if it has none.
- Short ones join the next until they hold `recallMinWords` words, unless that would pass the ceiling
  and they hold half of it. A short last one joins the one before.

After an edit, only the stale splits are parsed again (`rematch`). Each start moves to a block with
its key's text, same-text starts keep their order, and a heading may move to another edited split.
One whose text is gone shifts as the start before it did, and is kept only on the same kind of block,
so a renamed heading stays a heading start. So edits never regroup sections; a section that grew
stays one until the settings change.

**Protected sections:** a section the reader recalled (any attempt) or skipped or removed is never
moved or dropped by `place` or `rematch` (`protected_keys`). Changing the settings must never lose
someone's recall.

## Section keys

A section's key (`SectionKey`, branded in TS) is the text it starts with, never a position, plus how
many sections before it start with the same text:

- a heading's text, without a leading `#`;
- `#` and a paragraph's first 8 words, so only paragraph keys start with `#`;
- `#start` for the intro.

Editing elsewhere leaves a recall on its section. Renaming the heading, or rewriting the paragraph's
opening, starts that section afresh. **Keys are saved and synced, so their format must never
change**; old checkpoints would silently detach.

## The frontend

`RecallCheckpointsProvider` (whole asset) loads the sections and checkpoints and owns:

- the per-section state, saving, and the request still running for each section's feedback
  (`feedbackPending`);
- which try each card's picker shows (`viewedAttemptOf`/`setViewedAttempt`, absent for the latest), and from that the gutter points.

It keeps these, rather than the card, because a card unmounts whenever its split leaves the mount
window. `RecallCheckpointsSplitPlugin` renders, in each mounted split, a `RecallCheckpointSlot` per
section ending there, and the split's `RecallGutter`.

It fetches the sections again when:

- a split was saved, after a pause (`onSplitSaved`);
- `STUDY_PROFILES_CHANGED_EVENT` fires;
- a sync changed `learning_asset_splits`, `recall_sections`, `recall_section_settings` or
  `study_profiles`, since the open element's details don't follow a profile edited elsewhere.

Sections are kept with the settings they were fetched for, so a settings change shows none until the
new ones arrive.

### Saving

A checkpoint is saved per section by `save_recall_checkpoint` through `callApi`: at once, or a pause
after typing for drafts. Only the attempts that aren't the objects last saved are sent
(`checkpointChanges`), so a draft writes and syncs one attempt row.

- Saves run in order on one promise chain, so an older state never commits after a newer one.
- Pending drafts flush before a sync, on close and on unmount. A failed save is retried on the next
  flush. The pre-sync flush resolves nothing, as `useElementSyncRefresh` takes `true` to mean the
  asset's own text was saved.
- A sync that changed `recall_checkpoints` or `recall_attempts` reloads them, but sections changed
  while the load ran, or with a draft not saved yet, keep their local state.
- A `finished` attempt is read-only, so its feedback always matches it and it can't be fixed after
  looking.

### The card

- **Room:** the card is absolutely positioned in the editor's anchor, in room `useSpaceAfterBlock`
  leaves after the section's last block. The room is the slot's border box, which takes in the card's
  `my="xl"` margins, so a removed card leaves none. It's added to what the block already has:
    - in the block's `padding-bottom`;
    - in its `margin-bottom` when its background or border would stretch over the card;
    - in the root's `padding-bottom` for a split's last block, whose margin would collapse out of the
      measured split.

    The card stays hidden until its height is measured, and the room is made before the frame it shows in
    paints (`useLayoutEffect`), or it would cover the text after its section for a moment on opening. A new
    height is rendered at the start of the next frame (`useBoxHeight`), never inside a `ResizeObserver`.

    The block is followed by node key (`useTrackedBlock`), so edits before the sections are fetched
    again keep it under the same block. Styles are set on Lexical's elements and set again on content
    updates and resizes, as Lexical may replace an element. Never insert DOM into the root.

- **Typography:** the anchor is inside Mantine's `Typography`, which spaces every `<p>` and `<h3>` as
  prose, so `RecallCheckpointCard.module.css` resets that inside the card.
- **Blur:** while the reader writes, every mounted split's root is blurred (`blurText` →
  `textBlurred`, applied by `useBlurredText`). That's only while writing, never on reopening. What's
  painted over the text, like the collected pieces' boxes (`CollectOverlay`) and find in page's matches (`SearchOverlay`), isn't in the root, so it
  blurs itself with `textBlurStyle`.
    - Writing ends on Esc, or on a click outside the card (`useClickOutside` on `mousedown`/`click`, as
      a `touchstart` also starts a scroll). It doesn't end on blur, which the card's own buttons cause.
    - "Try again" focuses the box a frame later, as the accordion panel shows only then.
    - `SUBMIT_RECALL_SHORTCUT` (mod+Enter) in the box runs the forward button: AI feedback, or "I'm done"
      with AI off; it does nothing on a draft under three words. Plain Enter stays a new line.
- **Scrolling:** the card scrolls itself into view (`revealRange` through `navigate`) only:
    - when writing starts, and again as an on-screen keyboard opens;
    - when the reader opens a step;
    - when feedback for the viewed try arrives while the card is on screen.

    It never scrolls on mount, or when the reader picks a try that already has feedback.

- **Removing:** a removed checkpoint renders nothing. `showRecallRemovedNotification` undoes it to
  the status it had.

### Feedback and the gutter

- **When it's sent:** feedback is offered whenever AI is on and sent only when the reader asks, so it
  has no switch of its own.
- **What it's sent:** the try, and each earlier non-empty try with its feedback, so a retry is judged
  consistently. A draft under three words (`isRecallWritten`) can't be finished or sent, so a stray
  key never costs an AI call: its buttons, shown even on an empty draft, are `data-disabled` (not `disabled`), so their tooltip
  still says why.
- **Locating quotes:** the backend locates each quote in the section and drops points whose quote
  isn't there. Positions are hints: blocks move once the text is edited. So both "Select in text" and
  the gutter find the block again with `quoteBlock(root, quote, from)`, where `from` is
  `quoteSearchStart`'s section start, never the saved `position`.
- **Selecting:** selecting a quote focuses the root so Lexical takes the selection and its floating
  menu offers Extract and Cloze.
- **Gutter markers:** each shown checkpoint's viewed try (the one its picker shows, the latest by
  default) marks its missed and wrong points beside the block their quote is in, one per block
  (covered points need nothing done), whether or not its feedback step is expanded, as the reader
  needs them while reading the text. A new try clears them until it has feedback of its own; skipping
  or removing the checkpoint hides them.
    - No markers show while the text is blurred, as they'd give answers away, or with AI off.
    - A point whose quote was edited away gets none.
    - `recallGutterPlacement` puts the marker beside the read point's and marks' markers without
      covering them, from the marks gutter's `gutterLayout`; keep the two in step.
    - The marker's menu uses `returnFocus={false}`, or closing it would take focus from the editor and
      hide the floating menu.

### Look and accessibility

- **Icons:** every recall icon is `RecallIcon` or a tone glyph (`RecalledIcon`, `PartlyRecalledIcon`,
  `MissedIcon`), all from `config/icons.ts`, in a light,
  circular `ThemeIcon` with `toneIconTint` or `RECALL_ICON_TINT` (Mantine's light background barely shows on the card).
  Glyphs are `THEME_ICON_GLYPH_SIZE` of their icon. Use Mantine sizes and relative units, not pixels.
- **Gutter marker:** the card's lightbulb icon (simple enough to read at gutter size, unlike the brain it replaced), one look for every point, as its menu labels each one. The menu (`shadow="md"`, like the app's other menus) shows each point's tone icon by its first line, as the card's rows do.
  The compact tab is one color (`RECALL_COMPACT_MARKER_COLOR`), so color never tells missed from
  wrong on its own.
- **Recall's color:** the primary, amber (`RECALL_COLOR`), but only ever as a tint
  (`RECALL_ICON_TINT`, amber-6 at 35%, stronger than the tones' so the circle shows), never filled
  amber, the read point's look.
- **Tones:** blue for covered, orange for missed, red for wrong, from `RECALL_TONE_STYLES`.
    - Solid marks (the quote bar, the compact tab) use an `accent`, one shade that clears 3:1 on the
      card in both schemes.
    - Colored text uses the theme's `--mantine-color-<color>-text`, set per scheme in `theme.ts`, as no
      shade clears 4.5:1 in both.
- **The text:** it's never tinted.

## Rules that break easily

- Never change the section key format, or the meaning of a stored column; both are synced.
- Never let a settings change or a re-match move or drop a protected section.
- Keep the AI call out of any open transaction: `prepare_feedback` reads inside the scope, and
  `RecallFeedbackJob::run` calls the model after it's closed.
- Never trust a feedback point's saved `position` for anything shown; find the quote again.
- Keep state a card needs after remounting (the viewed try, a request running) in the provider.
- Hide anything that reveals the text (markers, quotes) while `textBlurred`.
- A new recall table: name it `recall_…`, key it by the asset first, register it in
  `sync/bootstrap.rs`, and add it to the provider's sync reload.
- A schema change is a migration, and any migration stops older devices syncing until they update.

## Testing

- **Backend:** each file's inline tests, plus the service tests for the race where an edit lands
  while sections are being worked out.
- **Frontend:** in `src/__test__/.../recallCheckpoints/`.
    - The card test fakes the provider context.
    - The provider test mocks `recallApi` and `closeRequestedEventManager`, and drives syncs through
      `defaultGlobalSyncEventManager`.
    - `useSpaceAfterBlock.test.ts` uses a real Lexical editor.
- **Layout and scrolling:** jsdom has no layout, so check these in `npm run tauri dev`.
