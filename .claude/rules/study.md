---
paths:
    - "src-tauri/src/study/**"
    - "src-tauri/src/infrastructure/repositories/sqlite/*{study,review,due,meta}*"
    - "src/features/Study/**"
    - "src/stores/study/**"
    - "src/api/study/**"
---

# Studying and scheduling

## FSRS profiles

- A profile schedules with FSRS-6 or FSRS-7, told by its weight count (`fsrsVersionOf`: 21 or 34), not a stored field.
- Cards keep FSRS-7's fast trace in `card_reviews.stability_fast`, equal to `stability` under FSRS-6 and started at it while 0 (unset). ts-fsrs's fractional FSRS-7 `scheduledDays` are floored before saving.
- **A memory state from other weights means something else**, above all from another version's. So new weights, or a change of which profile cards use (assigning, a new default, deleting), rebuild the affected cards' states from their logs since their last reset (`CardMemoryStateService`: `card_weights` before, `rebuild_changed` after), keeping their due dates, as Anki does.
- Only cards whose state moved are written, as each write bumps `meta.modified_at` and syncs the row. An assignment looks only at the cards under the assigned elements (`CardScope::Under`).
- A rebuild emits `CARD_MEMORY_STATES_CHANGED_EVENT`, which reloads the card being graded. The post-sync default repair doesn't rebuild, as devices' defaults conflict too rarely.

## Reading intervals

- **Lateness counts by priority:** a late asset or extract's next interval is `(interval + days late × priority percentile) × multiplier`, so an overload thins out the least important reading while the top keeps its pace, even after a holiday. FSRS counts a card's lateness itself.
- **Read early**, as when studying ahead, it grows only from the days since the last read, and never shrinks, or studying ahead often would stretch intervals too fast. Counted from the last read rather than the due date, which may have been moved, and in whole days, as a 1.2-day interval is due after 1.
- **No more days count than have passed since the last read**, as a due date moved earlier makes an element late before its interval is over.
- Reactivating a suspended element or restoring one from the trash makes it due today if overdue, as the time away isn't lateness.
- **Due from the start of its day**, by calendar days (`due_in_days`): a 1.44-day interval is due tomorrow from midnight, as cards are, not halfway through the day.
- An element's first pass has no interval to extend, so it takes the profile's initial one however late it is.

## The due queue (backend)

- **Its order is stateless** (`order_by_priority_with_fuzz`): each element's rank among every live element's priority, nudged by a seed fixed per element and day, so reviews never reorder the rest and every device agrees. Today's deferrals (the Later button, `learning_asset_skips`, synced) go last.
- **Learning assets and extracts can be spread among the cards** (`spread_reading`, one after every `cards_per_reading`, a synced setting, off by default), each kind in its own order and each day ahead on its own. It counts from the cards reviewed today since the last reading, or a queue loaded again would put reading off each time, and runs after burying and the cap, whose dropped cards don't count.
- `get_due_elements` returns names from the same query; don't look elements up one by one. Due queries scan `meta` in table order (`NOT INDEXED`), as the priority index reads live rows at random, and new cards' profiles resolve once per parent.
- **Studying ahead** (`days_ahead`) is chosen in the session settings for one session, the running one or the next, kept over a restart on this device (`daysAheadStorage`), and cleared as it ends, as pulling days forward every day teaches little. It adds what's due up to a number of days on: day by day, by priority within each, without new cards or what was studied today.
- An element studied ahead carries its due date (`ahead_of`): the session drops it only once that date changes, and mid-session additions are never ahead, or one moved out would come straight back, and go before what is, even when the next due one was deferred behind it.
- **New-card cap:** `new_cards_per_day` per effective profile, less those first reviewed today, which come from the synced logs, so devices share one allowance. A new card without a known profile counts against the default's.
- **Burying:** `bury_new_siblings`/`bury_review_siblings` drop cards whose sibling (`sibling_group`: same image occlusion, else same parent extract) was reviewed today or is kept ahead in the queue. A card reviewed today itself is never buried.
- Burying and the cap run in one walk (`keep_daily_cards`), so buried cards free the cap's slots, and a card the cap drops buries nothing.
- A profile change that moves these allowances emits `ELEMENT_DUE_CHANGED_EVENT`, so a running session takes in newly allowed cards. A lower limit never drops cards it already holds.
- **Leeches:** at `leech_threshold` lapses, and every half of it after, a card is tagged `leech` and optionally suspended, and `CARD_LEECHED_EVENT` offers an AI rewrite (not for image occlusions).

## The queue (frontend)

`study.queue` can hold every due element, so its reducers work on `plainQueue(state)` and assign a new array: array methods on an Immer draft proxy each item, which costs seconds on a long queue. `StudyQueueList` is virtualized (see `.claude/rules/element-tree.md`); titles are cut to one line, but rows are still measured, as font sizes vary.

## The session

- It ends only when its queue runs out or the user ends it (`enter-edit-mode`).
- **Its settings can change while it runs** (`changeSessionSettingsAction`): what's left of the queue is replaced by what now matches, after the element under review, which keeps its answer and clock, or is moved off when it no longer matches. Cards that come back this session (`requeued`) stay too, even outside the new scope, or a failed card would lose its repeat.
- **Only the queue's own navigations choose the element under review**: start, advance, Return and study queue clicks pass `REVIEW_NAVIGATION_STATE`, which back and forward ignore. Any other page, even a queued element's, marks the user away (keyed on the route, as `elements.currentElement` outlives its page), and the bar offers Return, or Review on a queued element.
- Read the element under review through `selectStudySessionElement`, which is `null` outside a session, while away, or until it has loaded. The study queue highlights that element, not the open page.
- **Any open of the asset under review picks it up where it was left** (`useReviewResume`, `study.resume`): the same scroll position rather than the read point, which is left for the next session, and a manual set still holds off scroll tracking. Any other element opens afresh.
- The clock keeps running while away, as a detour is part of the review. Switching elements banks the time (`timeSpent`), so a review logs every visit.
- A queued element rescheduled while visiting it leaves the queue (`applyScheduleChangeAction`).
