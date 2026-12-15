const base = process.env.VIP_BOAT_MAX_API_URL?.trim() || "https://platform-api2.max.ru";
const token = process.env.VIP_BOAT_MAX_TOKEN?.trim();
const chat = process.env.VIP_BOAT_MAX_CHAT_ID?.trim();
const user = process.env.VIP_BOAT_MAX_USER_ID?.trim();
const send = process.argv.includes("--send");

async function call(path, init = {}) {
  let response;
  try {
    response = await fetch(new URL(path, base), {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: token, ...init.headers },
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    const code = error.cause?.code ?? error.name;
    const hint = /CERT|SELF_SIGNED|UNABLE_TO/.test(code) ? " (добавьте сертификат Минцифры: NODE_EXTRA_CA_CERTS=certs/gigachat-ca.pem)" : "";
    throw new Error(path + " → нет соединения: " + code + hint);
  }
  const body = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok, body };
}

const explain = { 401: "токен неверный или отозван", 403: "у бота нет доступа к чату (бот не добавлен, удалён или не администратор)", 404: "получатель не найден", 429: "слишком много запросов" };
function report(label, result) {
  console.log(label + ": HTTP " + result.status + (result.ok ? "" : " — " + (explain[result.status] ?? "") + " " + (result.body.code ?? "") + " " + (result.body.message ?? "")));
}

if (!token) throw new Error("VIP_BOAT_MAX_TOKEN не задан");
const me = await call("/me");
report("Бот", me);
if (me.ok) console.log("  " + (me.body.name ?? me.body.first_name ?? "") + (me.body.username ? " @" + me.body.username : "") + " id " + me.body.user_id);
const channels = (process.env.VIP_BOAT_NOTIFY_CHANNELS || "").split(",").map(item => item.trim());
console.log(channels.includes("max") ? "VIP_BOAT_NOTIFY_CHANNELS содержит max" : "VIP_BOAT_NOTIFY_CHANNELS не содержит max: заявки не отправляются");
let target;
if (user) target = ["user_id", user];
else if (chat) {
  if (!/^-?\d+$/.test(chat)) throw new Error("VIP_BOAT_MAX_CHAT_ID должен быть числом");
  const info = await call("/chats/" + chat);
  report("Чат " + chat, info);
  if (info.ok) console.log("  " + info.body.type + " · " + info.body.status + " · " + (info.body.title ?? ""));
  else if (!chat.startsWith("-")) console.log("  Похоже, это ID пользователя, а не чата. Укажите его в VIP_BOAT_MAX_USER_ID вместо VIP_BOAT_MAX_CHAT_ID.");
  target = ["chat_id", chat];
} else throw new Error("Задайте VIP_BOAT_MAX_CHAT_ID (группа) или VIP_BOAT_MAX_USER_ID (личные сообщения)");
if (send) {
  const result = await call("/messages?" + new URLSearchParams([target]), { method: "POST", body: JSON.stringify({ text: "Vip Boat · проверка уведомлений", notify: true }) });
  report("Тестовое сообщение (" + target[0] + ")", result);
  if (!result.ok && target[0] === "chat_id" && !chat.startsWith("-")) {
    const retry = await call("/messages?" + new URLSearchParams({ user_id: chat }), { method: "POST", body: JSON.stringify({ text: "Vip Boat · проверка уведомлений", notify: true }) });
    report("То же значение как user_id", retry);
    if (retry.ok) console.log("  Перенесите значение в VIP_BOAT_MAX_USER_ID.");
  }
}
