# Reviews and due dates in the Anki sync

- **One decision per card.** `card_decision::decide` works out, for each pair, the reviews each side lacks,
  whether Anki answers Amber's newest one, and whose due date wins. Both `preview` (through `count_reviews`)
  and `prepare_reviews` call it, so the preview counts exactly what the sync does.
- **One timeline per card.** `card_timeline::CardTimeline` lists every review, due move and reset from both
  apps (Anki's log entries sorted by kind, Amber's from its logs, `due_moved_at` and `reset_at`). `decide`
  reads a `Verdict` from it, in this order: a reset in Anki, a reset in Amber, a due move, else the reviews
  decide. Due moves are read two ways: when both apps hold the card by the day, by which app's day changed
  since the last sync (`schedule_to_take`); otherwise by which app moved it last (`moved_last`, in
  `moved_without_a_due_day`). Add a new rule as a question to the timeline, not by re-deriving times from the
  raw logs.
- **Merging reviews.** Logs merge by the second (`reviews.rs`). A pulled review's id is a UUIDv5 of its card
  and second (`pulled_review_id`), so two devices pulling the same Anki review make one row in cloud sync.
  Anki's revlog keeps deleted cards' reviews, so `insert_reviews` moves a clashing id to a free millisecond of
  the same second.
- **Rescheduling.** A card that got reviews is rescheduled by replaying its whole history with ts-fsrs on the
  frontend (`REPLAY_CARD_REVIEWS_EVENT` over the request bridge), under its profile's FSRS version (`createScheduler`). The side that reviewed last decides the due
  date, unless a due date moved by hand since the last sync is newer than every review
  (`moved_after_every_review`): that move wins, while the replay still sets the memory state. Amber's move
  time is `card_reviews.due_moved_at` (a trigger, skipped by cloud sync's applies), Anki's its newest manual
  or rescheduled revlog entry. A card's first sync has no baseline, so any move after every review counts,
  such as a due date set in Anki before the import. Logged reviews don't add to Anki's `reps`/`lapses`, so a
  card that got them but keeps Anki's schedule takes Amber's counts (`counts_in_anki`).
- **Learning steps from Amber.** AnkiConnect can't set learning steps, so a card Amber reviewed last and left
  (re)learning is answered in Anki with Amber's rating (`answer_cards`, `answerCards`) rather than logged
  (`answers_in_anki`), and starts Anki's own steps. A card Anki has graduated is only answered Again;
  suspended or buried cards never are.
    - Amber's Again on a card Anki still holds as new or learning (its earlier reviews reached Anki only as
      logs) first makes it a review due today (`setDueDate "0!"`, `CardDecision::lapse_in_anki`), so Anki
      relearns it with a lapse rather than restarting the new-card steps.
    - Anki logs the answer at the sync's time, so `anki_answered_reviews` maps it to Amber's second
      (`match_answered_reviews`, before every merge). That table is cloud-synced, keyed by Anki's review id as
      text, as AnkiWeb gives every device's Anki the answer.
    - A card Anki refuses to answer is logged and gets Amber's schedule instead; one that isn't answered comes
      due today in Anki as a review.
- **Due dates moved without a review.** Each pair stores both apps' due day at the last sync (`amber_due`,
  `anki_due`); the side that moved it wins (`schedules.rs`), and the preview and summary count these moves
  (`due_dates_to_anki`/`due_dates_to_amber`). Anki's due date is never taken when it falls before the card's
  last review (`AnkiNextReview::apply_to`).
- **Writing Anki's schedule.** Use `setDueDate`, as AnkiConnect refuses direct `due`/`queue` writes.
  `setDueDate` can't set a past day, so a card overdue in Amber is due today in Anki, and the two count as
  agreeing (`schedule_to_take`). It also puts a suspended card back in the review queue, so
  `schedule_in_anki` suspends those again.
- **Anki's days.** AnkiConnect doesn't report Anki's today, so `anki_today` finds it with a binary search over
  `prop:due`. The rollover hour is assumed to be 4am.
- **Due from midnight.** A card due a day or more ahead is due from local midnight of its day, in both
  ts-fsrs's output and the backend, so it keeps its date in Anki (`schedules.rs`). A review card FSRS-7
  schedules under a day ahead is saved with `scheduled_days` 0, so `amber_due_day` goes by state, not days,
  for review cards, taking that time's Anki day (`anki_due_date`), which `anki_schedule` sends to Anki too; a
  day-scheduled card keeps its local date. Amber's `set_due` snaps both to the start of the picked day.
- **(Re)learning cards** have no due day to store, so when either app holds a card by the minute, the sync
  compares Anki's days instead (`anki_due_date`: a due time before 4am counts as the day before). A due date
  moved by hand that is the newest thing either app did to the card wins (`moved_without_a_due_day`), as
  Amber's `set_due` keeps `scheduled_days` at 0 and Anki's "Set due date" turns a learning card into a review.
- **Scheduled only in Amber.** A card Anki holds as new though Amber scheduled it, with nothing in Anki's log
  after Amber's last review, takes Amber's schedule (`scheduled_only_in_amber`): its reviews reached Anki but
  the due date didn't, or was undone there (Anki's undo reverts `setDueDate`, not `insertReviews`).
- **Resets in Anki.** "Forget" logs a manual entry with no interval (`is_reset`; a set due date logs a day or
  more). When the reset is later than anything Amber did to the card and Anki has only reviewed it since (or
  still holds it as new), Amber resets the card too (`reset_in_amber`, counted as a due date to Amber).
  Reviews either side lacks still travel as logs, and only Anki's reviews since the reset are replayed, from a
  new card. A card Amber holds as new is reset too when its newest event is a due move; applying that clears
  `due_moved_at` (`clear_due_moved`), so the reset is taken once.
- **Resets in Amber.** A reset writes `card_reviews.reset_at` itself (`mark_reset`), not through a trigger, so
  cloud sync's applies keep its device's time and the sync's own resets don't set it. When it's later than
  every entry in Anki's log and Anki still schedules the card, Anki forgets it (`forgetCards`,
  `amber_reset_last`, counted as a due date to Anki) and a suspended one is suspended again. Anki's reviews
  from before the reset are only logged; a due date Amber moved after the reset follows the forget.
- **New cards.** Neither app has a due day to store for one Amber holds as new, so `moved_without_a_due_day`
  compares Anki's days: the newest move wins, as long as nothing came after it. Amber keeps the card new and
  only moves its due date, while Anki's `setDueDate` makes it a review card, so `AnkiSchedule::values` is None
  for it.
