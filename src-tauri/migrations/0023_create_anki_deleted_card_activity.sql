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

-- The pictures sent with a chat message.
CREATE TABLE ai_message_pictures(
    id                          TEXT        NOT NULL        PRIMARY KEY,
    ai_message_id               TEXT        NOT NULL,
    asset_id                    TEXT        NOT NULL,
    position                    INTEGER     NOT NULL,
    FOREIGN KEY (ai_message_id) REFERENCES ai_messages(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX ai_message_pictures_ai_message_id_index ON ai_message_pictures(ai_message_id);

-- A picture is a reference like any element's, so asset GC keeps it while its message exists.
CREATE TRIGGER ai_message_pictures_add_element_asset_after_insert
    AFTER INSERT ON ai_message_pictures
BEGIN
    INSERT OR IGNORE INTO element_assets(element_id, part, asset_id)
    VALUES (NEW.id, 0, NEW.asset_id);
END;

CREATE TRIGGER ai_message_pictures_clear_element_assets_after_delete
    AFTER DELETE ON ai_message_pictures
BEGIN
    DELETE FROM element_assets WHERE element_id = OLD.id;
END;
