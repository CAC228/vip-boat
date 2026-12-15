export const languages = ["ru", "en", "zh"] as const;
export type Language = typeof languages[number];

export function isLanguage(value: string): value is Language {
  return (languages as readonly string[]).includes(value);
}

export function localized(language: Language, path = "/") {
  return language === "ru" ? path : `/${language}${path === "/" ? "" : path}`;
}

const translatedSections = new Set([
  "arenda-yachty", "arenda-catera", "arenda-teplohoda", "arenda-parusnyh-yacht", "routes", "catering", "events", "cruises", "contacts", "izbrannoe", "spasibo",
  "prodazha-yacht", "sudovladeltsam",
]);

export const languageCookie = "vip-language";

export function languageOfPath(pathname: string): Language {
  const first = pathname.split("/")[1];
  return first === "en" || first === "zh" ? first : "ru";
}

export function pagePath(pathname: string, current: Language) {
  return current === "ru" ? pathname : pathname.slice(current.length + 1) || "/";
}

export function languageDestination(pathname: string, current: Language, target: Language) {
  if (current === target) return pathname;
  const path = pagePath(pathname, current);
  const section = path.split("/")[1];
  return localized(target, path === "/" || translatedSections.has(section) ? path : "/");
}

export const interfaceText = {
  ru: {
    home: "Главная", fleet: "Флот", yachts: "Яхты", boats: "Катера", ships: "Теплоходы", sailing: "Парусные яхты", routes: "Маршруты", catering: "Кейтеринг",
    services: "Услуги", cruises: "Круизы",
    callback: "Заказать звонок", enquiry: "Оставить заявку", contact: "Контакты", getInTouch: "Связаться", menu: "Меню", close: "Закрыть",
    name: "Имя", phone: "Телефон или мессенджер", message: "Комментарий",
    skip: "К основному содержанию", language: "Язык", favorites: "Избранное",
  },
  en: {
    home: "Home", fleet: "Fleet", yachts: "Yachts", boats: "Motorboats", ships: "Riverboats", sailing: "Sailing yachts", routes: "Routes", catering: "Catering",
    services: "Services", cruises: "Cruises",
    callback: "Request a call", enquiry: "Make an enquiry", contact: "Contact", getInTouch: "Contact us", menu: "Menu", close: "Close",
    name: "Name", phone: "Phone or messenger", message: "Message",
    skip: "Skip to main content", language: "Language", favorites: "Saved vessels",
  },
  zh: {
    home: "首页", fleet: "船队", yachts: "游艇", boats: "快艇", ships: "游船", sailing: "帆船", routes: "航线", catering: "餐饮",
    services: "服务", cruises: "游轮",
    callback: "预约回电", enquiry: "提交咨询", contact: "联系方式", getInTouch: "联系我们", menu: "菜单", close: "关闭",
    name: "姓名", phone: "电话或即时通讯账号", message: "留言",
    skip: "跳到主要内容", language: "语言", favorites: "我的收藏",
  },
} as const;
