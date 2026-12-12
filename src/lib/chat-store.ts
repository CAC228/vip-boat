import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { ChatMessage, ChatMode, PublicChat } from "./chat-types";
import { enabledChannels } from "./notification-channels";
import { aiConfigured } from "./gigachat";
import { Problem } from "./management";
import { openStore, transaction } from "./store";

export const reviewMs = 7000;
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Draft = { id: string; stage: "queued" | "generating" | "review" | "failed"; body?: string; lease?: string };
type Thread = { id: string; source: string; mode: ChatMode; draft: Draft | null; due: string; updated: string; revision: number };
const columns = "id, source, mode, draft, due, updated, revision";
export const chatVisitorKey = (token: string) => createHash("sha256").update(token).digest("hex");

async function messages(db: Pool | PoolClient, id: string, limit = 260) {
  const result = await db.query<Omit<ChatMessage, "at"> & { at: string }>(`
    SELECT id, role, body, at FROM (
      SELECT id, role, body, at, sequence FROM vip_boat_chat_messages WHERE chat=$1 ORDER BY sequence DESC LIMIT $2
    ) recent ORDER BY sequence`, [id, limit]);
  return result.rows.map(row => ({ ...row, at: Number(row.at) }));
}

export async function visitorChat(key: string | null): Promise<PublicChat> {
  if (!key) return { status: "new", revision: 0, messages: [] };
  const db = await openStore();
  const result = await db.query<Thread>("SELECT " + columns + " FROM vip_boat_chats WHERE visitor_hash=$1", [key]);
  const chat = result.rows[0];
  if (!chat) return { status: "new", revision: 0, messages: [] };
  const status = chat.mode === "manager" || !aiConfigured() || chat.draft?.stage === "failed" ? "manager" : chat.draft ? "working" : "ai";
  return { status, revision: chat.revision, messages: await messages(db, chat.id) };
}

async function append(db: PoolClient, chat: Thread, message: ChatMessage) {
  const saved = await db.query(`
    INSERT INTO vip_boat_chat_messages (chat,id,role,body,at) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (chat,id) DO NOTHING`, [chat.id, message.id, message.role, message.body, message.at]);
  if (saved.rowCount) return true;
  const previous = await db.query<{ body: string; role: string }>(
    "SELECT role,body FROM vip_boat_chat_messages WHERE chat=$1 AND id=$2", [chat.id, message.id]);
  if (previous.rows[0]?.body !== message.body || previous.rows[0]?.role !== message.role) {
    throw new Problem(409, "Не удалось повторить отправку. Отправьте сообщение ещё раз.");
  }
  return false;
}

export function visitorSend(hash: string, source: string, id: string, body: string, accepted: boolean) {
  return transaction(async client => {
    const now = Date.now();
    const configured = aiConfigured();
    let result = await client.query<Thread>("SELECT " + columns + " FROM vip_boat_chats WHERE visitor_hash=$1 FOR UPDATE", [hash]);
    if (!result.rows[0]) {
      if (!accepted) throw new Problem(422, "Подтвердите согласие перед первым сообщением.");
      await client.query(`
        INSERT INTO vip_boat_chats (id,visitor_hash,mode,source,updated) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (visitor_hash) DO NOTHING`, [randomUUID(), hash, configured ? "ai" : "manager", source, now]);
      result = await client.query<Thread>("SELECT " + columns + " FROM vip_boat_chats WHERE visitor_hash=$1 FOR UPDATE", [hash]);
    }
    const chat = result.rows[0];
    if (!await append(client, chat, { id, role: "visitor", body, at: now })) return;
    const quota = await client.query<{ recent: number; total: number }>(`
      SELECT count(*) FILTER(WHERE at > $2)::int AS recent, count(*)::int AS total
      FROM vip_boat_chat_messages WHERE chat=$1 AND role='visitor'`, [chat.id, now - 60_000]);
    if (quota.rows[0].recent > 8) throw new Problem(429, "Сообщения отправляются слишком часто. Попробуйте через минуту.");
    if (quota.rows[0].total > 120) throw new Problem(409, "Чат достиг ограничения по длине. Свяжитесь с менеджером через контакты на сайте.");
    const draft: Draft | null = configured && chat.mode === "ai" ? { id: randomUUID(), stage: "queued" } : null;
    await client.query(`UPDATE vip_boat_chats
      SET draft=$2,due=$3,updated=$4,last_visitor_page=$5,revision=revision+1 WHERE id=$1`,
      [chat.id, draft, draft ? now : 0, now, source]);
    if (enabledChannels().includes("email")) {
      await client.query("INSERT INTO vip_boat_deliveries (lead,channel) VALUES ($1,'email') ON CONFLICT DO NOTHING", ["chat/" + chat.id + "/" + id]);
    }
  });
}

export async function adminChat(id: string) {
  const db = await openStore();
  const result = await db.query<Thread>("SELECT " + columns + " FROM vip_boat_chats WHERE id=$1", [id]);
  const chat = result.rows[0];
  if (!chat) throw new Problem(404, "Диалог не найден.");
  const draft = chat.draft && {
    id: chat.draft.id, stage: chat.draft.stage,
    body: chat.draft.stage === "review" ? chat.draft.body : undefined,
    sendAt: chat.draft.stage === "review" ? Number(chat.due) : undefined,
  };
  return { id, mode: chat.mode, source: chat.source, draft, revision: chat.revision, configured: aiConfigured(), messages: await messages(db, id), now: Date.now() };
}

export async function chatList(offset: number) {
  const db = await openStore();
  const result = await db.query<{ id: string; source: string; mode: ChatMode; updated: string; summary: string; stage: Draft["stage"] | null }>(`
    SELECT c.id,c.source,c.mode,c.updated,c.draft->>'stage' AS stage, left(m.body,160) AS summary
    FROM vip_boat_chats c CROSS JOIN LATERAL (
      SELECT body FROM vip_boat_chat_messages WHERE chat=c.id ORDER BY sequence DESC LIMIT 1
    ) m ORDER BY c.updated DESC, c.id LIMIT 41 OFFSET $1`, [offset]);
  return { chats: result.rows.slice(0, 40).map(row => ({ ...row, updated: Number(row.updated) })), more: result.rows.length > 40 };
}

export function adminChange(id: string, action: { mode: ChatMode; draftId?: string } | { id: string; body: string }) {
  return transaction(async client => {
    const result = await client.query<Thread>("SELECT " + columns + " FROM vip_boat_chats WHERE id=$1 FOR UPDATE", [id]);
    const chat = result.rows[0];
    if (!chat) throw new Problem(404, "Диалог не найден.");
    const now = Date.now();
    if ("mode" in action) {
      if (action.draftId && (chat.draft?.stage !== "review" || chat.draft.id !== action.draftId))
        throw new Problem(409, "Черновик уже изменился. Проверьте обновлённый диалог.");
      if (action.mode === "ai" && !aiConfigured()) throw new Problem(409, "GigaChat пока не подключён.");
      if (!action.draftId && chat.mode === action.mode) return;
      const last = action.mode === "ai" ? (await messages(client, id, 1))[0] : undefined;
      const draft: Draft | null = last?.role === "visitor" ? { id: randomUUID(), stage: "queued" } : null;
      await client.query("UPDATE vip_boat_chats SET mode=$2,draft=$3,due=$4,revision=revision+1 WHERE id=$1", [id, action.mode, draft, draft ? now : 0]);
    } else if (await append(client, chat, { ...action, role: "manager", at: now })) {
      await client.query("UPDATE vip_boat_chats SET mode='manager',draft=NULL,due=0,updated=$2,revision=revision+1 WHERE id=$1", [id, now]);
    }
  });
}

export async function claimDraft() {
  const db = await openStore();
  const lease = randomUUID();
  const now = Date.now();
  const result = await db.query<{ id: string; page: string; draft: Draft }>(`
    WITH next AS (SELECT id FROM vip_boat_chats WHERE mode='ai' AND draft->>'stage' IN ('queued','generating')
      AND due <= $1 ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE vip_boat_chats c SET draft=jsonb_build_object('id',c.draft->>'id','stage','generating','lease',$2::text), due=$3, revision=c.revision+1
    FROM next WHERE c.id=next.id RETURNING c.id, COALESCE(c.last_visitor_page, c.source) AS page, c.draft`, [now, lease, now + 70_000]);
  const chat = result.rows[0];
  return chat && { ...chat, messages: await messages(db, chat.id, 16) };
}

export async function resolveDraft(chat: string, draft: Draft, body?: string) {
  const db = await openStore();
  const value: Draft = body ? { id: draft.id, stage: "review", body } : { id: draft.id, stage: "failed" };
  await db.query(`UPDATE vip_boat_chats SET draft=$4,due=$5,revision=revision+1 WHERE id=$1 AND mode='ai'
    AND draft->>'id'=$2 AND draft->>'lease'=$3 AND draft->>'stage'='generating'`,
    [chat, draft.id, draft.lease, value, body ? Date.now() + reviewMs : 0]);
}

export function sendReviewedDrafts() {
  return transaction(async client => {
    const now = Date.now();
    const rows = await client.query<Thread & { draft: Draft & { body: string } }>(
      "SELECT " + columns + " FROM vip_boat_chats WHERE mode='ai' AND draft->>'stage'='review' AND due <= $1 ORDER BY due LIMIT 12 FOR UPDATE SKIP LOCKED", [now]);
    for (const chat of rows.rows) {
      await append(client, chat, { id: chat.draft.id, role: "ai", body: chat.draft.body, at: now });
      await client.query("UPDATE vip_boat_chats SET draft=NULL,due=0,updated=$2,revision=revision+1 WHERE id=$1", [chat.id, now]);
    }
  });
}
