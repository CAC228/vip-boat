-- Старые сборки продолжают читать и записывать те же таблицы.
CREATE TABLE IF NOT EXISTS vip_boat_upload_guards (key text PRIMARY KEY);

CREATE OR REPLACE VIEW vip_boat_lead_search AS
SELECT key, payload, revision, COALESCE(payload->>'status', 'new') AS status,
       lower(concat_ws(' ', payload->>'name', payload->>'contact', key) COLLATE "und-x-icu") AS search
FROM vip_boat_records WHERE key >= 'leads/' AND key < 'leads0';

CREATE OR REPLACE VIEW vip_boat_media_sources AS
SELECT key, payload::text AS content FROM vip_boat_records
WHERE key LIKE 'catalog-%' OR key LIKE 'settings/%' OR key LIKE 'vessels/%'
   OR key LIKE 'sailing/%' OR key LIKE 'partners/%' OR key = 'media';

-- Один экземпляр файла в библиотеке. Сохранённые в карточках адреса не меняются.
CREATE OR REPLACE VIEW vip_boat_media_library AS
SELECT url, name, type, bytes, created_at,
       lower(name COLLATE "und-x-icu") AS search_name,
       lower(search_text COLLATE "und-x-icu") AS search_text
FROM (
  SELECT payload->>'url' AS url, payload->>'name' AS name, payload->>'type' AS type,
         (payload->>'bytes')::integer AS bytes, payload->>'createdAt' AS created_at,
         payload->>'name' AS search_text
  FROM vip_boat_records r WHERE key >= 'assets/' AND key < 'assets0'
    AND NOT EXISTS (SELECT FROM vip_boat_catalog_media c
                    WHERE c.hashes && ARRAY[substring(r.key FROM 8 FOR 64), substring(r.key FROM 8 FOR 24)])
  UNION ALL
  SELECT url, name, type, bytes, NULL, name || ' ' || titles FROM vip_boat_catalog_media
) AS files;
