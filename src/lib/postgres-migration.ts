import type { PoolClient } from "pg";
import { constants } from "node:fs";
import { access, mkdir, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { azimutTour, moscowCruiseMedia } from "../data/showcase.ts";
import catalogLibrary from "../data/catalog-library.json" with { type: "json" };
import galleryRepair from "../data/gallery-repair-v3.json" with { type: "json" };
import { photoKey } from "./media.ts";

type StoredGallery = {
  images?: string[]; interiorImages?: string[];
  photos?: string[]; interiorPhotos?: string[]; replacePhotos?: boolean;
  video?: string;
};

function restorePhotos(slug: string, source: { images: string[]; interiorImages: string[] }, payload: StoredGallery, managed: boolean): StoredGallery {
  if (!managed && !payload.replacePhotos) return {};
  const photoField = managed ? "images" : "photos";
  const interiorField = managed ? "interiorImages" : "interiorPhotos";
  const interior = payload[interiorField] ?? [];
  const current = new Map<string, string>();
  for (const photo of [...(payload[photoField] ?? []), ...interior]) {
    const id = photoKey(photo);
    if (!current.has(id)) current.set(id, photo);
  }
  const old = [slug, slug + "-salon"];
  const originalPair = current.size === 2 && [...current.keys()].every((id, i) => id === old[i]);
  const missing = source.images.filter(photo => !current.has(photoKey(photo)) && !old.includes(photo));
  if (!missing.length) return {};
  // Restore source order for the two-photo cards and retain any custom cover and sequence.
  const photos = originalPair || !current.size
    ? source.images.map(photo => current.get(photoKey(photo)) ?? photo)
    : [...current.values(), ...missing];
  const restoredInterior = source.interiorImages.filter(photo => !current.has(photoKey(photo)) && photos.includes(photo));
  return { [photoField]: photos, [interiorField]: [...interior, ...restoredInterior] };
}

async function restoreVesselMedia(client: PoolClient) {
  for (const [slug, source] of Object.entries(galleryRepair)) {
    const managedKey = "catalog-vessels/" + slug;
    const { rows } = await client.query<{ key: string; payload: StoredGallery }>(
      "SELECT key, payload FROM vip_boat_records WHERE key = ANY($1::text[]) FOR UPDATE",
      [[managedKey, "vessels/" + slug]],
    );
    for (const { key, payload } of rows) {
      const patch = restorePhotos(slug, source, payload, key === managedKey);
      if (slug === "montferrand" && payload.video?.split("?")[0] === "https://vkvideo.ru/video-232653947_456239024") {
        patch.video = "https://storage.yandexcloud.net/vip-boat-images/Катер Монферран vip-boat.mp4";
      }
      if (!Object.keys(patch).length) continue;
      await client.query("UPDATE vip_boat_records SET payload = payload || $2::jsonb, revision = revision + 1 WHERE key = $1", [key, JSON.stringify(patch)]);
    }
  }
  await client.query(`UPDATE vip_boat_records SET payload = payload - 'tourUrl', revision = revision + 1
    WHERE key IN ('vessels/meridian-381','catalog-vessels/meridian-381')
    AND rtrim(btrim(payload->>'tourUrl'), '/') = rtrim($1::text, '/')`, [azimutTour]);
}

async function importLegacy(client: PoolClient, root: string) {
  const insert = (key: string, payload: string, revision: number) => {
    JSON.parse(payload);
    return client.query("INSERT INTO vip_boat_records (key, payload, revision) VALUES ($1, $2::jsonb, $3)", [key, payload, revision]);
  };
  const entries = new Set(await readdir(root));
  if (entries.has("vip-boat.sqlite")) {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(root, "vip-boat.sqlite"), { readOnly: true });
    try {
      db.exec("BEGIN");
      const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
      if (version > 2) throw new Error("Unsupported Vip Boat SQLite version");
      const hasTable = (name: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
      if (hasTable("records")) {
        for (const row of db.prepare("SELECT key,payload,revision FROM records").iterate())
          await insert(String(row.key), String(row.payload), Number(row.revision));
        if (hasTable("deliveries")) {
          for (const row of db.prepare("SELECT lead,channel,state,attempts,due,token FROM deliveries").iterate())
            await client.query("INSERT INTO vip_boat_deliveries (lead,channel,state,attempts,due,token) VALUES ($1,$2,$3,$4,$5,$6)",
              [row.lead, row.channel, row.state, row.attempts, row.due, row.token]);
        }
        return version;
      }
      if (version !== 0) throw new Error("Incomplete Vip Boat SQLite database");
    } finally { db.close(); }
  }
  async function importFile(key: string) {
    await insert(key, (await readFile(join(root, key + ".json"), "utf8")).replace(/^\uFEFF/, ""), 1);
  }
  if (entries.has("media.json")) await importFile("media");
  for (const group of ["vessels", "partners", "sailing", "leads"]) {
    if (!entries.has(group)) continue;
    for (const file of await readdir(join(root, group), { withFileTypes: true }))
      if (file.isFile() && file.name.endsWith(".json")) await importFile(group + "/" + file.name.slice(0, -5));
  }
  return 0;
}

export async function migrate(client: PoolClient, root: string) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  await access(root, constants.R_OK | constants.W_OK | constants.X_OK);
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext(current_database()), hashtext(current_schema() || '/vip-boat'))");
    await client.query("CREATE TABLE IF NOT EXISTS vip_boat_migrations (version integer PRIMARY KEY)");
    const versions = await client.query<{ version: number }>("SELECT version FROM vip_boat_migrations ORDER BY version DESC LIMIT 1");
    const version = versions.rows[0]?.version ?? 0;
    if (version > 6) throw new Error("Unsupported Vip Boat PostgreSQL version");
    if (version === 0) {
      await client.query(`CREATE TABLE vip_boat_records (
        key text COLLATE "C" PRIMARY KEY, payload jsonb NOT NULL, revision integer NOT NULL CHECK (revision > 0)
      );
      CREATE TABLE vip_boat_deliveries (
        lead text NOT NULL, channel text NOT NULL, state text NOT NULL DEFAULT 'pending',
        attempts integer NOT NULL DEFAULT 0, due bigint NOT NULL DEFAULT 0, token text,
        PRIMARY KEY (lead, channel), CHECK (state IN ('pending','sending','sent','failed'))
      );
      CREATE INDEX vip_boat_delivery_due ON vip_boat_deliveries (due, lead, channel) WHERE state IN ('pending','sending')`);
      const previous = await importLegacy(client, root);
      if (previous < 2) {
        await client.query(`UPDATE vip_boat_records SET payload=jsonb_set(payload,'{description}',to_jsonb($1::text)), revision=revision+1
          WHERE key IN ('sailing/pauline','catalog-vessels/pauline') AND payload->>'description'=$2`, [
          "Pauline — парусная яхта Beason 31. Из кокпита открывается вид на залив, а в каюте есть стол и камбуз.",
          "Пример парусной прогулки на Beason 31. В кокпите удобно смотреть на залив, а в каюте есть стол и камбуз.",
        ]);
      }
      await client.query("INSERT INTO vip_boat_migrations (version) VALUES (1)");
    }
    if (version < 2) {
      await client.query(`CREATE TABLE vip_boat_catalog_media (
        url text PRIMARY KEY, name text NOT NULL, type text NOT NULL, bytes integer NOT NULL,
        hashes text[] NOT NULL, titles text NOT NULL);
        CREATE INDEX vip_boat_catalog_media_hashes ON vip_boat_catalog_media USING gin(hashes)`);
      // Fill missing demonstration media once. Subsequent edits and removals belong to the editor.
      await client.query(`WITH updated AS (
        SELECT key, (CASE WHEN payload->>'mediaMode' = 'own' THEN $1::jsonb
                     ELSE $1::jsonb - 'video' END) || payload AS value
        FROM vip_boat_records WHERE key = 'catalog-cruises/sankt-peterburg-moskva')
        UPDATE vip_boat_records r SET payload = updated.value, revision = r.revision + 1
        FROM updated WHERE r.key = updated.key AND r.payload IS DISTINCT FROM updated.value`,
        [JSON.stringify(moscowCruiseMedia)]);
      await client.query("INSERT INTO vip_boat_migrations (version) VALUES (2)");
    }
    if (version < 3) {
      await restoreVesselMedia(client);
      await client.query("INSERT INTO vip_boat_migrations (version) VALUES (3)");
    }
    if (version < 4) {
      await client.query(`CREATE TABLE IF NOT EXISTS vip_boat_chats (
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
      CREATE INDEX IF NOT EXISTS vip_boat_chat_message_sequence ON vip_boat_chat_messages (chat, sequence DESC)`);
      await client.query("INSERT INTO vip_boat_migrations (version) VALUES (4)");
    }
    if (version < 5) {
      await client.query(`CREATE OR REPLACE FUNCTION vip_boat_notify_chat() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM pg_notify('vip_boat_chat_changes',
            json_build_object('schema',TG_TABLE_SCHEMA,'id',NEW.id,'visitor',NEW.visitor_hash)::text);
          RETURN NEW;
        END;
      $$;
      DROP TRIGGER IF EXISTS vip_boat_chat_changed ON vip_boat_chats;
      CREATE TRIGGER vip_boat_chat_changed AFTER INSERT OR UPDATE OF revision ON vip_boat_chats
        FOR EACH ROW EXECUTE FUNCTION vip_boat_notify_chat()`);
      await client.query("INSERT INTO vip_boat_migrations (version) VALUES (5)");
    }
    if (version < 6) {
      await client.query("ALTER TABLE vip_boat_chats ADD COLUMN IF NOT EXISTS last_visitor_page text");
      await client.query("INSERT INTO vip_boat_migrations (version) VALUES (6)");
    }
    const index = await client.query("SELECT payload FROM vip_boat_records WHERE key='index/catalog-media'");
    if (index.rows[0]?.payload !== catalogLibrary.digest) {
      await client.query("DELETE FROM vip_boat_catalog_media");
      await client.query(`INSERT INTO vip_boat_catalog_media SELECT * FROM jsonb_to_recordset($1)
        AS item(url text, name text, type text, bytes integer, hashes text[], titles text)`, [JSON.stringify(catalogLibrary.assets)]);
      await client.query(`INSERT INTO vip_boat_records(key,payload,revision) VALUES ('index/catalog-media',to_jsonb($1::text),1)
        ON CONFLICT (key) DO UPDATE SET payload=EXCLUDED.payload, revision=vip_boat_records.revision+1`, [catalogLibrary.digest]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
