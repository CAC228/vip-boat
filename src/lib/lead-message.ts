import type { Lead } from "./admin-schema";
import { rub } from "./img.ts";

type StoredEstimate = {
  vessel?: unknown; date?: unknown; start?: unknown; duration?: unknown; guests?: unknown;
  options?: unknown; total?: unknown;
};

const ownerFields: [string, string][] = [
  ["boat", "Судно"], ["type", "Тип"], ["capacity", "Вместимость"], ["pier", "Причал"], ["rate", "Ставка"], ["photos", "Фото"],
];

function text(value: unknown, limit = 300) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const line = String(value).replace(/\s+/g, " ").trim();
  return line.length > limit ? line.slice(0, limit - 1) + "…" : line;
}

function estimate(value: string | undefined) {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value) as StoredEstimate;
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch { return undefined; }
}

function date(value: unknown) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value));
  return match ? match[3] + "." + match[2] + "." + match[1] : text(value);
}

export function leadSubject(lead: Lead) {
  return lead.boat ? "Vip Boat · Заявка судовладельца" : "Vip Boat · Заявка на аренду";
}

export function leadMessage(lead: Lead, adminUrl: string) {
  const lines = [leadSubject(lead), ""];
  const add = (label: string, value: unknown, limit?: number) => {
    const line = text(value, limit);
    if (line) lines.push(label + ": " + line);
  };
  add("Имя", lead.name);
  add("Контакт", lead.contact);
  if (lead.boat) for (const [key, label] of ownerFields) add(label, lead.boat[key]);
  const quote = estimate(lead.estimate);
  if (quote) {
    add("Судно", quote.vessel);
    const when = [date(quote.date), text(quote.start), text(quote.duration)].filter(Boolean).join(", ");
    add("Когда", when);
    add("Гостей", quote.guests);
    if (Array.isArray(quote.options)) add("Опции", quote.options.map(option => text(option, 80)).filter(Boolean).join(", "));
    if (typeof quote.total === "number") add("Сумма по калькулятору", rub(quote.total));
  }
  add("Комментарий", lead.message, 1000);
  if (lead.campaign) add("Источник", Object.entries(lead.campaign).map(([key, value]) => key + "=" + value).join(", "));
  if (lead.language && lead.language !== "ru") add("Язык сайта", lead.language);
  lines.push("", "Открыть в панели: " + adminUrl);
  return lines.join("\n").slice(0, 3900);
}
