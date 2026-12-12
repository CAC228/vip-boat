import { createTransport } from "nodemailer";
import { channelLabels, enabledChannels, type Channel } from "./notification-channels";
import { claimDelivery, finishDelivery, record } from "./store";
import type { Lead } from "./admin-schema";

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
async function send(channel: Channel, lead: Lead) {
  const admin = new URL("/admin", required("VIP_BOAT_SITE_URL"));
  admin.search = new URLSearchParams({ section: "enquiries", id: lead.id }).toString();
  const subject = lead.boat ? "Vip Boat · Заявка судовладельца" : "Vip Boat · Заявка на аренду";
  const text = subject + "\n" + lead.name + "\n" + admin.href;
  if (channel === "email") return email(subject, text);
  const telegram = channel === "telegram";
  const endpoint = telegram
    ? "https://api.telegram.org/bot" + required("VIP_BOAT_TELEGRAM_TOKEN") + "/sendMessage"
    : "https://platform-api2.max.ru/messages?chat_id=" + encodeURIComponent(required("VIP_BOAT_MAX_CHAT_ID"));
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!telegram) headers.Authorization = required("VIP_BOAT_MAX_TOKEN");
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify(telegram ? { chat_id: required("VIP_BOAT_TELEGRAM_CHAT_ID"), text } : { text }),
  });
  if (!response.ok) throw new Error("Delivery declined");
  if (telegram && !(await response.json()).ok) throw new Error("Delivery declined");
}
export async function processDelivery(deliver: typeof send = send) {
  const job = await claimDelivery(enabledChannels());
  if (!job) return;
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
  } catch {
    await finishDelivery(job.token, false, job.attempts);
  }
}
export function startNotifications() {
  const state = globalThis as typeof globalThis & { vipBoatNotificationTimer?: NodeJS.Timeout };
  if (!enabledChannels().length || state.vipBoatNotificationTimer) return;
  const run = async () => {
    try {
      await processDelivery();
    } catch {
      console.error("VIP Boat notification queue unavailable");
    }
    state.vipBoatNotificationTimer = setTimeout(run, 1000);
    state.vipBoatNotificationTimer.unref();
  };
  state.vipBoatNotificationTimer = setTimeout(run, 1000);
  state.vipBoatNotificationTimer.unref();
}
