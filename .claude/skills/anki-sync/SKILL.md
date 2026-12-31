---
name: anki-sync
description: >
    How Amber's two-way sync with Anki desktop works and how to change it. Use when touching
    `src-tauri/src/anki_sync/`, AnkiConnect calls, the sync's preview or summary, how cards, edits, reviews, due dates,
    decks or deletions travel between Amber and Anki, or the frontend's `features/AnkiSync`, `stores/ankiSync`,
    `api/ankiSync` or the Settings `AnkiTab`. Not for cloud sync between Amber devices (`sync/`).
---

# Anki sync

Amber talks to a running Anki desktop over **AnkiConnect** (localhost HTTP). One service, `DefaultAnkiSyncService`, runs everything, each phase in its own file, and its `sync()` reads top to bottom in write order.

**What breaks most easily:**

- **Writes to Anki can't be undone.** Make them after the Amber writes they depend on are committed, and only on proof (a missing card isn't a deleted one).
- **`preview()` must count exactly what `sync()` does**, so share the rule instead of writing it twice.
- **Whatever must agree across devices is deterministic or cloud-synced**, as each device keeps its own sync records.
- **Never convert Anki's HTML back to find out whether a card changed**: that round trip isn't exact (tables, links), so it would replace the card.
- **Commit between phases** (`self.commit()`), as a reading transaction goes stale over slow Anki and frontend calls, and call `check_cancelled()` between long steps.
- **Add a new AnkiConnect action to `REQUIRED_ACTIONS`.** `active_profile` checks for all of them first, so an older add-on is refused (`AnkiConnectError::Outdated`) rather than failing halfway.

## Order of a sync

1. **Preview.** The frontend always opens `AnkiSyncReviewModal` first, at once with a loader. `plan()` reads both sides and changes nothing.
2. **Deletions.** Trash the cards deleted in Anki, then remove the notes deleted in Amber.
3. **New cards from Anki.** The chosen decks are exported as `.apkg` and run through the importer, early enough that their reviews come over in the same sync. They're due from today (`NewCardDue::On`), as Anki shows a new card right away.
4. **Anki's edits**, before the export, which would otherwise overwrite them.
5. **Amber's changed notes**, as one `.apkg` through Anki's own importer.
6. **Reviews and due dates**, both ways.
7. The pairs (`anki_paired_cards`) and the last-synced time are saved.
8. **Deleted cards' reviews**, last, as only the statistics need them and reading Anki's whole log takes seconds (8 s for 160,000 reviews). They aren't in the preview.

## Notes and edits

- **Identity.** Amber's notes use the `Amber Basic` / `Amber Image Occlusion` notetypes; a basic note's guid is the card's hyphenated id. Cards imported from Anki keep a link (`AnkiCardLinkRepository`) to their original card and are paired with it, never exported. A sync sets the link's cloud-synced `synced` column, which the card view's "edit in Anki" warning reads on every device, as `anki_paired_cards` stays on the syncing one. A card only imported from a file shows no warning.
- **Change detection.** `fingerprint()` hashes the fields (as Lexical JSON, before rendering), tags and card ords; the deck is compared separately. An unchanged note is never rendered or sent. When the rendered output changes, bump `EXPORT_VERSION`: notes are then resent without counting as edits.
- **Amber's cards: the later edit wins.** Anki keeps the `mod` an import gives a note, so a later `mod` means an edit in Anki. `takes_anki_edit` takes it unless `cards.content_modified_at` (set by a trigger that skips cloud sync's applies) is later. A taken edit goes through `convert_math` first, as an import does, so MathJax comes back as equations.
    - An edit that leaves the card as it was (a tag added in Anki, say) is found by rendering the card and comparing it with Anki's sides (`edits_to_sides`). It isn't sent back, and its record takes the edit's time (`seen_edits`), so the next sync doesn't take it again.
- **A card reaches Anki as a question and an answer** (`CardContent::sides`), whatever its type. Back from Anki, an edited cloze is read with `from_edited_sides`, whose back is the answer; one whose placeholder was deleted becomes a basic card. An imported card is read with `from_sides`, which keeps what its back says beyond the answer as the extra.
- **Amber's occlusions: Amber only.** Amber draws them, so one Anki edited since it was last sent is sent again, dated after Anki's edit so its importer takes it, and counted as an edit sent to Anki.
- **Imported cards: Anki only.** Amber never writes their notes. One whose fields changed since the last sync is rendered again from an exported package, as the importer would.
    - `anki_imported_notes` keeps each note's `fields_hash`, so a tag or deck change in Anki isn't an edit. Only a note without a hash falls back to its `mod`.
    - The hash decides, not `mod`, as an edit made on another device before the last sync can reach this Anki after it. So the `edited:` search reaches `LATE_EDIT_DAYS` further back than the last sync, plus a day as Anki counts its days from the end of today (`edited_days`).
- **Imported occlusions: masks only, Anki's own notetype only.** Changed masks are applied through `ImageOcclusionService::update`, which keeps unchanged masks' cards, creates cards for new ones and trashes removed ones; new cards are then linked by target key. They're kept out of the plan's new cards, so a mask added in Anki isn't offered as an import. An image replaced in Anki isn't taken, and the add-on's occlusions (a note per mask) aren't refreshed.
- **Decks.** The importer records each folder's full deck name (`folders.anki_deck`, e.g. `Spanish::Verbs`). A card goes to its nearest such folder's deck, wherever that folder sits in Amber, with folders made in Amber below it as subdecks; anything above it stays out of Anki. Moving or renaming an imported folder in Amber changes nothing in Anki. A tree made in Amber goes under an `Amber` deck. The export and the import share this rule in `deck_path`.

## Reviews and due dates

Read [references/reviews-and-due-dates.md](references/reviews-and-due-dates.md) before changing how reviews, due dates, learning steps, resets or new cards travel. In short: `card_decision::decide` makes one decision per card, used by the preview and the sync alike, from one `CardTimeline` of everything both apps did to it. The side that reviewed last sets the due date, unless a due date moved by hand is newer. Add a rule as a question to the timeline, not by working times out again from the raw logs.

## Reviews of cards deleted in Anki

- Anki's log keeps a deleted card's reviews, but `getReviewsOfCards` leaves them out. So `save_deleted_card_activity` reads the whole log through the add-on's newer JSON-RPC API (`reviews.list`), and keeps the reviews whose card is gone and whose second no Amber log has, as Amber keeps its own deleted cards' logs.
- They're stored as a total per day (`anki_deleted_card_activity`, cloud-synced), not as logs, which would take ~370 bytes each. `get_daily_activity` adds them in.
- They're kept by the id of the oldest review in the log, not by profile: profiles are named per computer, and "User 1" is everyone's default. When a log gets older reviews, what was saved under its former oldest one is removed.
- Each sync works the totals out again and replaces them, as a card restored in Anki takes its reviews back.
- A failure or a cancel here is only logged, as everything else is already synced.
- An add-on without that API (`Outdated` from `request`) skips this step rather than failing the sync, so `reviews.list` isn't in `REQUIRED_ACTIONS`.

## Deletions and transport

- **Deletions need proof.** Only a tombstone on a card that's gone proves Amber deleted it; a card that came back keeps its old tombstone. Trashing alone changes nothing in Anki; deleting from the trash deletes the note (or suspends the card while its note has others). A card deleted in Anki moves to Amber's trash. Cards in filtered decks wait until they're back.
- **Progress** goes through `SyncFrontend`, not the `EventManager`, which only flushes on commit.
- **Packages travel through Anki's media folder** (`transfer.rs`), never a temp path, as either app may be sandboxed (Amber ships as a Flatpak, Snap and MSIX).
    - When Anki confirms it sees Amber's file, Amber writes and reads there directly. Otherwise it sends packages as base64, split under `SENT_PACKAGE_BYTES` as AnkiConnect refuses requests over 16 MiB.
    - Every package is removed afterwards, even on failure; Anki trashes any Amber couldn't delete, as one left behind would sync to AnkiWeb.

## Learning cards AnkiConnect can't read

AnkiConnect turns a learning card's due time into a date wherever it gives the whole card (`getDecks`, `getReviewsOfCards`, `suspend`), which fails on Windows with `[Errno 22] Invalid argument` for the negative times cards have in a filtered deck. One such card fails the whole request, so:

- Decks come from `cardsInfo` with only the fields needed, never from `getDecks`.
- `review_inputs` leaves these cards out (`has_readable_due`) before asking for reviews, on every system. They stay paired with their due days from the last sync, nothing of theirs is copied until a later sync can read them, and the preview counts them. Never decide such a card without its reviews: Amber would send Anki the ones it already has.

## Several devices

Each device keeps its own records of a profile (sent notes, pairs, last sync, deck choices); only `anki_card_links`, `anki_answered_reviews`, `anki_deleted_card_activity` and `folders.anki_deck` are cloud-synced. So the frontend cloud-syncs before the preview and after the Anki sync (`syncWithOtherDevices`), and another computer sees what this one took from Anki before taking it again. The first joins a cloud sync already running, as it only needs to pull; the second passes `afterRunning`, as a running one may have pushed before the Anki sync's writes. When the account syncs but that first sync couldn't run, the review gets `missedCloudSync` and warns that ticked decks may be imported twice.

## Changing it

- **When behaviour changes, update what the user is told**: `SYNC_RULES` in the Settings `AnkiTab`, the preview and the summary (`ankiSyncSummary.ts`).
- Read `.claude/rules/sync.md` before a schema change, as any migration stops older devices syncing.
- **Tests** run against `FakeAnki`, which answers AnkiConnect actions from memory; add a handler there for a new action. Its `importPackage` applies a package as Anki's importer does (a held note changes only when the package's is newer, cards keep their decks), and `media_access` sets whether Amber sees Anki's media folder. Two-computer tests use `device` and `cloud_sync`. The HTML round trip an edit makes is pinned in `htmlRoundTrip.test.ts`.
