import type { Language } from "./locale";

// Only translate the built-in examples. Editor-supplied copy is displayed as entered.
const translations: Record<string, [string, string]> = {
  "Флайбридж": ["Flybridge", "飞桥"],
  "Главная палуба": ["Main deck", "主甲板"],
  "Нижняя палуба": ["Lower deck", "下层甲板"],
  "Палуба и салон": ["Deck and saloon", "甲板与客厅"],
  "С флайбриджа открывается вид на набережные. За столом в закрытом салоне можно собраться всей компанией.":
    ["Watch the waterfront from the flybridge or gather around the table in the enclosed saloon.", "从飞桥上欣赏两岸风光，也可在室内客厅围桌小聚。"],
  "На борту": ["On board", "船上设施"], "Характеристики": ["Details", "参数"], "Длина × ширина": ["Length × beam", "长 × 宽"],
  "12 × 4 м": ["12 × 4 m", "12 × 4 米"], "Гостей": ["Guests", "宾客"], "До 11": ["Up to 11", "最多 11 位"], "Кают": ["Cabins", "船舱"],
  "Крестовский остров, Южная дорога, 4": ["4 Yuzhnaya Road, Krestovsky Island", "克列斯托夫斯基岛南路 4 号"],
  "Набережная реки Мойки, 58": ["58 Moyka River Embankment", "莫伊卡河滨路 58 号"],
  "Авторские закуски и банкетная подача на борту.": ["Chef’s canapés and banquet service on board.", "船上创意小食及宴会餐饮。"],
  "Выездная кухня и сервировка для камерных праздников.": ["Catering and table settings for intimate celebrations.", "为小型庆祝活动提供餐饮与摆台。"],
  "Свадебные банкеты, мобильные фуршеты и праздничные торты.": ["Wedding banquets, standing receptions and celebration cakes.", "婚宴、自助酒会与庆典蛋糕。"],
  "Ресторанное меню для праздничного стола на воде.": ["Restaurant dining for celebrations on the water.", "为水上庆典准备的餐厅菜单。"],
};

export function showcaseText(value: string, language: Language) {
  if (language === "ru" || !Object.hasOwn(translations, value)) return value;
  return translations[value][language === "en" ? 0 : 1];
}
