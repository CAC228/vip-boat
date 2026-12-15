import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, devices, expect } from "@playwright/test";
import WebSocket from "ws";
import { assertChatContext } from "./fixtures/mock-gigachat.mjs";

function emailText(raw) {
  const [headers, ...body] = raw.split("\n\n");
  const text = body.join("\n\n");
  return /Content-Transfer-Encoding: base64/i.test(headers)
    ? Buffer.from(text, "base64").toString("utf8")
    : text.replace(/=\r?\n/g, "").replace(/=3D/g, "=");
}

function watchChat(page) {
  const sockets = [], sent = [], received = [], httpCommands = [];
  page.on("websocket", socket => {
    if (new URL(socket.url()).pathname !== "/ws/chat") return;
    sockets.push(socket.url());
    socket.on("framesent", ({ payload }) => sent.push(JSON.parse(payload.toString())));
    socket.on("framereceived", ({ payload }) => received.push(JSON.parse(payload.toString())));
  });
  page.on("request", request => {
    const url = new URL(request.url());
    if (request.method() === "POST" && ["/api/admin/chat", "/api/v1/chat"].includes(url.pathname) &&
      !url.searchParams.has("socket") && !url.searchParams.has("settings")) httpCommands.push(url.pathname);
  });
  return { sockets, sent, received, httpCommands };
}

function openSocket(url, protocols, origin) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, protocols, { origin, handshakeTimeout: 5000 });
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
}

function command(socket, input) {
  const requestId = randomUUID();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off("message", read);
      reject(new Error("Chat command did not receive confirmation"));
    }, 5000);
    function read(raw) {
      const frame = JSON.parse(raw);
      if (frame.requestId !== requestId) return;
      clearTimeout(timeout);
      socket.off("message", read);
      resolve(frame);
    }
    socket.on("message", read);
    socket.send(JSON.stringify({ requestId, input }));
  });
}

export async function verifyChat({ base, password, provider, smtpMessages, restart,
  engine = chromium, ignoreHTTPSErrors = false }) {
  const anonymous = await fetch(base + "/api/admin/chat");
  assert.equal(anonymous.status, 401);
  const anonymousTicket = await fetch(base + "/api/admin/chat?socket=1", { method: "POST" });
  assert.equal(anonymousTicket.status, 401);
  const promptApi = base + "/api/admin/chat?settings=1";
  assert.equal((await fetch(promptApi + "&ticket=1", { method: "POST" })).status, 401);
  const adminHeader = { Authorization: "Basic " + Buffer.from("admin:" + password).toString("base64") };
  const editor = await fetch(promptApi, { headers: adminHeader });
  assert.equal(editor.status, 200);
  const prompt = "Отвечай на вопросы о прогулках и подбирай подходящее судно.";
  const browser = await engine.launch();
  const device = engine.name() === "webkit" ? devices["iPhone 13"] : devices["Pixel 7"];
  const customer = await browser.newContext({ ...device, baseURL: base, viewport: { width: 390, height: 844 }, ignoreHTTPSErrors });
  const staff = await browser.newContext({ baseURL: base, httpCredentials: { username: "admin", password }, ignoreHTTPSErrors });
  const visitor = await customer.newPage(), admin = await staff.newPage();
  const clientTraffic = watchChat(visitor), adminTraffic = watchChat(admin);
  const dialog = visitor.getByRole("dialog", { name: "Чат Vip Boat" });
  const input = dialog.getByRole("textbox", { name: "Сообщение" });
  const inbox = "/admin?section=chat";
  const setPrompt = async () => {
    await admin.goto(inbox);
    await admin.getByRole("link", { name: "Промпт ИИ" }).click();
    await admin.getByLabel("Системный промпт").fill(prompt);
    const [saved] = await Promise.all([
      admin.waitForResponse(response => response.request().method() === "POST" && response.url() === promptApi),
      admin.getByRole("button", { name: "Сохранить промпт" }).click(),
    ]);
    assert.equal(saved.status(), 200);
    await expect(admin.getByText("Промпт сохранён.")).toBeVisible();
    const ticket = await saved.request().headerValue("x-chat-prompt-ticket");
    assert.ok(ticket);
    const repeated = await fetch(promptApi, {
      method: "POST",
      headers: { Origin: base, "Content-Type": "application/json", "If-Match": '"1"', "X-Chat-Prompt-Ticket": ticket },
      body: JSON.stringify({ text: "Другая редакция промпта" }),
    });
    assert.equal(repeated.status, 401);
    await admin.reload();
    await expect(admin.getByLabel("Системный промпт")).toHaveValue(prompt);
  };
  const message = async body => {
    await input.fill(body);
    await dialog.getByRole("button", { name: "Отправить", exact: true }).click();
    await expect(dialog.getByText(body, { exact: true })).toBeVisible();
  };
  try {
    await setPrompt();
    await admin.goto(inbox);
    await visitor.goto("/arenda-yachty/meridian-381");
    await visitor.getByRole("button", { name: "Чат", exact: true }).click();
    await dialog.getByRole("checkbox").check();
    const first = "Ищем яхту на 6 чел. Какие услуги есть на Meridian 381?";
    await message(first);
    await admin.getByRole("link", { name: first, exact: true }).click();
    const draft = admin.locator("[data-chat-draft]");
    await expect(draft.getByRole("heading", { name: "Черновик ИИ" })).toBeVisible();
    const waiting = dialog.getByRole("listitem", { name: "Ожидание ответа" });
    await expect(waiting).toBeVisible();
    await expect(waiting).toHaveText("");
    await expect(waiting.locator("span")).toHaveCount(3);
    await expect(dialog.locator(".visitor-chat__head p")).toHaveCount(0);
    await expect(draft.locator("time")).toHaveText(/^[1-7] с$/);
    await expect(dialog.locator('[data-author="ai"]')).toHaveCount(0);
    assertChatContext(provider, first, prompt, 6);
    await draft.getByRole("button", { name: "Отменить ответ" }).click();
    await expect(draft).toBeHidden();
    await expect(admin.getByText("Диалог ведёт менеджер")).toBeVisible();
    await expect(waiting).toHaveCount(0);
    await admin.getByLabel("Ответ менеджера").fill("Менеджер подберёт варианты для вашей группы.");
    await admin.getByRole("button", { name: "Отправить", exact: true }).click();
    await expect(dialog.getByText("Менеджер подберёт варианты для вашей группы.")).toBeVisible();
    await expect(dialog.locator('[data-author="manager"] strong')).toHaveText("Менеджер");
    assert.equal((await customer.request.get("/api/v1/chat")).status(), 200);
    const id = new URL(admin.url()).searchParams.get("id");
    const api = "/api/admin/chat?id=" + id;
    const details = async () => (await (await staff.request.get(api, { headers: adminHeader })).json());
    await expect.poll(() => smtpMessages.some(mail => emailText(mail).includes("section=chat&id=" + id)), { timeout: 9000 }).toBe(true);
    const other = await fetch(base + "/api/v1/chat?id=" + id);
    assert.deepEqual((await other.json()).messages, []);
    assert.match(other.headers.get("set-cookie"), /HttpOnly/i);

    const currentPage = "/arenda-yachty/azimut-62";
    const azimut = await (await customer.request.get("/api/v1/vessels/azimut-62")).json();
    assert.equal(azimut.capacity, 10);
    await visitor.goto(currentPage);
    await visitor.getByRole("button", { name: "Чат", exact: true }).click();
    await expect(dialog.getByText(first, { exact: true })).toBeVisible();
    const latest = "Нас теперь будет 25. У нас 12 января прогулка. Какое судно подойдёт и можно ли заказать сервировку?";
    await message(latest);
    await expect(admin.getByText(latest, { exact: true })).toBeVisible();
    await expect(draft).toBeHidden();
    await admin.getByRole("button", { name: "Вернуть ИИ" }).click();
    await expect(admin.getByText("Диалог ведёт ИИ")).toBeVisible();
    await expect(draft).toBeVisible();
    const selection = assertChatContext(provider, latest, prompt, 25, { path: currentPage, name: azimut.name, guests: azimut.capacity });
    const history = provider.calls.find(call => call.last === latest).messages;
    assert.ok(history.some(message => message.role === "user" && message.content === first));
    assert.equal(selection.details[0].path, "/arenda-teplohoda/odissey");
    assert.equal(selection.details[0].guests, 25);
    const pending = await details();
    assert.equal(pending.source, "/arenda-yachty/meridian-381");
    assert.ok(pending.draft.sendAt - pending.now > 3500 && pending.draft.sendAt - pending.now <= 7000);
    assert.equal(pending.messages.filter(item => item.role === "ai").length, 0);
    await expect(waiting).toBeVisible();
    await expect(dialog.getByText("Ответ по вопросу «" + latest + "».")).toBeVisible({ timeout: 12_000 });
    await expect(waiting).toHaveCount(0);
    await expect(dialog.locator('[data-author="ai"]')).toHaveText("Ответ по вопросу «" + latest + "».");
    await expect(dialog.locator(".visitor-chat__head p")).toHaveCount(0);
    const posted = await details();
    const answer = posted.messages.find(item => item.role === "ai");
    assert.ok(answer.at >= pending.draft.sendAt);
    assert.equal(posted.messages.filter(item => item.role === "ai").length, 1);

    await message("Проверка сбоя GigaChat");
    await expect(admin.getByText("ИИ не ответил. Вы можете ответить вручную.")).toBeVisible();
    await expect(dialog.getByText("Ответит менеджер")).toBeVisible();
    await expect(waiting).toHaveCount(0);

    const slow = "Медленный запрос о маршруте";
    await message(slow);
    await expect.poll(() => typeof provider.calls.find(call => call.last === slow)?.release).toBe("function");
    await expect(waiting).toBeVisible();
    await admin.getByRole("button", { name: "Перехватить диалог" }).click();
    await expect(admin.getByText("Диалог ведёт менеджер")).toBeVisible();
    await expect(waiting).toHaveCount(0);
    provider.calls.find(call => call.last === slow).release();

    const grant = await customer.request.post("/api/v1/chat?socket=1", { headers: { Origin: base } });
    assert.equal(grant.status(), 200);
    const { url, ticket } = await grant.json();
    const protocols = ["vipboat-chat", ticket];
    await assert.rejects(openSocket(url, ["vipboat-chat"], base), /403/);
    await assert.rejects(openSocket(url, protocols, "https://example.invalid"), /403/);
    const connections = await Promise.allSettled([openSocket(url, protocols, base), openSocket(url, protocols, base)]);
    const opened = connections.filter(result => result.status === "fulfilled");
    assert.equal(opened.length, 1);
    assert.match(connections.find(result => result.status === "rejected").reason.message, /403/);
    const socket = opened[0].value;
    const resend = { id: randomUUID(), body: "Когда вы ответите?", accepted: true, source: "/" };
    try {
      assert.equal((await command(socket, resend)).type, "ack");
      assert.equal((await command(socket, resend)).type, "ack");
    } finally { socket.close(); }
    await assert.rejects(openSocket(url, protocols, base), /403/);
    assert.equal((await details()).messages.filter(item => item.id === resend.id).length, 1);
    await expect(dialog.getByText(resend.body, { exact: true })).toBeVisible();

    const socketCounts = [clientTraffic.sockets.length, adminTraffic.sockets.length];
    await restart();
    await expect.poll(() => [clientTraffic.sockets.length > socketCounts[0], adminTraffic.sockets.length > socketCounts[1]],
      { timeout: 15_000 }).toEqual([true, true]);
    await expect(admin.getByText("Менеджер подберёт варианты для вашей группы.")).toBeVisible();
    await expect(admin.getByText("Диалог ведёт менеджер")).toBeVisible();
    assert.deepEqual((await details()).messages.filter(item => item.role === "ai").map(item => item.id), [answer.id]);
    await expect(dialog.getByText("Ответ по вопросу «" + latest + "».")).toBeVisible();
    const restored = "Можно ли забронировать прогулку на выходных?";
    await message(restored);
    await expect(admin.getByText(restored, { exact: true })).toBeVisible();

    assert.ok(clientTraffic.sent.some(frame => frame.input?.body === first));
    assert.ok(clientTraffic.received.some(frame => frame.type === "snapshot" && frame.snapshot.messages.some(item => item.id === answer.id)));
    assert.deepEqual(adminTraffic.sent.map(frame => frame.input?.action), ["cancel", "reply", "resume", "takeover"]);
    assert.ok(adminTraffic.received.some(frame => frame.snapshot?.draft?.stage === "review"));
    assert.deepEqual([...clientTraffic.httpCommands, ...adminTraffic.httpCommands], []);
  } finally { await browser.close(); }
}
