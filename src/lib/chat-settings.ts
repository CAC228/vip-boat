import { Problem } from "./management";
import { record, saveRecord } from "./store";

const key = "settings/chat-prompt";
const initialPrompt = "Ты консультант Vip Boat. Помогай выбирать яхты, катера и теплоходы в Санкт-Петербурге. Отвечай кратко, на языке клиента и по делу. При подборе уточни число гостей, дату и формат прогулки. Уместно предложи сопровождение, например подходящий маршрут, кейтеринг или услугу выбранной категории. Если клиент просит связаться с человеком или данных недостаточно, предложи дождаться менеджера в этом чате.";

export async function chatPrompt() {
  const saved = await record<{ text: string }>(key);
  return { text: saved?.value.text ?? initialPrompt, revision: saved?.revision ?? 0 };
}

export async function saveChatPrompt(input: unknown, revision: number) {
  const text = typeof input === "string" ? input.trim() : "";
  if (!text || text.length > 6000) throw new Problem(422, "Промпт должен содержать от 1 до 6000 символов.");
  return { text, revision: await saveRecord(key, { text }, revision) };
}
