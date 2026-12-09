import type { Language } from "./locale";
import type { CatalogCopy } from "./types";
import { moscowCruiseMedia } from "./showcase";

type Localized = Record<Language, string>;
export type EditorialCard = CatalogCopy & {
  slug: string;
  image: string;
  name: Localized;
  description: Localized;
  photos?: string[];
  priceFrom?: number;
  priceOld?: number;
  capacity?: number;
  duration?: Localized;
  menu?: string;
  video?: string;
  routeMap?: string;
  mediaMode?: "own" | "shared";
  placePhotos?: string[];
  galleryPhotos?: string[];
  galleryTitle?: Localized;
  cabinDescription?: Localized;
  cabinPhoto?: string;
  included?: Localized;
  cabinTour?: string;
  deckPlan?: string;
  pier?: { name: string; lat?: number; lon?: number };
  pierVideo?: string;
};

export type EditorialSection = "routes" | "catering" | "events" | "cruises";

export const editorial: Record<EditorialSection, { title: Localized; description: Localized; items: EditorialCard[] }> = {
  routes: {
    title: { ru: "Маршруты по воде", en: "Routes on the water", zh: "水上航线" },
    description: {
      ru: "Каналы исторического центра, широкая Нева и просторы Финского залива. Выберите направление для своей прогулки.",
      en: "Explore the historic canals, the wide Neva River and the Gulf of Finland.",
      zh: "穿过历史城区的运河，领略宽阔的涅瓦河和芬兰湾。",
    },
    items: [
      {
        slug: "petrovskaya-venetsiya", image: "venice",
        routeMap: "venice",
        video: "https://storage.yandexcloud.net/vip-boat-images/Маршрут Петровская Венеция.mp4",
        name: { ru: "Петровская Венеция", en: "Venice of the North", zh: "北方威尼斯" },
        description: { ru: "Прогулка по водным путям исторического Петербурга. Маршрут и причал капитан уточняет перед выходом.", en: "A tour through the waterways of historic St Petersburg. Confirm your exact route and pier with the skipper.", zh: "沿圣彼得堡历史城区的水道巡游。具体航线和登船码头由船长确认。" },
        duration: { ru: "2–2,5 часа", en: "2–2.5 hours", zh: "2 至 2.5 小时" },
      },
      {
        slug: "finskiy-zaliv", image: "hero",
        name: { ru: "Финский залив", en: "Gulf of Finland", zh: "芬兰湾" },
        description: { ru: "Выход в залив с видами на город и акваторию Балтики. Подбираем судно под продолжительность и состав компании.", en: "Head out into the gulf for sweeping city and Baltic views. Choose a vessel to suit your group and itinerary.", zh: "出航前往芬兰湾，饱览城市和波罗的海景色。可按人数和行程选择船只。" },
        duration: { ru: "По запросу", en: "On request", zh: "按需安排" },
      },
    ] satisfies EditorialCard[],
  },
  catering: {
    title: { ru: "Кейтеринг на борту", en: "Catering on board", zh: "船上餐饮" },
    description: {
      ru: "Фуршет для прогулки или банкет с рассадкой. Посмотрите меню и выберите формат для ваших гостей.",
      en: "Browse the menus and choose a standing reception or a seated banquet for your guests.",
      zh: "浏览菜单，为宾客选择站立式酒会或正式宴会。",
    },
    items: [
      {
        slug: "furshet", image: "siesta-salon",
        name: { ru: "Фуршет", en: "Reception", zh: "船上酒会" },
        description: { ru: "Лёгкие закуски, канапе и напитки на отдельных станциях. Гости свободно перемещаются между салоном и палубой.", en: "Light bites, canapés and drinks served at stations so guests can mingle between the saloon and deck.", zh: "提供小食、点心及饮品，宾客可在船舱和甲板之间自由交流。" },
        menu: "/menus/reception.txt",
      },
      {
        slug: "banket", image: "vasiliy-salon",
        name: { ru: "Банкет", en: "Seated banquet", zh: "正式宴会" },
        description: { ru: "Сервировка и подача по курсам для свадьбы или торжества. Рассадку, меню и время сервировки согласовывают с организатором.", en: "Table service and a multi-course menu for weddings and celebrations. Seating and service timing are arranged with the organiser.", zh: "为婚礼及庆典提供分道上菜与餐桌服务。座位、菜单与服务时间由主办方确认。" },
        menu: "/menus/banquet.txt",
      },
    ] satisfies EditorialCard[],
  },
  events: {
    title: { ru: "Мероприятия на воде", en: "Events on the water", zh: "水上活动" },
    description: { ru: "Подберите судно под повод и количество гостей. Маршрут, программу и меню можно собрать вместе.", en: "Choose a vessel for the occasion and plan your route, entertainment and catering.", zh: "按活动类型和人数选择船只，并安排航线、节目及餐饮。" },
    items: [
      {
        slug: "wedding", image: "alta-salon",
        name: { ru: "Свадьба", en: "Wedding", zh: "婚礼" },
        description: { ru: "Церемония на палубе и банкет в салоне теплохода.", en: "A ceremony on deck and a banquet in the saloon.", zh: "在甲板上举行仪式，在宴会厅内用餐。" },
      },
      {
        slug: "corporate", image: "mirazh-salon",
        name: { ru: "Корпоратив", en: "Corporate event", zh: "企业活动" },
        description: { ru: "Фуршет и программа на борту для команды и гостей.", en: "A reception and entertainment on board for your team and guests.", zh: "为团队和宾客安排船上酒会与娱乐节目。" },
      },
    ] satisfies EditorialCard[],
  },
  cruises: {
    title: { ru: "Круизы из Петербурга", en: "Cruises from St Petersburg", zh: "圣彼得堡出发的游轮之旅" },
    description: { ru: "Индивидуальные путешествия по Ладоге и водным путям Северо-Запада.", en: "Private cruises on Lake Ladoga and the waterways of north-west Russia.", zh: "私人游轮探索拉多加湖及俄罗斯西北部水道。" },
    items: [
      {
        slug: "ladoga", image: "politruk-bocharov",
        mediaMode: "shared",
        placePhotos: ["cruise-valaam"],
        cabinDescription: {
          ru: "На теплоходе три каюты на пять спальных мест. В мастер-каюте и первой гостевой стоят двуспальные кровати, во второй гостевой — односпальная.",
          en: "Five guests can stay overnight in three cabins. The master cabin and one guest cabin have double beds. The second guest cabin has a single bed.",
          zh: "船上三间客舱共可供五人过夜。主舱和一间客舱配有双人床，另一间客舱配有单人床。",
        },
        name: { ru: "Ладожские шхеры", en: "Lake Ladoga skerries", zh: "拉多加湖群岛" },
        description: { ru: "Круиз на ретро-теплоходе «Политрук Бочаров». Продолжительность и остановки подбираются под вашу поездку.", en: "Explore Lake Ladoga aboard the retro motor ship Politruk Bocharov. Tailor the cruise length and stops to your group.", zh: "搭乘复古的博恰罗夫号探索拉多加湖，行程时长和停靠点可按需安排。" },
      },
      {
        slug: "sankt-peterburg-moskva", image: "cruise-moscow", mediaMode: "own",
        ...moscowCruiseMedia,
        placePhotos: ["cruise-moscow", "alta"],
        galleryTitle: { ru: "Яхты для круиза", en: "Cruise yachts", zh: "可选游艇" },
        galleryPhotos: ["reason-marina", "azimut-62"],
        duration: { ru: "7 суток", en: "7 days", zh: "7 天" },
        cabinDescription: {
          ru: "На переходе гости живут в каютах выбранной яхты. Число кают и расположение спальных мест зависят от судна. Экипаж ежедневно убирает каюты.",
          en: "Guests stay in cabins aboard their chosen yacht. Cabin numbers and berth layouts vary by vessel. The crew provides daily housekeeping.",
          zh: "旅途中入住所选游艇的客舱。客舱数量与床位布局因船而异，船员每天清洁客舱。",
        },
        routeMap: "/media/showcase/petersburg-moscow-route.svg",
        name: { ru: "Санкт-Петербург — Москва", en: "St Petersburg to Moscow", zh: "圣彼得堡至莫斯科" },
        description: {
          ru: "Путешествие на яхте от Невы до Москвы-реки по Волго-Балтийскому водному пути. На переходе чередуются озёрные просторы, речные города и шлюзы.\n\nПрограмму стоянок и время на берегу согласовывают при подготовке поездки.",
          en: "Travel by yacht from the Neva to the Moskva River along the Volga–Baltic Waterway. Open lakes give way to riverside towns and locks.\n\nHarbour stops and time ashore are agreed when planning your trip.",
          zh: "沿伏尔加–波罗的海水道从涅瓦河驶向莫斯科河，沿途经过湖泊、河畔小镇和船闸。\n\n停靠地点和岸上活动时间在行前商定。",
        },
        included: {
          ru: "Постельное бельё и полотенца\nПитьевая вода, чай и кофе\nНастольные игры",
          en: "Bed linen and towels\nDrinking water, tea and coffee\nBoard games",
          zh: "床上用品和毛巾\n饮用水、茶和咖啡\n桌游",
        },
      },
    ] satisfies EditorialCard[],
  },
};

export function isEditorialSection(value: string): value is EditorialSection {
  return Object.hasOwn(editorial, value);
}

export const documents: Record<string, string> = {
  "privacy-policy": "Политика обработки персональных данных",
  "data-consent": "Согласие на обработку персональных данных",
  "cookies": "Файлы cookie, карты и локальные настройки",
  "order-terms": "Условия использования и аренды",
  "analytics-consent": "Согласие на трансграничную передачу данных Google Analytics",
  "ai-content-agreement": "Информация об использовании ИИ",
};

export const documentPreviews: Record<string, string> = {
  "privacy-policy": "В форме запрашиваются имя и контакт для ответа. Менеджер получает их вместе с текстом заявки и выбранной сметой.",
  "data-consent": "При отправке заявки посетитель отдельно отмечает согласие на обработку указанных им данных. В заявке сохраняются выбранные согласия.",
  "cookies": "Избранные суда сохраняются в браузере. Метки рекламного перехода сохраняются на время визита. Яндекс Карты загружаются при открытии карты причала.",
  "order-terms": "Калькулятор показывает предварительную стоимость. Менеджер согласует с гостем дату, причал, услуги и окончательную смету.",
  "analytics-consent": "На сайте отключён счётчик Google Analytics.",
  "ai-content-agreement": "В подписях к схемам, виртуальным турам и видео указано, какое судно или причал показаны. Вопрос о конкретном материале можно задать менеджеру.",
};
