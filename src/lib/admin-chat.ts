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
  const panel = document.querySelector("[data-admin-chat]");
  if (!panel) return;
  const endpoint = "/api/admin/chat?" + (panel.dataset.dialog ? "id=" + panel.dataset.dialog : "page=" + panel.dataset.page);
  const api = new EventSource(endpoint + "&stream=1");
  const make = (name, value) => {
    const node = document.createElement(name);
    if (value) node.textContent = value;
    return node;
  };
  if (!panel.dataset.dialog) {
    const list = panel.querySelector("[data-chat-inbox]");
    const empty = panel.querySelector("[data-chat-empty]");
    const stamp = new Intl.DateTimeFormat("ru-RU", {dateStyle:"short", timeStyle:"short", timeZone:"Europe/Moscow"});
    api.onmessage = event => {
      const current = JSON.parse(event.data);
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
  api.onmessage = event => apply(JSON.parse(event.data));
  const timer = setInterval(tick, 120);
  window.addEventListener("pagehide", event => { if (!event.persisted) { clearInterval(timer); api.close(); } }, { once: true });
  function setBusy(value) {
    busy = value;
    [takeover, resume, cancel, submit].forEach(button => { button.disabled = value; });
  }
  async function send(input) {
    if (busy) return false;
    setBusy(true);
    error.textContent = "";
    try {
      const response = await fetch(endpoint, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(input) });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        error.textContent = result?.error || "Не удалось выполнить действие. Повторите попытку.";
        return false;
      }
      apply(result);
      return true;
    } catch { error.textContent = "Связь прервалась. Повторите действие."; return false; }
    finally { setBusy(false); }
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
        '<form method="post" class="edit" action="' + promptHref + '"><fieldset><legend>Консультант Vip Boat</legend>' +
        '<p>Опишите роль и правила ответа. Опубликованные суда, услуги и контакты добавляются автоматически.</p>' +
        '<input type="hidden" name="revision" value="' + current.revision +
        '"><label>Системный промпт<textarea name="text" rows="12" maxlength="6000" required>' +
        escape(current.text) + '</textarea></label></fieldset><div class="actions"><button type="submit">Сохранить промпт</button></div></form>',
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
        '"><div class="chat-controls"><div><p data-chat-mode>' + mode + '</p><a href="' + escape(chat.source) + '" target="_blank" rel="noopener">Страница начала диалога ↗</a></div>' +
        '<button type="button" class="secondary" data-chat-action="takeover"' + (chat.mode !== "ai" ? " hidden" : "") + '>Перехватить диалог</button>' +
        '<button type="button" class="secondary" data-chat-action="resume"' + (!chat.configured || chat.mode !== "manager" ? " hidden" : "") + '>Вернуть ИИ</button></div>' +
        '<ol class="chat-messages" data-chat-messages aria-label="Переписка" aria-live="polite">' + chat.messages.map(message).join("") + '</ol>' +
        '<section class="chat-draft" data-chat-draft data-id="' + (reviewing ? draft.id : "") + '"' + (reviewing ? "" : " hidden") +
        '><div><h2>Черновик ИИ</h2><time aria-label="До отправки">' + (reviewing ? Math.max(0, Math.ceil(((draft.sendAt ?? 0) - chat.now) / 1000)) + " с" : "") +
        '</time></div><p data-chat-draft-body>' + escape(draft?.body ?? "") + '</p><button class="secondary" type="button" data-chat-action="cancel">Отменить ответ</button></section>' +
        '<p class="error" data-chat-error role="alert"></p><form class="chat-reply" data-chat-reply><label>Ответ менеджера<textarea rows="3" maxlength="2000" required></textarea></label>' +
        '<button type="submit">Отправить</button></form></div>',
    };
  }
  const page = Math.max(1, Math.min(1000, Math.trunc(Number(params.get("page")) || 1)));
  const { chats, more } = await chatList((page - 1) * 40);
  return {
    title: "Чаты",
    body: tools + '<section class="sheet admin-chat" data-admin-chat data-page="' + page +
      '"><p data-chat-empty' + (chats.length ? " hidden" : "") + '>Здесь появятся сообщения из чата сайта.</p>' +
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
