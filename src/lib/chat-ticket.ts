import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ChatSubscription } from "./chat-commands";
import { Problem } from "./problem.ts";
import { openStore } from "./store.ts";

export const chatSocketPath = "/ws/chat";
export const chatSocketProtocol = "vipboat-chat";
const ticketId = /^[a-zA-Z0-9_-]{43}$/;
const prefix = "private/chat-grant/";
const ticketKey = (ticket: string) => prefix + createHash("sha256").update(ticket).digest("hex");
export const chatSocketRuntime = globalThis as typeof globalThis & { vipBoatChatPort?: number };

type Grant =
  | { kind: "socket"; subscription: ChatSubscription; adminRevision?: number }
  | { kind: "prompt"; adminRevision: number };
type StoredGrant = Grant & { origin: string; expires: number };

function chatRequestOrigin(request: Request) {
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

function ticketOrigin(request: Request) {
  return request.headers.get("origin") || chatRequestOrigin(request);
}

async function issueTicket(origin: string, grant: Grant) {
  const ticket = randomBytes(32).toString("base64url");
  const now = Date.now();
  const stored: StoredGrant = { ...grant, origin, expires: now + 30_000 };
  const db = await openStore();
  await db.$transaction([
    db.boatRecord.deleteMany({ where: {
      key: { startsWith: prefix }, payload: { path: ["expires"], lte: now },
    } }),
    db.boatRecord.create({ data: { key: ticketKey(ticket), payload: stored, revision: 1 } }),
  ]);
  return ticket;
}

async function takeTicket(ticket: string, origin: string, kind: Grant["kind"]) {
  if (!ticketId.test(ticket)) return;
  const db = await openStore();
  try {
    // Условия проверяются при удалении. Один билет нельзя использовать дважды.
    const row = await db.boatRecord.delete({
      where: { key: ticketKey(ticket), AND: [
        { payload: { path: ["origin"], equals: origin } },
        { payload: { path: ["kind"], equals: kind } },
        { payload: { path: ["expires"], gt: Date.now() } },
      ] },
      select: { payload: true },
    });
    return row.payload as StoredGrant;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return;
    throw error;
  }
}

export async function issueChatTicket(request: Request, subscription: ChatSubscription, adminRevision?: number) {
  if (!chatSocketRuntime.vipBoatChatPort) throw new Problem(503, "Чат временно недоступен.");
  const origin = ticketOrigin(request);
  const url = chatSocketUrl(origin);
  const ticket = await issueTicket(origin, { kind: "socket", subscription, adminRevision });
  return { url: url.href, ticket };
}

export async function takeChatTicket(protocols: string | undefined, origin: string | undefined) {
  const offered = protocols?.split(",").map(token => token.trim()) ?? [];
  const ticket = offered.find(token => ticketId.test(token));
  if (!origin || !ticket || !offered.includes(chatSocketProtocol)) return;
  const grant = await takeTicket(ticket, origin, "socket");
  if (grant?.kind === "socket") return grant;
}

export async function issuePromptTicket(request: Request, adminRevision: number) {
  return { ticket: await issueTicket(ticketOrigin(request), { kind: "prompt", adminRevision }) };
}

export async function takePromptTicket(request: Request, ticket: string) {
  const grant = await takeTicket(ticket, ticketOrigin(request), "prompt");
  if (grant?.kind === "prompt") return grant.adminRevision;
}
