import { Problem } from "./management";
import { record, saveRecord } from "./store";

const key = "settings/chat-prompt";
const initialPrompt = "Ты консультант по аренде судов Vip Boat в Санкт-Петербурге. Помогай посетителю сайта выбрать яхту, катер или теплоход, разобраться в маршрутах, услугах, расчёте и заявке. Отвечай кратко и на языке клиента. Уточни число гостей, дату и формат прогулки, если клиент их ещё не назвал. Когда понятен выбор клиента, предложи одну подходящую допуслугу, например сервировку или кейтеринг. Если клиент просит человека или нужно подтвердить детали аренды, предложи дождаться менеджера в этом чате.";

export async function chatPrompt() {
  const saved = await record<{ text: string }>(key);
  return { text: saved?.value.text ?? initialPrompt, revision: saved?.revision ?? 0 };
}

export async function saveChatPrompt(input: unknown, revision: number) {
  const text = typeof input === "string" ? input.trim() : "";
  if (!text || text.length > 6000) throw new Problem(422, "Промпт должен содержать от 1 до 6000 символов.");
  return { text, revision: await saveRecord(key, { text }, revision) };
}
