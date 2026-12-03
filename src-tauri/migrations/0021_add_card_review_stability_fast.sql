-- FSRS-7's fast memory trace, beside `stability` (its slow one). 0 means not set yet: the scheduler then
-- starts it at `stability`, which also covers rows synced from a device that predates this column.
ALTER TABLE card_reviews ADD COLUMN stability_fast REAL NOT NULL DEFAULT 0;
