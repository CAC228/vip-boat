DROP TRIGGER IF EXISTS vip_boat_chat_changed ON vip_boat_chats;
DROP FUNCTION IF EXISTS vip_boat_notify_chat();

DROP VIEW IF EXISTS vip_boat_media_library;
CREATE VIEW vip_boat_media_library AS
SELECT payload->>'url' AS url, payload->>'name' AS name, payload->>'type' AS type,
       (payload->>'bytes')::integer AS bytes, payload->>'createdAt' AS created_at,
       lower(payload->>'name' COLLATE "und-x-icu") AS search_name,
       lower(payload->>'name' COLLATE "und-x-icu") AS search_text
FROM vip_boat_records WHERE key >= 'assets/' AND key < 'assets0';

DROP TABLE IF EXISTS vip_boat_catalog_media;
DROP TABLE IF EXISTS vip_boat_migrations;
DELETE FROM vip_boat_records WHERE key = 'index/catalog-media';
