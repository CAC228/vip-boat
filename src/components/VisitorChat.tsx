"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { interfaceText, localized, type Language } from "@/data/locale";
import type { PublicChat } from "@/lib/chat-types";

const api = "/api/v1/chat";
const labels = {
  ru: { open: "Чат", title: "Чат Vip Boat", intro: "Поможем подобрать судно, маршрут и услуги для вашей прогулки.",
    disclosure: "В чате может отвечать ИИ. Менеджер видит переписку.", consent: "Я согласен на обработку данных и ознакомился с политикой конфиденциальности.",
    privacy: "Политика", data: "Согласие", text: "Сообщение", placeholder: "Напишите ваш вопрос", send: "Отправить", sending: "Отправляем…",
    connecting: "Подключаем чат…", error: "Не удалось связаться с чатом. Попробуйте ещё раз.", retry: "Повторить",
    status: { new: "Подбор аренды", ai: "ИИ-консультант", working: "ИИ готовит ответ…", manager: "Ответит менеджер" },
    role: { visitor: "Вы", ai: "ИИ-консультант", manager: "Менеджер" } },
  en: { open: "Chat", title: "Vip Boat chat", intro: "We can help you choose a vessel, route and extras for your charter.",
    disclosure: "AI can reply in this chat. Our team can see the conversation.", consent: "I consent to data processing and have read the privacy policy.",
    privacy: "Privacy policy", data: "Consent", text: "Message", placeholder: "Write your question", send: "Send", sending: "Sending…",
    connecting: "Connecting…", error: "Chat is unavailable. Please try again.", retry: "Retry",
    status: { new: "Charter enquiries", ai: "AI assistant", working: "The assistant is preparing a reply…", manager: "A manager will reply" },
    role: { visitor: "You", ai: "AI assistant", manager: "Manager" } },
  zh: { open: "咨询", title: "Vip Boat 在线咨询", intro: "我们可以帮您选择船只、路线和租船服务。",
    disclosure: "聊天中可能有 AI 回复。工作人员可以查看对话。", consent: "我同意处理个人数据并已阅读隐私政策。",
    privacy: "隐私政策", data: "数据同意", text: "消息", placeholder: "请输入您的问题", send: "发送", sending: "发送中…",
    connecting: "正在连接…", error: "暂时无法连接，请重试。", retry: "重试",
    status: { new: "租船咨询", ai: "AI 顾问", working: "AI 正在准备回复…", manager: "工作人员将回复" },
    role: { visitor: "您", ai: "AI 顾问", manager: "工作人员" } },
};

export function VisitorChat({ language }: { language: Language }) {
  const panel = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const thread = useRef<HTMLOListElement>(null);
  const key = useRef<{ id: string; body: string } | null>(null);
  const request = useRef(false);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [conversation, setConversation] = useState<PublicChat | null>(null);
  const [body, setBody] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const copy = labels[language];

  useEffect(() => {
    if (!open) return;
    let feed: EventSource | undefined;
    const controller = new AbortController();
    function receive(next: PublicChat) {
      if (!controller.signal.aborted) setConversation(previous => !previous || next.revision >= previous.revision ? next : previous);
    }
    void (async () => {
      try {
        const response = await fetch(api, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        receive(await response.json());
        if (controller.signal.aborted) return;
        feed = new EventSource(api + "?stream=1");
        feed.onmessage = event => receive(JSON.parse(event.data));
        feed.onerror = () => {
          void fetch(api, { signal: controller.signal, cache: "no-store" })
            .then(response => response.ok ? response.json().then(receive) : undefined).catch(() => {});
        };
      } catch {
        if (!controller.signal.aborted) setError(copy.error);
      }
    })();
    return () => { controller.abort(); feed?.close(); };
  }, [open, attempt, copy.error]);

  const last = conversation?.messages.at(-1)?.id;
  useEffect(() => {
    const list = thread.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [last, open]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!conversation || !text || request.current) return;
    if (key.current?.body !== text) key.current = { id: crypto.randomUUID(), body: text };
    request.current = true;
    setSending(true);
    setError("");
    try {
      const response = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...key.current, accepted, source: location.pathname }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        setError((language === "ru" && result?.error) || copy.error);
        if (response.status === 401) {
          setConversation(null);
          setAttempt(value => value + 1);
        }
        return;
      }
      setConversation(previous => !previous || result.revision >= previous.revision ? result : previous);
      setBody(previous => previous.trim() === text ? "" : previous);
      key.current = null;
    } catch { setError(copy.error); }
    finally { request.current = false; setSending(false); }
  }

  return <>
    <button className="visitor-chat-launcher" type="button" ref={launcher} aria-haspopup="dialog" aria-controls="visitor-chat"
      onClick={() => { setError(""); setOpen(true); panel.current?.showModal(); }}>
      <span className="visitor-chat-icon" aria-hidden="true" />{copy.open}
    </button>
    <dialog className="visitor-chat" id="visitor-chat" ref={panel} aria-labelledby="visitor-chat-title"
      onClose={() => { setOpen(false); launcher.current?.focus({ preventScroll: true }); }}>
      <header className="visitor-chat__head">
        <div><h2 id="visitor-chat-title">{copy.title}</h2><p aria-live="polite">
          {conversation ? copy.status[conversation.status] : copy.connecting}</p></div>
        <button type="button" aria-label={interfaceText[language].close} onClick={() => panel.current?.close()}>×</button>
      </header>
      {conversation?.messages.length ? <ol className="visitor-chat__messages" ref={thread} aria-live="polite" aria-relevant="additions">
        {conversation.messages.map(message => <li key={message.id} data-author={message.role}><strong>{copy.role[message.role]}</strong>
          <p>{message.body}</p></li>)}
      </ol> : <div className="visitor-chat__intro"><p>{copy.intro}</p><p>{copy.disclosure}</p></div>}
      <form className="visitor-chat__form" onSubmit={send}>
        {conversation?.status === "new" && <div className="visitor-chat__privacy">
          <label><input type="checkbox" checked={accepted} required onChange={event => setAccepted(event.target.checked)} />{copy.consent}</label>
          <a href={localized(language, "/privacy-policy")} target="_blank" rel="noopener">{copy.privacy}</a>
          <a href={localized(language, "/data-consent")} target="_blank" rel="noopener">{copy.data}</a>
        </div>}
        {error && <p className="visitor-chat__error" role="alert">{error} {!conversation && <button type="button"
          onClick={() => { setError(""); setAttempt(value => value + 1); }}>{copy.retry}</button>}</p>}
        <label className="visually-hidden" htmlFor="visitor-chat-message">{copy.text}</label>
        <textarea id="visitor-chat-message" rows={2} placeholder={copy.placeholder} value={body} onChange={event => setBody(event.target.value)}
          maxLength={2000} required />
        <button className="btn btn--solid" type="submit" disabled={!conversation || sending || !body.trim()}>{sending ? copy.sending : copy.send}</button>
      </form>
    </dialog>
  </>;
}
