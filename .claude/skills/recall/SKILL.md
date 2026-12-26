---
name: recall
description: >
    How Amber's recall checkpoints work, end to end, and the rules that keep them correct. Use this skill whenever a
    task touches recall in any way, even if nobody says "recall checkpoint". That covers the box after each section
    asking what the reader remembers, where sections start and end and their keys, a study profile's recall settings
    (`recallEnabled`, `recallHeadingLevel`, `recallMinWords`), the `recall_*` tables, AI feedback on a recall and its
    gutter markers, the text blur while writing, and files under `src-tauri/src/recall/`, `src/api/recall/` or
    `LearningAssetView/plugins/recallCheckpoints/`.
---

# Recall checkpoints

After each section of a learning asset's text, a box asks the reader to write down what they remember. Clicking into it blurs the text, so the answer comes from memory. They can then ask the AI for feedback: what they covered, missed or got wrong, each tied to a quote whose link selects it in the text. The AI never suggests cards or a quiz, as making the extract or cloze themselves is part of learning.

The reader can try again (earlier tries stay readable from a picker), skip a checkpoint (it collapses to one line) or remove it (it disappears, with an Undo notification). Recall is on by default and set per study profile (`recallEnabled`, `recallHeadingLevel`, `recallMinWords`).

Load the `learning-asset` skill too when changing the reader side (mounting, `navigate`, the gutter), and `amber-ai` when changing the feedback's prompt, schema or AI call: that part is `ai_integration`'s `RecallCoach`, not in `recall/`.

## Rules that break easily

- **Never change the section key format**, or the meaning of a stored column. Both are synced, and old checkpoints would silently detach.
- **Never let a settings change or an edit move or drop a protected section**: one the reader recalled, skipped or removed (`protected_keys`).
- **Keep the AI call out of any open transaction**: `prepare_feedback` reads inside the scope, and `RecallFeedbackJob::run` calls the model after it's closed.
- **Never trust a feedback point's saved `position`** for anything shown, as blocks move once the text is edited. Find the quote again.
- **Keep what a card needs after remounting in the provider** (the try it shows, a request running), as a card unmounts whenever its split leaves the mount window.
- **Hide anything that reveals the text** (markers, quotes) while `textBlurred`.
- **A new recall table** is named `recall_…`, as `useElementSyncRefresh` skips those for the plugin to reload itself, and keyed by the asset first, as sync's `changedKeys` holds only the first primary key value. Register it in `sync/bootstrap.rs` and add it to the provider's sync reload. Read `.claude/rules/sync.md` before the migration.

## What's stored

| Table                     | Holds                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| `recall_sections`         | where each section starts (`seq`, block, heading) under its `section_key`; it ends where the next starts |
| `recall_section_settings` | the profile settings the asset's sections were placed with                                               |
| `recall_checkpoints`      | a section's `status`: shown, skipped or removed                                                          |
| `recall_attempts`         | each try's text, `finished` and feedback (JSON), numbered from 0                                         |
| `recall_stale_splits`     | splits edited since, with an `edits` count, filled by triggers on `learning_asset_splits`                |

The first four are synced, a whole row at a time; `recall_stale_splits` is each device's own. Sections are stored, not worked out on every look, so every device shows the same checkpoints and opening an asset stays fast. Attempts reference only the asset, since sync's foreign keys are single-column, and attempts synced before their checkpoint's row count as shown.

## Placing sections

**On the first look, and after the profile's settings change**, `place` goes over the whole text:

- Sections start at headings at `recallHeadingLevel` or above, or at the highest level the text has when none is that high. The intro before the first heading is a section, and text with no headings is one, named after its opening words.
- One longer than 2.5 × `recallMinWords` is split at its highest subheadings that divide it, again while still long, or between paragraphs if it has none.
- Short ones join the next until they hold `recallMinWords` words, unless that would pass the ceiling and they hold half of it. A short last one joins the one before.

**After an edit**, only the stale splits are parsed again (`rematch`). Each start moves to a block with its key's text, same-text starts keep their order, and a heading may move to another edited split. One whose text is gone shifts as the start before it did, and is kept only on the same kind of block, so a renamed heading stays a heading start. So edits never regroup sections; one that grew stays one until the settings change.

**The write lock stays short.** `get_recall_sections` answers from a read scope when nothing changed, and otherwise prepares the change there (`prepare_placement`) and saves it in a short write scope (`save_placement`), preparing again if the settings changed or another look saved first. A stale row is cleared only if its `edits` count still matches, as a split edited meanwhile must stay listed.

## Section keys

A section's key (`SectionKey`, branded in TS) is the text it starts with, never a position, plus how many sections before it start with the same text:

- a heading's text, without a leading `#`;
- `#` and a paragraph's first 8 words, so only paragraph keys start with `#`;
- `#start` for the intro.

Editing elsewhere leaves a recall on its section. Renaming the heading, or rewriting the paragraph's opening, starts that section afresh.

## The frontend

`RecallCheckpointsProvider` loads the whole asset's sections and checkpoints, and owns their state, the saving, the feedback requests still running and which try each card shows. The split plugin renders, in each mounted split, a card per section ending there and the split's gutter.

It fetches the sections again when a split was saved (after a pause), when `STUDY_PROFILES_CHANGED_EVENT` fires, and when a sync changed `learning_asset_splits`, `recall_sections`, `recall_section_settings` or `study_profiles`, as the open element's details don't follow a profile edited elsewhere. A settings change shows no sections until the new ones arrive.

**Saving** a checkpoint happens at once, or a pause after typing for drafts, through `callApi`. Only the attempts that aren't the objects last saved are sent (`checkpointChanges`), so a draft writes and syncs one row.

- Saves run in order on one promise chain, so an older state never commits after a newer one.
- Pending drafts flush before a sync, on close and on unmount, and a failed save is retried on the next flush. The pre-sync flush resolves nothing, as `useElementSyncRefresh` takes `true` to mean the asset's own text was saved.
- A sync that changed `recall_checkpoints` or `recall_attempts` reloads them, but a section changed while the load ran, or with a draft not saved yet, keeps its local state.
- A `finished` attempt is read-only, so its feedback always matches it and it can't be fixed after looking.

Read [references/card-and-gutter.md](references/card-and-gutter.md) before changing what the reader sees: the room the card takes in the editor, the text blur, when the card scrolls, how quotes are found and marked in the gutter, and its icons and colors.

## Testing

The service tests cover the race where an edit lands while sections are being worked out; keep that case when changing placement. On the frontend, the card test fakes the provider's context, the provider test mocks `recallApi` and drives syncs through `defaultGlobalSyncEventManager`, and `useSpaceAfterBlock.test.ts` uses a real Lexical editor. jsdom has no layout, so check layout and scrolling in `npm run tauri dev`.
