import { createServer } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";

export async function mockGigaChat() {
  const calls = [];
  const key = Buffer.from("vip-boat:local-test").toString("base64");
  const server = createServer(async (request, response) => {
    const parts = [];
    for await (const chunk of request) parts.push(chunk);
    const raw = Buffer.concat(parts).toString("utf8");
    const send = (payload, status = 200) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(payload));
    if (request.url === "/oauth" && request.headers.authorization === "Basic " + key) {
      if (!request.headers.rquid || !raw.includes("scope=GIGACHAT_API_PERS")) return send({}, 422);
      return send({ access_token: "local-only", expires_at: Date.now() + 1800_000 });
    }
    if (request.url !== "/completion" || request.headers.authorization !== "Bearer local-only") return send({}, 401);
    const { messages } = JSON.parse(raw);
    const last = messages.at(-1)?.content || "";
    const call = { messages, last };
    calls.push(call);
    if (last.startsWith("Проверка сбоя")) return send({}, 503);
    if (last.startsWith("Медленный запрос")) await new Promise(resolve => { call.release = resolve; });
    return send({ choices: [{ message: { content: "Ответ по вопросу «" + last + "»." } }] });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  return { calls, env: {
    GIGACHAT_AUTH_KEY: key, GIGACHAT_SCOPE: "GIGACHAT_API_PERS",
    GIGACHAT_OAUTH_URL: base + "/oauth", GIGACHAT_COMPLETIONS_URL: base + "/completion",
    VIP_BOAT_CHAT_AI_ENABLED: "true",
  }, async close() {
    for (const call of calls) call.release?.();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  } };
}

export function assertChatContext(mock, last, prompt, guests, vessel = { path: "/arenda-yachty/meridian-381", name: "Яхта Meridian 381", guests: 11 }) {
  const system = mock.calls.find(call => call.last === last)?.messages[0];
  assert.equal(system?.role, "system");
  assert.ok(system.content.startsWith(prompt));
  assert.match(system.content, /Санкт-Петербург/);
  assert.match(system.content, /Сервировка/);
  const records = JSON.parse(system.content.slice(system.content.lastIndexOf("\n") + 1));
  assert.equal(records.requestedGuests, guests);
  assert.equal(records.page, vessel.path);
  assert.equal(records.askedVessel.path, vessel.path);
  assert.equal(records.askedVessel.name, vessel.name);
  assert.equal(records.askedVessel.guests, vessel.guests);
  assert.ok(records.details.length > 0 && records.details.every(vessel => vessel.guests >= guests));
  assert.ok(records.catalog.every(category => !category.vessels), "do not send unfiltered vessel names alongside ranked results");
  assert.match(records.booking, /Калькулятор аренды.*Продолжить к заявке/);
  return records;
}
