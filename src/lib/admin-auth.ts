import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { link, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Conflict, record, saveRecord } from "./store";
import { Problem } from "./management";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const passwordKey = "private/admin-password";
type Credential = { salt: string; hash: string; setupId?: string };

function derive(password: string, salt: string) {
  return new Promise<Buffer>((done, fail) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => err ? fail(err) : done(key));
  });
}
async function encode(password: string): Promise<Credential> {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: (await derive(password, salt)).toString("hex") };
}
async function matches(value: string, credential: Credential) {
  return timingSafeEqual(await derive(value, credential.salt), Buffer.from(credential.hash, "hex"));
}
async function current() {
  const saved = await record<Credential>(passwordKey);
  if (saved) return saved;
  const initial = process.env.VIP_BOAT_ADMIN_PASSWORD || "admin";
  const value = await encode(initial);
  if (initial === "admin") value.setupId = randomUUID();
  try {
    const revision = await saveRecord(passwordKey, value, 0);
    return { value, revision };
  } catch (error) {
    if (!(error instanceof Conflict)) throw error;
    const winner = await record<Credential>(passwordKey);
    if (!winner) throw error;
    return winner;
  }
}

const setupFilename = (id: string) => "admin-setup-" + id + ".txt";
const setupDir = () => resolve(process.env.VIP_BOAT_DATA_DIR || "data");
async function setupCode(id: string) {
  const root = setupDir();
  const path = join(root, setupFilename(id));
  try { return (await readFile(path, "utf8")).trim(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  await mkdir(root, { recursive: true, mode: 0o700 });
  const temp = join(root, randomUUID() + ".tmp");
  await writeFile(temp, randomBytes(24).toString("base64url") + "\n", { flag: "wx", mode: 0o600 });
  try {
    await link(temp, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  } finally { await unlink(temp); }
  return (await readFile(path, "utf8")).trim();
}
export async function setupFile() {
  const { value } = await current();
  if (value.setupId) {
    await setupCode(value.setupId);
    return setupFilename(value.setupId);
  }
}
export async function changePassword(currentPassword: string, next: string, confirmation: string, code: string) {
  const { value, revision } = await current();
  if (!await matches(currentPassword, value)) throw new Problem(422, "Текущий пароль введён неверно.");
  if (next.length < 8 || next.length > 128 || !next.trim()) throw new Problem(422, "Новый пароль должен содержать от 8 до 128 символов.");
  if (next !== confirmation) throw new Problem(422, "Новый пароль и подтверждение не совпадают.");
  if (next === currentPassword) throw new Problem(422, "Выберите пароль, отличный от текущего.");
  if (value.setupId) {
    const expected = await setupCode(value.setupId);
    const digest = (v: string) => createHash("sha256").update(v).digest();
    if (!expected || !timingSafeEqual(digest(expected), digest(code.trim())))
      throw new Problem(403, "Введите одноразовый код из файла на сервере.");
  }
  await saveRecord(passwordKey, await encode(next), revision);
  if (value.setupId) {
    await unlink(join(setupDir(), setupFilename(value.setupId))).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") console.error("VIP Boat could not remove the spent setup code", error.code);
    });
  }
}

export async function authenticateAdmin(request: Request, allowInitial = false) {
  const challenge = () => Response.json({ error: "Требуется вход." }, {
    status: 401, headers: { ...privateHeaders, "WWW-Authenticate": 'Basic realm="Vip Boat", charset="UTF-8"' },
  });
  const auth = request.headers.get("authorization") ?? "";
  if (auth.length > 4096 || !auth.startsWith("Basic ")) return challenge();
  const supplied = Buffer.from(auth.slice(6), "base64").toString("utf8");
  if (!supplied.startsWith("admin:")) return challenge();
  try {
    const { value, revision } = await current();
    if (!await matches(supplied.slice(6), value)) return challenge();
    if (value.setupId && !allowInitial) {
      if (new URL(request.url).pathname === "/admin")
        return new Response(null, { status: 303, headers: { ...privateHeaders, Location: "/admin?section=password" } });
      return Response.json({ error: "Задайте личный пароль в разделе «Пароль»." }, { status: 403, headers: privateHeaders });
    }
    return { revision };
  } catch (error) {
    console.error("VIP Boat authentication storage unavailable", (error as NodeJS.ErrnoException).code);
    return Response.json({ error: "Хранилище временно недоступно." }, { status: 503, headers: privateHeaders });
  }
}

export async function authorize(request: Request, allowInitial = false) {
  const result = await authenticateAdmin(request, allowInitial);
  if (result instanceof Response) return result;
}

export async function adminRevision() {
  return (await record<Credential>(passwordKey))?.revision;
}

export function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    return host === request.headers.get("host") || host === new URL(request.url).host;
  } catch { return false; }
}
