import { randomUUID } from "node:crypto";

type DialogueMessage = { role: "system" | "user" | "assistant"; content: string };
let cached: { value: string; expires: number } | undefined;
let refreshing: Promise<string> | undefined;

export function aiConfigured() {
  return process.env.VIP_BOAT_CHAT_AI_ENABLED === "true" && Boolean(process.env.GIGACHAT_AUTH_KEY?.trim());
}

function endpoint(setting: string | undefined, defaultUrl: string) {
  const url = new URL(setting || defaultUrl);
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!(url.protocol === "https:" || local) || url.username || url.password) throw new Error("Invalid GigaChat endpoint");
  return url;
}

function accessToken() {
  if (cached && cached.expires > Date.now() + 60_000) return Promise.resolve(cached.value);
  refreshing ??= (async () => {
    const response = await fetch(endpoint(process.env.GIGACHAT_OAUTH_URL, "https://ngw.devices.sberbank.ru:9443/api/v2/oauth"), {
      method: "POST",
      headers: {
        Authorization: "Basic " + process.env.GIGACHAT_AUTH_KEY?.trim(),
        RqUID: randomUUID(),
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ scope: process.env.GIGACHAT_SCOPE || "GIGACHAT_API_PERS" }),
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("GigaChat OAuth HTTP " + response.status);
    const { access_token: value, expires_at: timestamp } = await response.json();
    const expires = timestamp < 1e12 ? timestamp * 1000 : timestamp;
    if (typeof value !== "string" || !value || !Number.isFinite(expires) || expires <= Date.now()) {
      throw new Error("Invalid GigaChat token");
    }
    cached = { value, expires };
    return value;
  })().finally(() => { refreshing = undefined; });
  return refreshing;
}

export async function gigachat(messages: DialogueMessage[]) {
  if (!aiConfigured()) throw new Error("GigaChat is disabled");
  const url = endpoint(process.env.GIGACHAT_COMPLETIONS_URL, "https://api.giga.chat/v1/chat/completions");
  const signal = AbortSignal.timeout(40_000);
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await accessToken();
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.GIGACHAT_MODEL || "GigaChat-2", messages, stream: false, temperature: .3, max_tokens: 750 }),
      redirect: "error", cache: "no-store", signal,
    });
    if (response.status === 401 && attempt === 0) {
      if (cached?.value === token) cached = undefined;
      await response.body?.cancel();
      continue;
    }
    if (!response.ok) throw new Error("GigaChat completion HTTP " + response.status);
    const { choices } = await response.json();
    const body = choices?.[0]?.message?.content;
    if (typeof body !== "string" || !body.trim()) throw new Error("Empty GigaChat answer");
    return body.trim().slice(0, 4000);
  }
  throw new Error("GigaChat authorization failed");
}
