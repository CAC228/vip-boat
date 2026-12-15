import { createTransport } from "nodemailer";
import { channelLabels, enabledChannels, type Channel } from "./notification-channels";
import { claimDelivery, finishDelivery, record } from "./store";
import type { Lead } from "./admin-schema";
import { leadMessage, leadSubject } from "./lead-message";
import { errorInfo, log } from "./log";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error("Missing delivery configuration");
  return value;
}
async function email(subject: string, text: string) {
  const smtp = new URL(required("VIP_BOAT_SMTP_URL"));
  smtp.searchParams.set("connectionTimeout", "15000");
  smtp.searchParams.set("greetingTimeout", "15000");
  smtp.searchParams.set("socketTimeout", "30000");
  const transport = createTransport(smtp.href, { disableFileAccess: true, disableUrlAccess: true });
  try {
    await transport.sendMail({ from: required("VIP_BOAT_MAIL_FROM"), to: required("VIP_BOAT_MAIL_TO"), subject, text });
  } finally { transport.close(); }
}
async function telegram(text: string) {
  const response = await fetch("https://api.telegram.org/bot" + required("VIP_BOAT_TELEGRAM_TOKEN") + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ chat_id: required("VIP_BOAT_TELEGRAM_CHAT_ID"), text, disable_web_page_preview: true }),
  });
  const result = await response.json().catch(() => ({})) as { ok?: boolean; error_code?: number };
  if (!response.ok || !result.ok) throw new DeliveryError("telegram", response.status, String(result.error_code ?? ""));
}

export function maxEndpoint() {
  const base = process.env.VIP_BOAT_MAX_API_URL?.trim() || "https://platform-api2.max.ru";
  const user = process.env.VIP_BOAT_MAX_USER_ID?.trim();
  const [param, id] = user ? ["user_id", user] : ["chat_id", required("VIP_BOAT_MAX_CHAT_ID").trim()];
  if (!/^-?\d+$/.test(id)) throw new Error("Invalid MAX recipient");
  const url = new URL("/messages", base);
  url.searchParams.set(param, id);
  return url;
}

async function max(text: string) {
  const response = await fetch(maxEndpoint(), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: required("VIP_BOAT_MAX_TOKEN").trim() },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ text, notify: true }),
  });
  if (response.ok) return;
  const result = await response.json().catch(() => ({})) as { code?: string };
  throw new DeliveryError("max", response.status, result.code ?? "");
}

class DeliveryError extends Error {
  constructor(readonly channel: string, readonly status: number, readonly reason: string) {
    super("Delivery declined");
  }
}

async function send(channel: Channel, lead: Lead) {
  const admin = new URL("/admin", required("VIP_BOAT_SITE_URL"));
  admin.search = new URLSearchParams({ section: "enquiries", id: lead.id }).toString();
  const text = leadMessage(lead, admin.href);
  if (channel === "email") return email(leadSubject(lead), text);
  if (channel === "telegram") return telegram(text);
  return max(text);
}

function logFailure(job: { lead: string; channel: string; attempts: number }, error: unknown) {
  const details = error instanceof DeliveryError
    ? { status: error.status, reason: /^[\w.-]{0,60}$/.test(error.reason) ? error.reason : "" }
    : errorInfo(error);
  const finalAttempt = job.attempts >= 8;
  log("error", "delivery.failed", {
    lead: job.lead, channel: job.channel, attempt: job.attempts, ...details,
    retryInSeconds: finalAttempt ? undefined : Math.min(3600, 15 * 2 ** (job.attempts - 1)),
    gaveUp: finalAttempt || undefined,
  });
}

function recipientInfo() {
  return {
    max: process.env.VIP_BOAT_MAX_USER_ID?.trim() ? "user_id" : process.env.VIP_BOAT_MAX_CHAT_ID?.trim() ? "chat_id" : "missing",
    maxToken: Boolean(process.env.VIP_BOAT_MAX_TOKEN?.trim()),
    telegram: Boolean(process.env.VIP_BOAT_TELEGRAM_TOKEN && process.env.VIP_BOAT_TELEGRAM_CHAT_ID),
    email: Boolean(process.env.VIP_BOAT_SMTP_URL && process.env.VIP_BOAT_MAIL_FROM && process.env.VIP_BOAT_MAIL_TO),
    siteUrl: Boolean(process.env.VIP_BOAT_SITE_URL),
  };
}

export async function processDelivery(deliver: typeof send = send) {
  const job = await claimDelivery(enabledChannels());
  if (!job) return;
  log("info", "delivery.sending", { lead: job.lead, channel: job.channel, attempt: job.attempts });
  try {
    if (job.channel === "email" && job.lead.startsWith("chat/")) {
      const id = job.lead.split("/")[1];
      const admin = new URL("/admin", required("VIP_BOAT_SITE_URL"));
      admin.search = new URLSearchParams({ section: "chat", id }).toString();
      await email("Vip Boat · Сообщение в чате", "Откройте диалог в админке\n" + admin.href);
    } else {
      const lead = (await record<Lead>("leads/" + job.lead))?.value;
      if (!lead || !Object.hasOwn(channelLabels, job.channel)) throw new Error("Invalid notification");
      await deliver(job.channel as Channel, lead);
    }
    await finishDelivery(job.token, true, job.attempts);
    log("info", "delivery.sent", { lead: job.lead, channel: job.channel, attempt: job.attempts });
  } catch (error) {
    logFailure(job, error);
    await finishDelivery(job.token, false, job.attempts);
  }
}
export function startNotifications() {
  const state = globalThis as typeof globalThis & { vipBoatNotificationTimer?: NodeJS.Timeout };
  if (state.vipBoatNotificationTimer) return;
  const channels = enabledChannels();
  if (!channels.length) {
    log("warn", "notifications.disabled", { hint: "Set VIP_BOAT_NOTIFY_CHANNELS, e.g. max", value: process.env.VIP_BOAT_NOTIFY_CHANNELS ?? null });
    return;
  }
  log("info", "notifications.started", { channels, ...recipientInfo() });
  const run = async () => {
    try {
      await processDelivery();
    } catch (error) {
      log("error", "notifications.queue", errorInfo(error));
    }
    state.vipBoatNotificationTimer = setTimeout(run, 1000);
    state.vipBoatNotificationTimer.unref();
  };
  state.vipBoatNotificationTimer = setTimeout(run, 1000);
  state.vipBoatNotificationTimer.unref();
}
