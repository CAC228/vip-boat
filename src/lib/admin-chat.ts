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
