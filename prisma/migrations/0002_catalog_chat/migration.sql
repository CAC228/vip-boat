-- Часть объектов уже есть у установок с импортами 2–6.
CREATE TABLE IF NOT EXISTS vip_boat_catalog_media (
  url text PRIMARY KEY, name text NOT NULL, type text NOT NULL, bytes integer NOT NULL,
  hashes text[] NOT NULL, titles text NOT NULL
);
CREATE INDEX IF NOT EXISTS vip_boat_catalog_media_hashes ON vip_boat_catalog_media USING gin(hashes);
CREATE TABLE IF NOT EXISTS vip_boat_chats (
  id uuid PRIMARY KEY, visitor_hash text UNIQUE NOT NULL, source text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('ai','manager')), draft jsonb, due bigint NOT NULL DEFAULT 0,
  updated bigint NOT NULL, revision integer NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS vip_boat_chat_updated ON vip_boat_chats (updated DESC, id);
CREATE INDEX IF NOT EXISTS vip_boat_chat_draft_due ON vip_boat_chats (due) WHERE draft IS NOT NULL;
CREATE TABLE IF NOT EXISTS vip_boat_chat_messages (
  chat uuid NOT NULL REFERENCES vip_boat_chats(id) ON DELETE CASCADE,
  id uuid NOT NULL, sequence integer GENERATED ALWAYS AS IDENTITY, at bigint NOT NULL,
  role text NOT NULL CHECK (role IN ('visitor','manager','ai')), body text NOT NULL, PRIMARY KEY (chat,id)
);
CREATE INDEX IF NOT EXISTS vip_boat_chat_message_sequence ON vip_boat_chat_messages (chat, sequence DESC);
ALTER TABLE vip_boat_chats ADD COLUMN IF NOT EXISTS last_visitor_page text;
CREATE OR REPLACE FUNCTION vip_boat_notify_chat() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    PERFORM pg_notify('vip_boat_chat_changes',
      json_build_object('schema',TG_TABLE_SCHEMA,'id',NEW.id,'visitor',NEW.visitor_hash)::text);
    RETURN NEW;
  END;
$$;
CREATE OR REPLACE TRIGGER vip_boat_chat_changed AFTER INSERT OR UPDATE OF revision ON vip_boat_chats
  FOR EACH ROW EXECUTE FUNCTION vip_boat_notify_chat();
