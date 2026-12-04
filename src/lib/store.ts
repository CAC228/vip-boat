import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

export class Conflict extends Error {
  constructor(message = "Запись изменилась. Откройте свежую версию перед сохранением.") {
    super(message);
  }
}

type Entry = { payload: string; revision: number };
let connection: { root: string; db: DatabaseSync } | undefined;

function migrate(db: DatabaseSync, root: string) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL)",
    );
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version === 0) {
      const insert = db.prepare("INSERT INTO records VALUES (?, ?, 1)");
      const importFile = (key: string) => {
        const payload = readFileSync(join(root, key + ".json"), "utf8").replace(/^\uFEFF/, "");
        JSON.parse(payload);
        insert.run(key, payload);
      };
      if (existsSync(join(root, "media.json"))) importFile("media");
      for (const group of ["vessels", "partners", "sailing", "leads"]) {
        const directory = join(root, group);
        if (!existsSync(directory)) continue;
        for (const file of readdirSync(directory, { withFileTypes: true })) {
          if (file.isFile() && file.name.endsWith(".json")) importFile(group + "/" + file.name.slice(0, -5));
        }
      }
    }
    if (version === 0 || version === 1) {
      // Older editors could save a copy of the original listing along with a price change.
      db.prepare(`UPDATE records SET payload=json_set(payload,'$.description',?), revision=revision+1
        WHERE key IN ('sailing/pauline','catalog-vessels/pauline') AND json_extract(payload,'$.description')=?`).run(
        "Pauline — парусная яхта Beason 31. Из кокпита открывается вид на залив, а в каюте есть стол и камбуз.",
        "Пример парусной прогулки на Beason 31. В кокпите удобно смотреть на залив, а в каюте есть стол и камбуз.",
      );
      db.exec("PRAGMA user_version = 2");
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function closeStore() {
  connection?.db.close();
  connection = undefined;
}

function database() {
  const root = resolve(process.env.VIP_BOAT_DATA_DIR || "data");
  if (connection?.root === root) return connection.db;
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(root, "vip-boat.sqlite"));
  try {
    db.exec("PRAGMA busy_timeout=10000");
    db.function("casefold", { deterministic: true }, (value) => String(value ?? "").toLowerCase());
    if (Number(db.prepare("PRAGMA user_version").get()?.user_version) < 2) migrate(db, root);
    db.exec("PRAGMA journal_mode=WAL");
    db.exec(`CREATE TABLE IF NOT EXISTS deliveries (
      lead TEXT NOT NULL, channel TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT 0, token TEXT, PRIMARY KEY (lead, channel));
      CREATE INDEX IF NOT EXISTS deliveries_due ON deliveries(state, due)`);
  } catch (error) {
    db.close();
    throw error;
  }
  closeStore();
  connection = { root, db };
  return db;
}

export function record<T>(key: string): { value: T; revision: number } | undefined {
  const row = database().prepare("SELECT payload, revision FROM records WHERE key=?").get(key) as
    | Entry
    | undefined;
  if (row) return { value: JSON.parse(row.payload) as T, revision: row.revision };
}

export function saveRecord(key: string, value: unknown, revision: number) {
  const db = database();
  const payload = JSON.stringify(value);
  const result =
    revision === 0
      ? db.prepare("INSERT INTO records VALUES (?, ?, 1) ON CONFLICT(key) DO NOTHING").run(key, payload)
      : db
          .prepare("UPDATE records SET payload=?, revision=revision+1 WHERE key=? AND revision=?")
          .run(payload, key, revision);
  if (!result.changes) throw new Conflict();
  return revision + 1;
}

export function collection<T>(group: string, limit = 2147483647, offset = 0) {
  return (
    database()
      .prepare("SELECT payload, revision FROM records WHERE key>=? AND key<? ORDER BY key DESC LIMIT ? OFFSET ?")
      .all(group + "/", group + "0", limit, offset) as Entry[]
  ).map((row) => ({ value: JSON.parse(row.payload) as T, revision: row.revision }));
}

export async function readJson<T>(key: string, fallback: T): Promise<T> {
  return record<T>(key)?.value ?? fallback;
}

export async function listJson<T>(group: string, limit?: number): Promise<T[]> {
  return collection<T>(group, limit).map((entry) => entry.value);
}

export function leadPage<T>(query: string, status: string, page: number, limit: number) {
  const db = database();
  const where = ["key >= 'leads/' AND key < 'leads0'"];
  const args: string[] = [];
  if (status) {
    where.push("COALESCE(json_extract(payload,'$.status'),'new')=?");
    args.push(status);
  }
  if (query) {
    where.push(
      "instr(casefold(coalesce(json_extract(payload,'$.name'),'') || ' ' || coalesce(json_extract(payload,'$.contact'),'') || ' ' || key), ?) > 0",
    );
    args.push(query.toLowerCase());
  }
  const filter = where.join(" AND ");
  const total = Number(db.prepare("SELECT count(*) AS total FROM records WHERE " + filter).get(...args)?.total);
  const rows = db
    .prepare("SELECT payload,revision FROM records WHERE " + filter + " ORDER BY key DESC LIMIT ? OFFSET ?")
    .all(...args, limit, (page - 1) * limit) as Entry[];
  return {
    total,
    page,
    limit,
    items: rows.map((row) => ({
      status: "new",
      note: "",
      ...(JSON.parse(row.payload) as T),
      revision: row.revision,
    })),
  };
}

export function priorEnquiry(key: string | null, fingerprint: string) {
  const saved = key ? record<{ id: string; fingerprint: string }>("receipts/" + key) : undefined;
  if (saved && saved.value.fingerprint !== fingerprint)
    throw new Conflict("Ключ повторной отправки уже использован для другой заявки.");
  return saved?.value.id;
}

export function saveEnquiry(
  value: { id: string },
  key: string | null,
  fingerprint: string,
  channels: string[] = [],
) {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  try {
    const saved = priorEnquiry(key, fingerprint);
    if (!saved) {
      saveRecord("leads/" + value.id, value, 0);
      if (key) saveRecord("receipts/" + key, { id: value.id, fingerprint }, 0);
      for (const channel of channels)
        db.prepare("INSERT INTO deliveries (lead, channel) VALUES (?, ?)").run(value.id, channel);
    }
    db.exec("COMMIT");
    return saved ?? value.id;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export type Delivery = { channel: string; state: "pending" | "sending" | "sent" | "failed"; attempts: number };
export function deliveries(id: string) {
  return database()
    .prepare("SELECT channel,state,attempts FROM deliveries WHERE lead=? ORDER BY channel")
    .all(id) as Delivery[];
}
export function claimDelivery(channels: string[], now = Date.now()) {
  if (!channels.length) return undefined;
  const placeholders = channels.map(() => "?").join(",");
  const token = randomUUID();
  return database()
    .prepare(
      `UPDATE deliveries SET state='sending',token=?,due=?,attempts=attempts+1 WHERE rowid=(
    SELECT rowid FROM deliveries WHERE state IN ('pending','sending') AND channel IN (${placeholders}) AND due<=? ORDER BY due,rowid LIMIT 1
  ) RETURNING lead,channel,token,attempts`,
    )
    .get(token, now + 120000, ...channels, now) as
    | { lead: string; channel: string; token: string; attempts: number }
    | undefined;
}
export function finishDelivery(token: string, success: boolean, attempts: number) {
  database()
    .prepare("UPDATE deliveries SET state=?, due=?, token=NULL WHERE state='sending' AND token=?")
    .run(
      success ? "sent" : attempts >= 8 ? "failed" : "pending",
      Date.now() + Math.min(3600, 15 * 2 ** (attempts - 1)) * 1000,
      token,
    );
}
export function retryDelivery(id: string) {
  return database()
    .prepare("UPDATE deliveries SET state='pending',attempts=0,due=0 WHERE lead=? AND state='failed'")
    .run(id).changes;
}
