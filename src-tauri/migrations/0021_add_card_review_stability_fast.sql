-- FSRS-7's fast memory trace, beside `stability` (its slow one). 0 means not set yet: the scheduler then
-- starts it at `stability`, which also covers rows synced from a device that predates this column.
ALTER TABLE card_reviews ADD COLUMN stability_fast REAL NOT NULL DEFAULT 0;

-- Recall checkpoints: after each section of a learning asset, the reader writes down what they remember.
-- The defaults mirror the DEFAULT_RECALL_ constants in study_profile.rs.
ALTER TABLE study_profiles ADD COLUMN recall_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE study_profiles ADD COLUMN recall_heading_level INTEGER NOT NULL DEFAULT 2;
ALTER TABLE study_profiles ADD COLUMN recall_min_words INTEGER NOT NULL DEFAULT 400;

-- Extracts' incremental-reading settings, split from learning assets'; each profile keeps what it had.
-- Every device copies the same synced values, so the copy isn't staged.
ALTER TABLE study_profiles ADD COLUMN extract_initial_interval_multiplier REAL NOT NULL DEFAULT 1.2;
ALTER TABLE study_profiles ADD COLUMN extract_initial_interval_days REAL NOT NULL DEFAULT 1.0;
ALTER TABLE study_profiles ADD COLUMN extract_min_interval_days REAL NOT NULL DEFAULT 1.0;
INSERT INTO sync_applying (x) VALUES (1);
UPDATE study_profiles SET
    extract_initial_interval_multiplier = initial_interval_multiplier,
    extract_initial_interval_days = initial_interval_days,
    extract_min_interval_days = min_interval_days;
DELETE FROM sync_applying;

DROP TRIGGER study_profiles_update_modified_at_after_update;

CREATE TRIGGER study_profiles_update_modified_at_after_update
    AFTER UPDATE OF name, is_default, desired_retention, fsrs_params, learning_steps, relearning_steps, maximum_interval_days, new_cards_per_day, leech_threshold, leech_action, card_initial_interval_days, bury_new_siblings, bury_review_siblings, initial_interval_multiplier, initial_interval_days, min_interval_days, extract_initial_interval_multiplier, extract_initial_interval_days, extract_min_interval_days, priority_inheritance_placement, priority_inheritance_percentile, priority_inheritance_ceiling_percentile, recall_enabled, recall_heading_level, recall_min_words ON study_profiles
    WHEN NOT EXISTS (SELECT 1 FROM sync_applying)
BEGIN
    UPDATE study_profiles
    SET modified_at = datetime('now')
    WHERE id = NEW.id;
END;

-- One row per section the reader recalled, skipped or removed. A section is keyed by the text it starts
-- with (section_key.rs), so edits elsewhere don't move it.
CREATE TABLE recall_checkpoints(
    learning_asset_id   TEXT        NOT NULL        REFERENCES learning_assets (id) ON DELETE CASCADE,
    section_key         TEXT        NOT NULL,
    status              TEXT        NOT NULL        CHECK (status IN ('shown', 'skipped', 'removed')),
    PRIMARY KEY (learning_asset_id, section_key)
);

-- The reader's tries at a checkpoint, numbered from 0, with the AI's `RecallFeedback` JSON; tied only
-- to the asset, not the checkpoint row, as sync's foreign keys are single-column.
CREATE TABLE recall_attempts(
    learning_asset_id   TEXT        NOT NULL        REFERENCES learning_assets (id) ON DELETE CASCADE,
    section_key         TEXT        NOT NULL,
    number              INTEGER     NOT NULL,
    text                TEXT        NOT NULL,
    finished            INTEGER     NOT NULL,
    feedback            TEXT,
    PRIMARY KEY (learning_asset_id, section_key, number)
);

-- Where each section of a learning asset starts, placed the first time it's shown and kept so they don't
-- move as the text around them is edited; a section ends where the next one starts.
CREATE TABLE recall_sections(
    learning_asset_id   TEXT        NOT NULL        REFERENCES learning_assets (id) ON DELETE CASCADE,
    section_key         TEXT        NOT NULL,
    seq                 INTEGER     NOT NULL,
    block               INTEGER     NOT NULL,
    heading             TEXT        NOT NULL,
    PRIMARY KEY (learning_asset_id, section_key)
);

-- The profile's recall settings a learning asset's sections were placed with: other settings place them again.
CREATE TABLE recall_section_settings(
    learning_asset_id   TEXT        PRIMARY KEY     NOT NULL        REFERENCES learning_assets (id) ON DELETE CASCADE,
    heading_level       INTEGER     NOT NULL,
    min_words           INTEGER     NOT NULL
);

-- Splits edited (here or by sync) since their sections were placed, so only they are parsed again; not
-- synced. `edits` keeps one edited while its sections were worked out listed.
CREATE TABLE recall_stale_splits(
    learning_asset_id   TEXT        NOT NULL        REFERENCES learning_assets (id) ON DELETE CASCADE,
    seq                 INTEGER     NOT NULL,
    edits               INTEGER     NOT NULL        DEFAULT 1,
    PRIMARY KEY (learning_asset_id, seq)
);

-- Splits are inserted with their asset, before it's placed, unless they arrive by sync after its sections.
CREATE TRIGGER learning_asset_splits_mark_recall_stale_after_insert
    AFTER INSERT ON learning_asset_splits
    WHEN EXISTS (SELECT 1 FROM recall_section_settings WHERE learning_asset_id = NEW.learning_asset_id)
BEGIN
    INSERT INTO recall_stale_splits (learning_asset_id, seq) VALUES (NEW.learning_asset_id, NEW.seq)
    ON CONFLICT (learning_asset_id, seq) DO UPDATE SET edits = edits + 1;
END;

-- Also before the asset is placed, as an edit may land while its first placement is being worked out.
CREATE TRIGGER learning_asset_splits_mark_recall_stale_after_update
    AFTER UPDATE OF content ON learning_asset_splits
    WHEN NEW.content IS NOT OLD.content
BEGIN
    INSERT INTO recall_stale_splits (learning_asset_id, seq) VALUES (NEW.learning_asset_id, NEW.seq)
    ON CONFLICT (learning_asset_id, seq) DO UPDATE SET edits = edits + 1;
END;

-- 0015 filled `block_count` in only for the splits already here, so a split pulled since from a cell pushed
-- before it kept the default 0. Each device recomputes its own, so this isn't staged for sync.
INSERT INTO sync_applying (x) VALUES (1);
UPDATE learning_asset_splits
SET block_count = CASE WHEN json_valid(content) THEN COALESCE(json_array_length(content, '$.root.children'), 0) ELSE 0 END
WHERE block_count IS NOT CASE WHEN json_valid(content) THEN COALESCE(json_array_length(content, '$.root.children'), 0) ELSE 0 END;
DELETE FROM sync_applying;
