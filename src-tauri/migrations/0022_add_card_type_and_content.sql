-- How a card is shown and edited, and what it holds: a JSON object of its type's fields (`CardContent`), each
-- a Lexical document. Both NULL on a card still saved as its two sides in `front` and `back`, as before, until
-- `convert_cards_without_content` converts it and empties those.
ALTER TABLE cards ADD COLUMN type TEXT;
ALTER TABLE cards ADD COLUMN content TEXT;

-- The cards still saved as two sides, so finding none to convert needs no scan.
CREATE INDEX cards_without_content_index ON cards(id) WHERE content IS NULL;

DROP TRIGGER cards_refresh_element_assets_after_insert;
CREATE TRIGGER cards_refresh_element_assets_after_insert
    AFTER INSERT ON cards
BEGIN
    INSERT OR IGNORE INTO element_assets(element_id, part, asset_id)
    SELECT NEW.id, 0, substr(j.value, 13)
    FROM (
        SELECT NEW.front AS document
        UNION ALL SELECT NEW.back
        UNION ALL SELECT value FROM json_each(coalesce(NEW.content, '{}')) WHERE type = 'text'
    ) d, json_tree(CASE WHEN d.document LIKE '%amber-asset:%' AND json_valid(d.document) THEN d.document ELSE '{}' END) j
    WHERE j.key = 'src' AND j.type = 'text' AND j.value LIKE 'amber-asset:%';
END;

DROP TRIGGER cards_refresh_element_assets_after_update;
CREATE TRIGGER cards_refresh_element_assets_after_update
    AFTER UPDATE OF front, back, content ON cards
BEGIN
    DELETE FROM element_assets WHERE element_id = OLD.id;
    INSERT OR IGNORE INTO element_assets(element_id, part, asset_id)
    SELECT NEW.id, 0, substr(j.value, 13)
    FROM (
        SELECT NEW.front AS document
        UNION ALL SELECT NEW.back
        UNION ALL SELECT value FROM json_each(coalesce(NEW.content, '{}')) WHERE type = 'text'
    ) d, json_tree(CASE WHEN d.document LIKE '%amber-asset:%' AND json_valid(d.document) THEN d.document ELSE '{}' END) j
    WHERE j.key = 'src' AND j.type = 'text' AND j.value LIKE 'amber-asset:%';
END;

-- Not while a cloud sync applies remote rows, which bring the time of the edit on their own device.
DROP TRIGGER cards_update_content_modified_at_after_update;
CREATE TRIGGER cards_update_content_modified_at_after_update
    AFTER UPDATE OF front, back, content ON cards
    WHEN NOT EXISTS (SELECT 1 FROM sync_applying)
        AND (NEW.front IS NOT OLD.front OR NEW.back IS NOT OLD.back OR NEW.content IS NOT OLD.content)
BEGIN
    UPDATE cards
    SET content_modified_at = datetime('now')
    WHERE id = NEW.id;
END;
