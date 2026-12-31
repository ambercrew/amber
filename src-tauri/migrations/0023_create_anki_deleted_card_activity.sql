-- The reviews of cards deleted in Anki that Amber never held, as a total per local day: Anki's log keeps them,
-- often in the hundreds of thousands, and only the statistics need them.
CREATE TABLE anki_deleted_card_activity(
    -- The id of the oldest review in the collection's log, which tells collections apart whatever their profile
    -- is called on each computer.
    first_review_id TEXT        NOT NULL,
    date            TEXT        NOT NULL,
    reviews         INTEGER     NOT NULL,
    duration_ms     INTEGER     NOT NULL,
    PRIMARY KEY (first_review_id, date)
);
