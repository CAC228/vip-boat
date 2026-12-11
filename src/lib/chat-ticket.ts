import { createHash, randomBytes } from "node:crypto";
import type { ChatSubscription } from "./chat-commands";
import { Problem } from "./management";
import { openStore } from "./store";

export const chatSocketPath = "/ws/chat";
export const chatSocketProtocol = "vipboat-chat";
const ticketId = /^[a-zA-Z0-9_-]{43}$/;
const prefix = "private/chat-socket/";
const ticketKey = (ticket: string) => prefix + createHash("sha256").update(ticket).digest("hex");
export const chatSocketRuntime = globalThis as typeof globalThis & { vipBoatChatPort?: number };

type Grant = { subscription: ChatSubscription; origin: string; expires: number; adminRevision?: number };

export function chatRequestOrigin(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  return host ? new URL(url.protocol + "//" + host).origin : url.origin;
}

function directSocket(url: URL) {
  return url.protocol === "ws:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    process.env.VIP_BOAT_CHAT_WS_PROXY !== "true";
}

function chatSocketUrl(source: string) {
  const url = new URL(chatSocketPath, source);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  if (directSocket(url) && chatSocketRuntime.vipBoatChatPort) {
    url.port = String(chatSocketRuntime.vipBoatChatPort);
  }
  return url;
}

export function chatSocketPolicy(request: Request) {
  const url = chatSocketUrl(chatRequestOrigin(request));
  // При локальном запуске порт может поменяться после перезапуска процесса.
  return directSocket(url) && !Number(process.env.VIP_BOAT_CHAT_WS_PORT) ? "ws://" + url.hostname + ":*" : url.origin;
}

export async function issueChatTicket(request: Request, subscription: ChatSubscription, adminRevision?: number) {
  if (!chatSocketRuntime.vipBoatChatPort) throw new Problem(503, "Чат временно недоступен.");
  const origin = request.headers.get("origin") || chatRequestOrigin(request);
  const url = chatSocketUrl(origin);
  const ticket = randomBytes(32).toString("base64url");
  const now = Date.now();
  const grant: Grant = { subscription, origin, adminRevision, expires: now + 30_000 };
  const db = await openStore();
  await db.query(`
    WITH expired AS (
      DELETE FROM vip_boat_records WHERE key >= 'private/chat-socket/' AND key < 'private/chat-socket0'
        AND (payload->>'expires')::bigint <= $1
    )
    INSERT INTO vip_boat_records (key, payload, revision) VALUES ($2,$3,1)`,
    [now, ticketKey(ticket), JSON.stringify(grant)]);
  return { url: url.href, ticket };
}

export async function takeChatTicket(protocols: string | undefined, origin: string | undefined) {
  const offered = protocols?.split(",").map(token => token.trim()) ?? [];
  const ticket = offered.find(token => ticketId.test(token));
  if (!origin || !ticket || !offered.includes(chatSocketProtocol)) return;
  const db = await openStore();
  const { rows } = await db.query<{ payload: Grant }>(`
    DELETE FROM vip_boat_records WHERE key=$1 AND payload->>'origin'=$2
      AND (payload->>'expires')::bigint > $3 RETURNING payload`, [ticketKey(ticket), origin, Date.now()]);
  return rows[0]?.payload;
}
