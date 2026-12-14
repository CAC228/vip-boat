import { escape } from "./admin-layout";
import { aiConfigured } from "./gigachat";
import { adminChat, chatList, uuid } from "./chat-store";
import { chatPrompt, saveChatPrompt } from "./chat-settings";
import { version, Problem } from "./management";
import { readUrlEncoded } from "./urlencoded";

const href = "/admin?section=chat";
const promptHref = href + "&prompt=1";
const names = { visitor: "Посетитель", ai: "ИИ-консультант", manager: "Менеджер" };
const time = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });

export const adminChatScript = String.raw`
(() => {
  const prompt = document.querySelector("[data-chat-prompt]");
  if (prompt) {
    const text = prompt.querySelector("textarea");
    const revision = prompt.elements.namedItem("revision");
    const submit = prompt.querySelector("button");
    const error = prompt.querySelector("[data-chat-prompt-error]");
    prompt.addEventListener("submit", async event => {
      event.preventDefault();
      if (submit.disabled) return;
      error.hidden = true;
      submit.disabled = true;
      text.readOnly = true;
      const fallback = "Не удалось сохранить промпт. Повторите попытку.";
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const endpoint = "/api/admin/chat?settings=1";
        const grant = await fetch(endpoint + "&ticket=1", { method:"POST", signal:controller.signal, cache:"no-store" });
        if (grant.ok) {
          const { ticket } = await grant.json();
          const response = await fetch(endpoint, {
            method: "POST",
            credentials: "omit",
            signal: controller.signal,
            headers: { "Content-Type": "application/json", "If-Match": '"' + revision.value + '"', "X-Chat-Prompt-Ticket": ticket },
            body: JSON.stringify({ text: text.value }),
          });
          if (response.ok) {
            location.replace(prompt.action + "&saved=1");
            return;
          }
          error.textContent = (await response.json().catch(() => null))?.error || fallback;
        } else {
          error.textContent = (await grant.json().catch(() => null))?.error || fallback;
        }
      } catch {
        error.textContent = fallback;
      } finally { clearTimeout(timeout); }
      error.hidden = false;
      submit.disabled = false;
      text.readOnly = false;
      text.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return;
  }
  const panel = document.querySelector("[data-admin-chat]");
  if (!panel) return;
  const endpoint = "/api/admin/chat?" + (panel.dataset.dialog ? "id=" + panel.dataset.dialog : "page=" + panel.dataset.page);
  const badge = panel.querySelector("[data-chat-connection]");
  let socket, request, retry, handshake, pending, receiver, controls;
  let ready = false, active = true, delay = 400;

  function status(connected, message = "") {
    ready = connected;
    badge.textContent = message;
    controls?.();
  }
  function finish(frame) {
    if (!pending) return;
    const current = pending;
    pending = undefined;
    clearTimeout(current.timeout);
    current.resolve(frame);
  }
  function reconnect() {
    if (!active) return;
    status(false, "Переподключаем чат…");
    finish({ type: "error", error: "Связь прервалась. Повторите действие." });
    retry = setTimeout(connect, delay);
    delay = Math.min(delay * 2, 5000);
  }
  async function connect() {
    const controller = new AbortController();
    request = controller;
    try {
      const response = await fetch(endpoint + "&socket=1", { method:"POST", signal:controller.signal, cache:"no-store" });
      if (controller.signal.aborted) return;
      if ([401,403,404].includes(response.status)) {
        status(false, "Чат недоступен. Обновите страницу для повторного входа.");
        return;
      }
      if (!response.ok) throw Error();
      const grant = await response.json();
      if (controller.signal.aborted) return;
      const ws = new WebSocket(grant.url, ["vipboat-chat", grant.ticket]);
      socket = ws;
      handshake = setTimeout(() => ws.close(), 8000);
      ws.onmessage = event => {
        if (socket !== ws) return;
        let frame;
        try { frame = JSON.parse(event.data); } catch { ws.close(); return; }
        if (frame.type === "snapshot") {
          clearTimeout(handshake);
          delay = 400;
          receiver(frame.snapshot);
          if (!ready) status(true);
        } else if (pending && frame.requestId === pending.id) finish(frame);
      };
      ws.onclose = () => {
        if (socket !== ws) return;
        clearTimeout(handshake);
        socket = undefined;
        reconnect();
      };
      ws.onerror = () => ws.close();
    } catch { if (!controller.signal.aborted) reconnect(); }
  }
  window.addEventListener("pagehide", () => {
    active = false;
    request?.abort();
    clearTimeout(retry);
    clearTimeout(handshake);
    status(false);
    finish({ type:"error", error:"Связь прервалась. Повторите действие." });
    socket?.close();
    socket = undefined;
  });
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    active = true;
    status(false, "Подключаем чат…");
    void connect();
  });
  const make = (name, value) => {
    const node = document.createElement(name);
    if (value) node.textContent = value;
    return node;
  };
  if (!panel.dataset.dialog) {
    const list = panel.querySelector("[data-chat-inbox]");
    const empty = panel.querySelector("[data-chat-empty]");
    const stamp = new Intl.DateTimeFormat("ru-RU", {dateStyle:"short", timeStyle:"short", timeZone:"Europe/Moscow"});
    receiver = current => {
      const focus = document.activeElement?.getAttribute("href");
      list.replaceChildren(...current.chats.map(chat => {
        const row = make("li");
        const link = make("a", chat.summary);
        link.href = "/admin?section=chat&id=" + chat.id;
        row.append(link, make("small", stamp.format(chat.updated) + " · " +
          (chat.stage === "review" ? "Черновик ИИ" : chat.mode === "ai" ? "ИИ" : "Менеджер")));
        return row;
      }));
      if (focus?.startsWith("/admin?section=chat&id=")) [...list.querySelectorAll("a")].find(link => link.getAttribute("href") === focus)?.focus({ preventScroll: true });
      empty.hidden = current.chats.length !== 0;
      panel.querySelector("[data-chat-next]").hidden = !current.more;
    };
    void connect();
    return;
  }
  const thread = panel.querySelector("[data-chat-messages]");
  const mode = panel.querySelector("[data-chat-mode]");
  const review = panel.querySelector("[data-chat-draft]");
  const clock = review.querySelector("time");
  const takeover = panel.querySelector("[data-chat-action=takeover]");
  const resume = panel.querySelector("[data-chat-action=resume]");
  const cancel = review.querySelector("button");
  const form = panel.querySelector("[data-chat-reply]");
  const field = form.querySelector("textarea");
  const submit = form.querySelector("button");
  const error = panel.querySelector("[data-chat-error]");
  const names = { visitor:"Посетитель", ai:"ИИ-консультант", manager:"Менеджер" };
  let busy = false, snapshot, latest, ticket, deadline = 0, clockDelta = 0;
  let revision = Number(panel.dataset.revision);
  thread.scrollTop = thread.scrollHeight;
  function tick() {
    if (!deadline) return;
    const left = Math.max(0, Math.ceil((deadline - Date.now() - clockDelta) / 1000));
    const text = left ? left + " с" : "Отправляем…";
    if (clock.textContent !== text) clock.textContent = text;
  }
  function apply(next) {
    if (revision > next.revision) return;
    revision = next.revision;
    snapshot = next;
    const last = next.messages.at(-1)?.id;
    if (last !== latest) {
      latest = last;
      const bottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 75;
      thread.replaceChildren(...next.messages.map(message => {
        const row = make("li");
        row.dataset.role = message.role;
        row.append(make("strong", names[message.role]), make("p", message.body));
        return row;
      }));
      if (bottom) thread.scrollTop = thread.scrollHeight;
    }
    const draft = next.draft;
    const pending = draft?.stage === "review";
    deadline = pending ? draft.sendAt : 0;
    clockDelta = next.now - Date.now();
    mode.textContent = next.mode === "manager" ? "Диалог ведёт менеджер" :
      draft?.stage === "failed" ? "ИИ не ответил. Вы можете ответить вручную." :
      draft?.stage === "queued" || draft?.stage === "generating" ? "ИИ готовит черновик…" : "Диалог ведёт ИИ";
    review.hidden = !pending;
    review.querySelector("[data-chat-draft-body]").textContent = pending ? draft.body : "";
    takeover.hidden = next.mode !== "ai";
    resume.hidden = next.mode !== "manager" || !next.configured;
    tick();
  }
  receiver = apply;
  setInterval(tick, 120);
  controls = () => {
    [takeover, resume, cancel, submit].forEach(button => { button.disabled = busy || !ready; });
  };
  controls();
  void connect();

  async function send(input) {
    const ws = socket;
    if (busy || !ready || ws?.readyState !== WebSocket.OPEN) return false;
    busy = true;
    controls();
    error.textContent = "";
    try {
      const id = crypto.randomUUID();
      const frame = await new Promise(resolve => {
        ws.send(JSON.stringify({ requestId: id, input }));
        pending = { id, resolve, timeout: setTimeout(() => ws.close(), 8000) };
      });
      if (frame.type !== "ack") {
        error.textContent = frame.error || "Не удалось выполнить действие. Повторите попытку.";
        return false;
      }
      return true;
    } catch { error.textContent = "Связь прервалась. Повторите действие."; return false; }
    finally { busy = false; controls(); }
  }
  panel.addEventListener("click", event => {
    const button = event.target.closest("[data-chat-action]");
    if (!button) return;
    const action = button.dataset.chatAction;
    const draftId = action === "cancel" ? snapshot?.draft?.id || review.dataset.id : undefined;
    if (action === "cancel" && !draftId) return;
    void send({ action, draftId });
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const body = field.value.trim();
    if (!body) return;
    if (ticket?.body !== body) ticket = { id: crypto.randomUUID(), body };
    if (await send({ action:"reply", ...ticket })) {
      if (field.value.trim() === body) field.value = "";
      ticket = undefined;
      thread.scrollTop = thread.scrollHeight;
      field.focus();
    }
  });
})();
`;

export async function chatPanel(params: URLSearchParams, issue = "") {
  const tools = '<div class="record-links"><a href="' + href + '">Все диалоги</a><a href="' + promptHref + '">Промпт ИИ</a></div>';
  if (params.get("prompt") === "1") {
    const current = await chatPrompt();
    return {
      title: "Промпт ИИ",
      body: tools + (issue ? '<p class="error" role="alert">' + escape(issue) + "</p>" :
        params.has("saved") ? '<p class="saved" role="status">Промпт сохранён.</p>' : "") +
        (aiConfigured() ? '<p>GigaChat подключён.</p>' : '<p>GigaChat пока не подключён. Сообщения получает менеджер.</p>') +
        '<form method="post" class="edit" data-chat-prompt action="' + promptHref + '"><fieldset><legend>Консультант Vip Boat</legend>' +
        '<p>Опишите роль и правила ответа. Опубликованные суда, услуги и контакты добавляются автоматически.</p>' +
        '<input type="hidden" name="revision" value="' + current.revision +
        '"><label>Системный промпт<textarea name="text" rows="12" maxlength="6000" required>' +
        escape(current.text) + '</textarea></label></fieldset><p class="error" data-chat-prompt-error role="alert" hidden></p>' +
        '<div class="actions"><button type="submit">Сохранить промпт</button></div></form>',
    };
  }
  const id = params.get("id");
  if (id) {
    if (!uuid.test(id)) throw new Problem(404, "Диалог не найден.");
    const chat = await adminChat(id);
    const draft = chat.draft;
    const reviewing = draft?.stage === "review";
    const mode = chat.mode === "manager" ? "Диалог ведёт менеджер" : "Диалог ведёт ИИ";
    const message = (item: typeof chat.messages[number]) => '<li data-role="' + item.role + '"><strong>' + names[item.role] +
      '</strong><p>' + escape(item.body) + '</p></li>';
    return {
      title: "Диалог с посетителем",
      body: tools + '<div class="sheet admin-chat" data-admin-chat data-dialog="' + id + '" data-revision="' + chat.revision +
        '"><p data-chat-connection role="status">Подключаем чат…</p><div class="chat-controls flex items-center flex-wrap justify-between gap-2.5 pb-3"><div><p data-chat-mode>' +
        mode + '</p><a href="' + escape(chat.source) + '" target="_blank" rel="noopener">Страница начала диалога ↗</a></div>' +
        '<button type="button" class="secondary" data-chat-action="takeover" disabled' + (chat.mode !== "ai" ? " hidden" : "") + '>Перехватить диалог</button>' +
        '<button type="button" class="secondary" data-chat-action="resume" disabled' + (!chat.configured || chat.mode !== "manager" ? " hidden" : "") + '>Вернуть ИИ</button></div>' +
        '<ol class="chat-messages min-h-[75px] overflow-auto overscroll-contain p-2.5 bg-paper" data-chat-messages aria-label="Переписка" aria-live="polite">' + chat.messages.map(message).join("") + '</ol>' +
        '<section class="chat-draft mt-3 mb-0 mx-0 p-3 bg-[#f2efe1] border border-[#ddd6b8]" data-chat-draft data-id="' + (reviewing ? draft.id : "") + '"' + (reviewing ? "" : " hidden") +
        '><div><h2>Черновик ИИ</h2><time aria-label="До отправки">' + (reviewing ? Math.max(0, Math.ceil(((draft.sendAt ?? 0) - chat.now) / 1000)) + " с" : "") +
        '</time></div><p data-chat-draft-body>' + escape(draft?.body ?? "") + '</p><button class="secondary" type="button" data-chat-action="cancel" disabled>Отменить ответ</button></section>' +
        '<p class="error" data-chat-error role="alert"></p><form class="chat-reply grid gap-2 mt-3" data-chat-reply><label>Ответ менеджера<textarea rows="3" maxlength="2000" required></textarea></label>' +
        '<button type="submit" disabled>Отправить</button></form></div>',
    };
  }
  const page = Math.max(1, Math.min(1000, Math.trunc(Number(params.get("page")) || 1)));
  const { chats, more } = await chatList((page - 1) * 40);
  return {
    title: "Чаты",
    body: tools + '<section class="sheet admin-chat" data-admin-chat data-page="' + page +
      '"><p data-chat-connection role="status">Подключаем чат…</p><p data-chat-empty' + (chats.length ? " hidden" : "") + '>Здесь появятся сообщения из чата сайта.</p>' +
      '<ol class="chat-inbox" data-chat-inbox>' + chats.map(chat =>
        '<li><a href="' + href + '&amp;id=' + chat.id + '">' + escape(chat.summary) + '</a><small>' +
        time.format(chat.updated) + " · " + (chat.stage === "review" ? "Черновик ИИ" : chat.mode === "ai" ? "ИИ" : "Менеджер") + '</small></li>',
      ).join("") + '</ol><nav class="pager" aria-label="Страницы диалогов">' +
      (page > 1 ? '<a href="' + href + '&amp;page=' + (page - 1) + '">← Назад</a>' : "") +
      '<a data-chat-next href="' + href + '&amp;page=' + (page + 1) + '"' + (more ? "" : " hidden") + '>Дальше →</a></nav></section>',
  };
}

export async function submitChatPrompt(request: Request) {
  const form = await readUrlEncoded(request, 32 * 1024);
  if (!form) throw new Problem(400, "Проверьте форму промпта.");
  await saveChatPrompt(form.get("text"), version(form.get("revision")));
  return promptHref + "&saved=1";
}
