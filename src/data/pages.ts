import type { Language } from "./locale";
import { vesselDescription, type RentalVessel } from "./rental";

export const supplementary = {
  "prodazha-yacht": { title: "Продажа яхт", description: "Подбор яхты, организация осмотра и сопровождение сделки." },
  "fotosessiya-na-yachte": { title: "Фотосессия на яхте", description: "Прогулка с фотографом по Неве и каналам или выход в Финский залив." },
  news: { title: "Новости", description: "Новости навигации, события на воде и рекомендации для прогулок." },
  sudovladeltsam: { title: "Судовладельцам", description: "Предложите судно для размещения в каталоге Vip Boat." },
};

export const internationalHome = {
  en: { title: "Yacht and boat hire", description: "Choose a yacht, motorboat or event boat for a private charter in St Petersburg." },
  zh: { title: "游艇与船只租赁", description: "在圣彼得堡租赁游艇、快艇或游船，开启专属水上之旅。" },
};

const vesselTypes = {
  "arenda-yachty": { en: "yacht", zh: "游艇" },
  "arenda-catera": { en: "motorboat", zh: "快艇" },
  "arenda-teplohoda": { en: "riverboat", zh: "游船" },
  "arenda-parusnyh-yacht": { en: "sailing yacht", zh: "帆船" },
};

export function localText(value: string | undefined) {
  return value?.trim() ? value : undefined;
}

export function vesselName(vessel: Pick<RentalVessel, "name" | "section" | "en" | "zh">, language: Language) {
  if (language === "ru") return vessel.name;
  const own = localText(vessel[language]?.name);
  if (own) return own;
  const model = vessel.name.match(/^(?:аренда\s+)?(?:парусн(?:ая|ой)\s+яхт[аы]|яхт[аы]|катера?|теплохода?)\s+(.+)$/iu);
  return model ? `${model[1].trim()} ${vesselTypes[vessel.section][language]}` : vessel.name;
}

export function boatSummary(vessel: RentalVessel, language: Language) {
  if (language === "ru") return vesselDescription(vessel);
  const own = localText(vessel[language]?.description);
  if (own) return own;
  const name = vesselName(vessel, language);
  return language === "en"
    ? `Charter ${name} in St Petersburg with a skipper for up to ${vessel.capacity} ${vessel.capacity === 1 ? "guest" : "guests"}.`
    : `在圣彼得堡包租 ${name}，配有船长，最多可接待 ${vessel.capacity} 位客人。`;
}
