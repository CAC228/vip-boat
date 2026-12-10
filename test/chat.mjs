import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, devices, expect } from "@playwright/test";
import { assertChatContext } from "./fixtures/mock-gigachat.mjs";

function emailText(raw) {
  const [headers, ...body] = raw.split("\n\n");
  const text = body.join("\n\n");
  return /Content-Transfer-Encoding: base64/i.test(headers)
    ? Buffer.from(text, "base64").toString("utf8")
    : text.replace(/=\r?\n/g, "").replace(/=3D/g, "=");
}

export async function verifyChat({ base, password, provider, smtpMessages, restart }) {
  const anonymous = await fetch(base + "/api/admin/chat");
  assert.equal(anonymous.status, 401);
  const adminHeader = { Authorization: "Basic " + Buffer.from("admin:" + password).toString("base64") };
  const editor = await fetch(base + "/api/admin/chat?settings=1", { headers: adminHeader });
  assert.equal(editor.status, 200);
  const prompt = "Отвечай на вопросы о прогулках и подбирай подходящее судно.";
  const browser = await chromium.launch();
  const customer = await browser.newContext({ ...devices["Pixel 7"], baseURL: base, viewport: { width: 390, height: 844 } });
  const staff = await browser.newContext({ baseURL: base, httpCredentials: { username: "admin", password } });
  const visitor = await customer.newPage(), admin = await staff.newPage();
  const dialog = visitor.getByRole("dialog", { name: "Чат Vip Boat" });
  const input = dialog.getByRole("textbox", { name: "Сообщение" });
  const inbox = "/admin?section=chat";
  const setPrompt = async () => {
    await admin.goto(inbox);
    await admin.getByRole("link", { name: "Промпт ИИ" }).click();
    await admin.getByLabel("Системный промпт").fill(prompt);
    await admin.getByRole("button", { name: "Сохранить промпт" }).click();
    await expect(admin.getByText("Промпт сохранён.")).toBeVisible();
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
    const first = "Какие услуги есть на Meridian 381?";
    await message(first);
    await admin.getByRole("link", { name: first, exact: true }).click();
    const draft = admin.locator("[data-chat-draft]");
    await expect(draft.getByRole("heading", { name: "Черновик ИИ" })).toBeVisible();
    await expect(draft.locator("time")).toHaveText(/^[1-7] с$/);
    await expect(dialog.locator('[data-author="ai"]')).toHaveCount(0);
    assertChatContext(provider, first, prompt);
    await draft.getByRole("button", { name: "Отменить ответ" }).click();
    await expect(draft).toBeHidden();
    await expect(admin.getByText("Диалог ведёт менеджер")).toBeVisible();
    await admin.getByLabel("Ответ менеджера").fill("Менеджер подберёт варианты для вашей группы.");
    await admin.getByRole("button", { name: "Отправить", exact: true }).click();
    await expect(dialog.getByText("Менеджер подберёт варианты для вашей группы.")).toBeVisible();
    assert.equal((await customer.request.get("/api/v1/chat")).status(), 200);
    const id = new URL(admin.url()).searchParams.get("id");
    const api = "/api/admin/chat?id=" + id;
    const details = async () => (await (await staff.request.get(api, { headers: adminHeader })).json());
    await expect.poll(() => smtpMessages.some(mail => emailText(mail).includes("section=chat&id=" + id)), { timeout: 9000 }).toBe(true);
    const other = await fetch(base + "/api/v1/chat?id=" + id);
    assert.deepEqual((await other.json()).messages, []);
    assert.match(other.headers.get("set-cookie"), /HttpOnly/i);

    await admin.getByRole("button", { name: "Вернуть ИИ" }).click();
    const latest = "Подскажите, можно заказать сервировку?";
    await message(latest);
    await expect(draft).toBeVisible();
    const pending = await details();
    assert.ok(pending.draft.sendAt - pending.now > 3500 && pending.draft.sendAt - pending.now <= 7000);
    assert.equal(pending.messages.filter(item => item.role === "ai").length, 0);
    await expect(dialog.getByText("Ответ по вопросу «" + latest + "».")).toBeVisible({ timeout: 12_000 });
    const posted = await details();
    const answer = posted.messages.find(item => item.role === "ai");
    assert.ok(answer.at >= pending.draft.sendAt);
    assert.equal(posted.messages.filter(item => item.role === "ai").length, 1);

    const slow = "Медленный запрос о маршруте";
    await message(slow);
    await expect.poll(() => typeof provider.calls.find(call => call.last === slow)?.release).toBe("function");
    await admin.getByRole("button", { name: "Перехватить диалог" }).click();
    provider.calls.find(call => call.last === slow).release();
    await expect(admin.getByText("Диалог ведёт менеджер")).toBeVisible();
    const resend = { id: randomUUID(), body: "Когда вы ответите?", accepted: true, source: "/" };
    const repeated = await Promise.all([customer.request.post("/api/v1/chat", { data: resend }), customer.request.post("/api/v1/chat", { data: resend })]);
    assert.deepEqual(repeated.map(response => response.status()), [200, 200]);
    assert.equal((await details()).messages.filter(item => item.id === resend.id).length, 1);

    await restart();
    await admin.reload();
    await expect(admin.getByText("Менеджер подберёт варианты для вашей группы.")).toBeVisible();
    await expect(admin.getByText("Диалог ведёт менеджер")).toBeVisible();
    assert.deepEqual((await details()).messages.filter(item => item.role === "ai").map(item => item.id), [answer.id]);
    await visitor.reload();
    await visitor.getByRole("button", { name: "Чат", exact: true }).click();
    await expect(dialog.getByText("Ответ по вопросу «" + latest + "».")).toBeVisible();
  } finally { await browser.close(); }
}
