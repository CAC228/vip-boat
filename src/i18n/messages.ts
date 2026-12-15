import type { Language } from "@/data/locale";

const ru = {
  categories: {
    "/arenda-yachty": "Аренда яхты в СПб", "/arenda-catera": "Аренда катера в СПб", "/arenda-teplohoda": "Аренда теплохода в СПб",
    "/arenda-parusnyh-yacht": "Парусные яхты", "/prodazha-yacht": "Продажа яхт", "/routes": "Маршруты", "/events": "Мероприятия",
  } as Record<string, string>,
  home: {
    choose: "Выбрать судно", fleetLabel: "Флот Vip Boat", categories: "Категории", reasonsLabel: "Прогулки с Vip Boat",
    featuredKicker: "Популярный выбор", featuredTitle: "Яхты по размеру",
    vesselsKicker: "Три типа судов", vesselsTitle: "Любой повод на воде", viewCatalogue: "Смотреть каталог →",
    tilesKicker: "Каталог услуг", tilesTitle: "Аренда яхт, катеров и теплоходов",
    yachtsKicker: "Яхты в аренду", yachtsTitle: ["арендовать", "яхту"],
    yachtsText: "В стоимость аренды входит топливо. На яхтах с вами работают капитан и команда. Остаётся собраться с гостями, подняться на борт и провести время так, как вы запланировали.",
    yachtsCount: "Яхты в каталоге", allYachts: "Все яхты",
    occasionsTitle: ["для любого", "повода"],
    occasionsText: "Прогулка по рекам и каналам, романтический вечер вдвоём, день рождения на воде, корпоратив, свадьба, рыбалка в заливе или выход на закате — под каждый случай найдётся подходящее судно.",
    events: "Мероприятия", cruises: "Круизы", catering: "Кейтеринг", pickVessel: "Подобрать судно",
    socialTitle: "Смотрите прогулки и суда", socialChannel: "Vip Boat ВКонтакте ↗", videos: "Видео Vip Boat", video: "Видео Vip Boat",
  },
  featured: {
    length: "Длина яхты", unit: "м", previous: "Предыдущая длина", next: "Следующая длина", loading: "Загружаем фото…",
    retry: "Повторить загрузку фото", swipe: "Смахните, чтобы изменить длину", heading: "Длина", matches: "Подходящие яхты",
    upTo: (count: number) => `до ${count} чел.`, from: (price: string) => `от ${price} / час`,
  },
  reviews: {
    vessel: "Отзывы о VIP Boat", kicker: "Отзывы о нас", title: "Говорят гости", stars: "5 из 5", yandex: "Отзывы на Яндекс Картах ↗", translated: "",
  },
  sale: {
    kicker: "Продажа яхт", image: "Яхта на воде", cta: "Получить подборку", sections: "Разделы продажи",
    empty: "Предложения появятся здесь. Оставьте заявку — подберём варианты под ваш бюджет.",
    categories: { "motor-yachts": "Моторные яхты", boats: "Катера", sailing: "Парусные яхты" },
  },
  pages: {
    "prodazha-yacht": { title: "Продажа яхт", description: "Подбор яхты, организация осмотра и сопровождение сделки." },
    sudovladeltsam: { title: "Судовладельцам", description: "Предложите судно для размещения в каталоге Vip Boat." },
  },
  owners: {
    title: "Добавить судно",
    text: "Расскажите о судне, вместимости, причале и условиях аренды. Если есть галерея или видео, приложите ссылку. Мы свяжемся с вами и согласуем публикацию.",
    boat: "Название судна", type: "Тип судна", chooseType: "Выберите тип", capacity: "Вместимость", pier: "Базовый причал",
    rate: "Тариф аренды", photos: "Ссылка на фото и описание",
    types: { "Моторная яхта": "Моторная яхта", "Парусная яхта": "Парусная яхта", "Катер": "Катер", "Теплоход": "Теплоход", "Другое": "Другое" } as Record<string, string>,
  },
  notFound: { title: "Страница не найдена", text: "Проверьте адрес или вернитесь к выбору судна.", home: "На главную", catalogue: "Перейти к каталогу", language: "Язык" },
  details: { illustration: "Иллюстрация к описанию" },
  saleDetail: { photos: "Фотографии яхты", ask: "Запросить подробности", video: "Смотреть видео", about: "О яхте", price: "Цена" },
};

export type Messages = typeof ru;

const en: Messages = {
  categories: {
    "/arenda-yachty": "Yacht hire in St Petersburg", "/arenda-catera": "Motorboat hire in St Petersburg", "/arenda-teplohoda": "Riverboat hire in St Petersburg",
    "/arenda-parusnyh-yacht": "Sailing yachts", "/prodazha-yacht": "Yacht sales", "/routes": "Routes", "/events": "Events",
  },
  home: {
    choose: "Choose a vessel", fleetLabel: "Vip Boat fleet", categories: "Categories", reasonsLabel: "Cruises with Vip Boat",
    featuredKicker: "Popular choice", featuredTitle: "Yachts by size",
    vesselsKicker: "Three types of vessels", vesselsTitle: "Any occasion on the water", viewCatalogue: "View catalogue →",
    tilesKicker: "Our services", tilesTitle: "Yacht, motorboat and riverboat hire",
    yachtsKicker: "Yachts for hire", yachtsTitle: ["hire", "a yacht"],
    yachtsText: "Fuel is included in the charter price. A skipper and crew work with you on board. All that is left is to gather your guests, step on board and spend the time exactly as you planned.",
    yachtsCount: "Yachts in the catalogue", allYachts: "All yachts",
    occasionsTitle: ["for any", "occasion"],
    occasionsText: "A cruise along the rivers and canals, a romantic evening for two, a birthday on the water, a corporate party, a wedding, fishing in the gulf or a sunset cruise: there is a suitable vessel for every occasion.",
    events: "Events", cruises: "Cruises", catering: "Catering", pickVessel: "Find a vessel",
    socialTitle: "Watch our cruises and vessels", socialChannel: "Vip Boat on VK ↗", videos: "Vip Boat videos", video: "Vip Boat video",
  },
  featured: {
    length: "Yacht length", unit: "m", previous: "Previous length", next: "Next length", loading: "Loading photos…",
    retry: "Retry loading photos", swipe: "Swipe to change the length", heading: "Length", matches: "Matching yachts",
    upTo: count => `up to ${count} guests`, from: price => `from ${price} / hour`,
  },
  reviews: {
    vessel: "Reviews of VIP Boat", kicker: "Reviews", title: "What our guests say", stars: "5 out of 5", yandex: "Reviews on Yandex Maps ↗",
    translated: "Reviews translated from Russian.",
  },
  sale: {
    kicker: "Yacht sales", image: "Yacht on the water", cta: "Get a selection", sections: "Sale sections",
    empty: "Offers will appear here. Send us a request and we will find options to fit your budget.",
    categories: { "motor-yachts": "Motor yachts", boats: "Motorboats", sailing: "Sailing yachts" },
  },
  pages: {
    "prodazha-yacht": { title: "Yacht sales", description: "Yacht selection, inspections and support throughout the purchase." },
    sudovladeltsam: { title: "For boat owners", description: "Offer your vessel for listing in the Vip Boat catalogue." },
  },
  owners: {
    title: "Add a vessel",
    text: "Tell us about the vessel, its capacity, home pier and charter terms. If you have a gallery or video, add a link. We will contact you to agree on the listing.",
    boat: "Vessel name", type: "Vessel type", chooseType: "Choose a type", capacity: "Capacity", pier: "Home pier",
    rate: "Charter rate", photos: "Link to photos and description",
    types: { "Моторная яхта": "Motor yacht", "Парусная яхта": "Sailing yacht", "Катер": "Motorboat", "Теплоход": "Riverboat", "Другое": "Other" },
  },
  notFound: { title: "Page not found", text: "Check the address or go back to choosing a vessel.", home: "Home", catalogue: "Go to the catalogue", language: "Language" },
  details: { illustration: "Illustration" },
  saleDetail: { photos: "Yacht photos", ask: "Request details", video: "Watch the video", about: "About the yacht", price: "Price" },
};

const zh: Messages = {
  categories: {
    "/arenda-yachty": "圣彼得堡游艇租赁", "/arenda-catera": "圣彼得堡快艇租赁", "/arenda-teplohoda": "圣彼得堡游船租赁",
    "/arenda-parusnyh-yacht": "帆船", "/prodazha-yacht": "游艇销售", "/routes": "航线", "/events": "活动",
  },
  home: {
    choose: "选择船只", fleetLabel: "Vip Boat 船队", categories: "分类", reasonsLabel: "与 Vip Boat 同游",
    featuredKicker: "热门之选", featuredTitle: "按尺寸选游艇",
    vesselsKicker: "三种船型", vesselsTitle: "水上的每一个场合", viewCatalogue: "查看目录 →",
    tilesKicker: "服务目录", tilesTitle: "游艇、快艇和游船租赁",
    yachtsKicker: "游艇租赁", yachtsTitle: ["租一艘", "游艇"],
    yachtsText: "租金已包含燃油费。游艇上有船长和船员为您服务。您只需召集客人、登船，按计划尽情享受时光。",
    yachtsCount: "目录中的游艇", allYachts: "全部游艇",
    occasionsTitle: ["适合每一个", "场合"],
    occasionsText: "游览河道与运河、二人浪漫夜晚、水上生日派对、公司聚会、婚礼、海湾垂钓或日落航行——每个场合都能找到合适的船只。",
    events: "活动", cruises: "游轮", catering: "餐饮", pickVessel: "帮我选船",
    socialTitle: "观看航行与船只视频", socialChannel: "Vip Boat VK 主页 ↗", videos: "Vip Boat 视频", video: "Vip Boat 视频",
  },
  featured: {
    length: "游艇长度", unit: "米", previous: "上一个长度", next: "下一个长度", loading: "正在加载照片…",
    retry: "重新加载照片", swipe: "滑动以切换长度", heading: "长度", matches: "匹配的游艇",
    upTo: count => `最多 ${count} 人`, from: price => `${price} 起 / 小时`,
  },
  reviews: {
    vessel: "VIP Boat 客户评价", kicker: "客户评价", title: "客人怎么说", stars: "5 分（满分 5 分）", yandex: "Yandex 地图上的评价 ↗",
    translated: "评价译自俄语。",
  },
  sale: {
    kicker: "游艇销售", image: "水上的游艇", cta: "获取推荐方案", sections: "销售分类",
    empty: "这里将展示在售船只。请提交申请，我们会根据您的预算挑选方案。",
    categories: { "motor-yachts": "机动游艇", boats: "快艇", sailing: "帆船" },
  },
  pages: {
    "prodazha-yacht": { title: "游艇销售", description: "游艇挑选、验船安排及交易全程协助。" },
    sudovladeltsam: { title: "船东合作", description: "将您的船只加入 Vip Boat 目录。" },
  },
  owners: {
    title: "添加船只",
    text: "请介绍船只、载客量、停靠码头和租赁条件。如有相册或视频，请附上链接。我们会与您联系并商定上架事宜。",
    boat: "船名", type: "船型", chooseType: "请选择类型", capacity: "载客量", pier: "停靠码头",
    rate: "租赁价格", photos: "照片和介绍链接",
    types: { "Моторная яхта": "机动游艇", "Парусная яхта": "帆船", "Катер": "快艇", "Теплоход": "游船", "Другое": "其他" },
  },
  notFound: { title: "页面未找到", text: "请检查网址，或返回选择船只。", home: "返回首页", catalogue: "前往船只目录", language: "语言" },
  details: { illustration: "插图" },
  saleDetail: { photos: "游艇照片", ask: "咨询详情", video: "观看视频", about: "游艇介绍", price: "价格" },
};

export const messages: Record<Language, Messages> = { ru, en, zh };

export function t(language: Language) {
  return messages[language];
}

const socialNames: Record<string, string> = { "ВКонтакте": "VK" };

export function socialLabel(label: string, language: Language) {
  return language === "ru" ? label : socialNames[label] ?? label;
}
