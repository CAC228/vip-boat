"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { interfaceText, localized, type Language } from "@/data/locale";
import type { PublicChat } from "@/lib/chat-types";

const api = "/api/v1/chat";
type Pending = { requestId: string; timeout: number };
type ChatFrame =
  | { type: "snapshot"; snapshot: PublicChat }
  | { type: "ack"; requestId: string }
  | { type: "error"; requestId?: string; error: string };
const labels = {
  ru: { open: "Чат", title: "Чат Vip Boat", intro: "Поможем подобрать судно, маршрут и услуги для вашей прогулки.",
    consent: "Я согласен на обработку данных и ознакомился с политикой конфиденциальности.",
    privacy: "Политика", data: "Согласие", text: "Сообщение", placeholder: "Напишите ваш вопрос", send: "Отправить", sending: "Отправляем…",
    connecting: "Подключаем чат…", error: "Не удалось связаться с чатом. Попробуйте ещё раз.", retry: "Повторить",
    waiting: "Ожидание ответа", status: { new: "Подбор аренды", manager: "Ответит менеджер" },
    role: { visitor: "Вы", manager: "Менеджер" } },
  en: { open: "Chat", title: "Vip Boat chat", intro: "We can help you choose a vessel, route and extras for your charter.",
    consent: "I consent to data processing and have read the privacy policy.",
    privacy: "Privacy policy", data: "Consent", text: "Message", placeholder: "Write your question", send: "Send", sending: "Sending…",
    connecting: "Connecting…", error: "Chat is unavailable. Please try again.", retry: "Retry",
    waiting: "Waiting for a reply", status: { new: "Charter enquiries", manager: "A manager will reply" },
    role: { visitor: "You", manager: "Manager" } },
  zh: { open: "咨询", title: "Vip Boat 在线咨询", intro: "我们可以帮您选择船只、路线和租船服务。",
    consent: "我同意处理个人数据并已阅读隐私政策。",
    privacy: "隐私政策", data: "数据同意", text: "消息", placeholder: "请输入您的问题", send: "发送", sending: "发送中…",
    connecting: "正在连接…", error: "暂时无法连接，请重试。", retry: "重试",
    waiting: "等待回复", status: { new: "租船咨询", manager: "工作人员将回复" },
    role: { visitor: "您", manager: "工作人员" } },
};

export function VisitorChat({ language }: { language: Language }) {
  const panel = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const thread = useRef<HTMLOListElement>(null);
  const key = useRef<{ id: string; body: string } | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const pending = useRef<Pending | null>(null);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [conversation, setConversation] = useState<PublicChat | null>(null);
  const [connected, setConnected] = useState(false);
  const [body, setBody] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const copy = labels[language];

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let retry: number | undefined;
    let delay = 400;
    let linked: WebSocket | undefined;
    let handshake: number | undefined;
    setConnected(false);

    function clearPending() {
      window.clearTimeout(pending.current?.timeout);
      pending.current = null;
      setSending(false);
    }
    function sent() {
      const current = key.current;
      if (current) setBody(previous => previous.trim() === current.body ? "" : previous);
      key.current = null;
      clearPending();
      setError("");
    }

    function reconnect() {
      if (controller.signal.aborted) return;
      setConnected(false);
      clearPending();
      setError(copy.error);
      retry = window.setTimeout(connect, delay);
      delay = Math.min(delay * 2, 5000);
    }

    async function connect() {
      try {
        const response = await fetch(api + "?socket=1", { method: "POST", signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const grant = await response.json() as { url: string; ticket: string };
        if (controller.signal.aborted) return;
        const ws = new WebSocket(grant.url, ["vipboat-chat", grant.ticket]);
        linked = ws;
        handshake = window.setTimeout(() => ws.close(), 8000);
        ws.onmessage = event => {
          if (controller.signal.aborted || ws !== linked) return;
          let frame: ChatFrame;
          try { frame = JSON.parse(event.data); } catch { ws.close(); return; }
          if (frame.type === "snapshot") {
            window.clearTimeout(handshake);
            const first = socket.current !== ws;
            socket.current = ws;
            delay = 400;
            setConnected(true);
            if (first) setError("");
            setConversation(previous => first || !previous || frame.snapshot.revision >= previous.revision ? frame.snapshot : previous);
            const id = key.current?.id;
            if (id && frame.snapshot.messages.some(message => message.id === id)) sent();
            return;
          }
          if (frame.requestId !== pending.current?.requestId) return;
          if (frame.type === "ack") sent();
          else if (frame.type === "error") {
            clearPending();
            setError(language === "ru" ? frame.error : copy.error);
          }
        };
        ws.onclose = () => {
          window.clearTimeout(handshake);
          if (socket.current === ws) socket.current = null;
          reconnect();
        };
        ws.onerror = () => ws.close();
      } catch { reconnect(); }
    }
    void connect();
    return () => {
      controller.abort();
      window.clearTimeout(handshake);
      window.clearTimeout(retry);
      if (socket.current === linked) socket.current = null;
      clearPending();
      linked?.close();
    };
  }, [open, attempt, copy.error, language]);

  const status = !connected || !conversation ? copy.connecting
    : conversation.status === "new" || conversation.status === "manager" ? copy.status[conversation.status] : null;
  const waiting = connected && conversation?.status === "working";
  const last = conversation?.messages.at(-1)?.id;
  useEffect(() => {
    const list = thread.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [last, open, waiting]);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    const ws = socket.current;
    if (!conversation || !text || pending.current || ws?.readyState !== WebSocket.OPEN) return;
    if (key.current?.body !== text) key.current = { id: crypto.randomUUID(), body: text };
    try {
      const requestId = crypto.randomUUID();
      ws.send(JSON.stringify({ requestId, input: { ...key.current, accepted, source: location.pathname } }));
      pending.current = { requestId, timeout: window.setTimeout(() => ws.close(), 8000) };
      setSending(true);
      setError("");
    } catch { ws.close(); }
  }

  return <>
    <button className="visitor-chat-launcher" type="button" ref={launcher} aria-label={copy.open} aria-haspopup="dialog" aria-controls="visitor-chat" aria-expanded={open}
      onClick={() => { setError(""); setOpen(true); panel.current?.show(); }}>
      <span className="visitor-chat-icon" aria-hidden="true" /><span className="visitor-chat-label">{copy.open}</span>
    </button>
    <dialog className="visitor-chat" id="visitor-chat" ref={panel} aria-labelledby="visitor-chat-title"
      onKeyDown={event => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing || event.defaultPrevented) return;
        event.preventDefault();
        event.currentTarget.close();
      }}
      onClose={() => { setOpen(false); launcher.current?.focus({ preventScroll: true }); }}>
      <header className="visitor-chat__head flex items-center justify-between gap-3 bg-[#153f48] px-[17px] py-[15px] text-white">
        <div><h2 id="visitor-chat-title">{copy.title}</h2>
          {status && <p aria-live="polite">{status}</p>}</div>
        <button className="dialog-close" type="button" aria-label={interfaceText[language].close} onClick={() => panel.current?.close()} />
      </header>
      {conversation?.messages.length ? <ol className="visitor-chat__messages grid content-start gap-2.5" ref={thread} aria-live="polite" aria-relevant="additions">
        {conversation.messages.map(message => <li key={message.id} data-author={message.role}>
          {message.role !== "ai" && <strong>{copy.role[message.role]}</strong>}
          <p>{message.body}</p></li>)}
        {waiting && <li className="visitor-chat__waiting flex min-h-9 items-center gap-1" aria-label={copy.waiting}><span /><span /><span /></li>}
      </ol> : <p className="visitor-chat__intro">{copy.intro}</p>}
      <form className="visitor-chat__form grid gap-2 border-t border-t-[#d5dfd9] bg-white p-3" onSubmit={send}>
        {conversation?.status === "new" && <div className="visitor-chat__privacy">
          <label><input type="checkbox" checked={accepted} required onChange={event => setAccepted(event.target.checked)} />{copy.consent}</label>
          <a href={localized(language, "/privacy-policy")} target="_blank" rel="noopener">{copy.privacy}</a>
          <a href={localized(language, "/data-consent")} target="_blank" rel="noopener">{copy.data}</a>
        </div>}
        {error && <p className="visitor-chat__error bg-[#fcf1ec] p-1.5 text-[13px] text-[#822c22]" role="alert">{error} {!connected && <button type="button"
          onClick={() => { setError(""); setAttempt(value => value + 1); }}>{copy.retry}</button>}</p>}
        <label className="visually-hidden" htmlFor="visitor-chat-message">{copy.text}</label>
        <textarea id="visitor-chat-message" rows={2} placeholder={copy.placeholder} value={body} onChange={event => setBody(event.target.value)}
          maxLength={2000} required />
        <button className="btn btn--solid" type="submit" disabled={!connected || sending || !body.trim()}>{sending ? copy.sending : copy.send}</button>
      </form>
    </dialog>
  </>;
}
