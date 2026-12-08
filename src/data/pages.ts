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
  zh: { title: "游艇与船只租赁", description: "在圣彼得堡租赁游艇、快艇或宴会船，开启专属水上之旅。" },
};

export function boatSummary(vessel: RentalVessel, language: Language) {
  return language === "ru" ? vesselDescription(vessel) : language === "en"
    ? "A private charter with a skipper in St Petersburg." : "配备船长的圣彼得堡私人包船。";
}
