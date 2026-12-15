export const site = {
  name: "Vip Boat",
  fullName: "Vip Boat — аренда и продажа яхт, катеров и теплоходов в Санкт-Петербурге",
  description:
    "Аренда моторной яхты в Санкт-Петербурге с капитаном для комфортных прогулок, праздников и отдыха на воде. Звоните и бронируйте удобную дату.",
  city: "Санкт-Петербург",
  phone: "+7 964 333-36-36",
  phoneHref: "tel:+79643333636",
  email: "",
  socials: [
    { label: "Telegram", href: "https://t.me/pavloydkzd" },
    {
      label: "Max",
      href: "https://max.ru/u/f9LHodD0cOJJXn0liBUBkrcezBiVuZtDiRrOeQKELc3ZOubaH-NRQf-wENw",
    },
    { label: "ВКонтакте", href: "https://vk.com/vipboat" },
    { label: "YouTube", href: "https://www.youtube.com/@vipboatspb" },
  ],
  legal: {
    owner: "ИП Кузьмык Павел Иосифович",
    inn: "780159592304",
    ogrnip: "326784700085201",
  },
  heroTitle: ["Аренда", "яхты, катера или теплохода"],
  heroText:
    "Мечтаете о незабываемом отдыхе на воде? Арендуйте катер или яхту для прогулки, праздника или уикенда — всё уже готово для вашего идеального дня. Выбирайте судно и услуги под любой повод.",
};

export type Link = { label: string; href: string };

export const topNav: Link[] = [
  { label: "Круизы", href: "/cruises" },
  { label: "Кейтеринг", href: "/catering" },
];
export type Category = Link & { count?: number; image: string };

export const categories: Category[] = [
  { label: "Аренда яхты в СПб", href: "/arenda-yachty", image: "калиса.webp" },
  { label: "Аренда катера в СПб", href: "/arenda-catera", image: "_Maxum.webp" },
  { label: "Аренда теплохода в СПб", href: "/arenda-teplohoda", image: "Аренда теплохода альта 45.webp" },
  { label: "Парусные яхты", href: "/arenda-parusnyh-yacht", image: "hero" },
  { label: "Продажа яхт", href: "/prodazha-yacht", image: "Яхта Princess 68.webp" },
  { label: "Маршруты", href: "/routes", image: "Маршруты по каналам .webp" },
  { label: "Мероприятия", href: "/events", image: "arenda_katera.webp" },
];

export const mainNav: Link[] = [
  { label: "Яхты", href: "/arenda-yachty" },
  { label: "Катера", href: "/arenda-catera" },
  { label: "Теплоходы", href: "/arenda-teplohoda" },
  { label: "Продажа яхт", href: "/prodazha-yacht" },
];

export const sale = {
  kicker: "Продажа яхт",
  title: ["купить", "яхту"],
  text: "Подберём яхту под ваши задачи и бюджет: новую или с пробегом, для семьи, друзей или бизнеса. Покажем судно, организуем осмотр и ходовые испытания, поможем с оформлением.",
  image: "Яхта Princess 68.webp",
  steps: [
    { title: "Подбор", text: "Уточняем задачи, бюджет и желаемый класс яхты, предлагаем варианты." },
    { title: "Осмотр", text: "Организуем показ и выход на воде, чтобы вы оценили судно вживую." },
    { title: "Сделка", text: "Сопровождаем оформление документов и передачу яхты новому владельцу." },
  ],
};

export const saleCategories = {
  "motor-yachts": "Моторные яхты",
  boats: "Катера",
  sailing: "Парусные яхты",
} as const;
export type SaleCategory = keyof typeof saleCategories;
export type SaleCopy = { name?: string; meta?: string; price?: string; description?: string; specifications?: string[] };
export type SaleListing = {
  name: string; meta: string; price: string; href: string; image: string; category?: SaleCategory;
  builder?: string; model?: string; year?: number; length?: number; priceEur?: number;
  description?: string; specifications?: string[]; photos?: string[]; interiorPhotos?: string[];
  deckPlans?: { title: string; titleEn?: string; titleZh?: string; photo: string }[]; videoLink?: string;
  en?: SaleCopy; zh?: SaleCopy;
};
export const saleListings: SaleListing[] = [
];

export const extraNav: Link[] = [
  { label: "Фотосессия на яхте", href: "/fotosessiya-na-yachte" },
  { label: "Новости", href: "/news" },
  { label: "Контакты", href: "/contacts" },
  { label: "Судовладельцам", href: "/sudovladeltsam" },
];

export const manifesto = {
  title: ["лучший день", "на воде"],
  text: "Vip-Boat — каталог судов для аренды в Петербурге. Здесь собраны реальные яхты, катера и теплоходы с актуальными ценами, фотографиями и живыми отзывами. В стоимость аренды входит топливо, а на яхтах с вами работают капитан и команда.",
};

export const reasons = [
  {
    kicker: "Почему Vip-Boat",
    title: ["Только реальные", "суда"],
    text: "В каталоге только те яхты, катера и теплоходы, которые действительно выходят на воду. Никаких «картинок для привлечения» — вы видите именно то судно, которое арендуете.",
    image: "Яхта Монако в Санкт-Петербурге — современная моторная яхта у причала-1.webp",
  },
  {
    kicker: "Почему Vip-Boat",
    title: ["Цены без", "сюрпризов"],
    text: "Стоимость аренды катера в СПб — от 6 000 рублей. Полная цена указана в карточке каждого судна. Никаких доплат на причале и скрытых условий в договоре.",
    image: "Салон яхты Sunseeker 70 «Pallada» — роскошный интерьер с кожей и деревом-13.webp",
  },
  {
    kicker: "Почему Vip-Boat",
    title: ["Страховка", "включена"],
    text: "Каждое судно застраховано. Вы выходите на воду с полной юридической защитой — это уже в условиях аренды, а не опция.",
    image: "Аренда яхты Fairline 65 для VIP-прогулок по Финскому заливу 3.webp",
  },
  {
    kicker: "Почему Vip-Boat",
    title: ["Капитан", "на борту"],
    text: "Все суда предоставляются с профессиональным капитаном, который знает акваторию Невы, каналов и Финского залива. Права и опыт вождения не нужны.",
    image: "Яхта Sunseeker 70 «Pallada» в Санкт-Петербурге — вид с борта-25.webp",
  },
];

export const vessels = [
  {
    title: "Яхты",
    href: "/arenda-yachty",
    text: "Выйти в Финский залив, отметить праздник или провести вечер на воде с видом на город. Моторные яхты разной вместимости: от небольших прогулочных до просторных, с каютами и оборудованной палубой.",
  },
  {
    title: "Катера",
    href: "/arenda-catera",
    text: "Быстрый и гибкий формат. Катер с капитаном подойдёт для прогулки по рекам и каналам, рыбалки в заливе или небольшой компании до 11 человек. Цены открытые, капитан включён в стоимость.",
  },
  {
    title: "Теплоходы",
    href: "/arenda-teplohoda",
    text: "Для больших мероприятий: корпоративов, свадеб, дней рождения, выпускных. Теплоход вмещает от 20 до 170+ гостей, на борту — всё для комфортного праздника на воде.",
  },
];

export const occasions = [
  "Свидание",
  "День рождения",
  "Корпоратив",
  "Свадьба",
  "Выпускной",
  "Прогулка по рекам и каналам",
  "Рыбалка в заливе",
  "Закат на воде",
];

export const reviews = [
  {
    name: "Вячеслав",
    text: "Спасибо большое, за прекрасную прогулку на воде, всё прошло просто на Ура. Ребята внимательные, вежливые. Думаю это не последняя наша поездка, впереди ещё целое лето. Удачи Вам.",
  },
  {
    name: "Marina Klantsataya",
    text: "Все прошло великолепно, очень комфортно, красивая яхта, ребята супер внимательные, спасибо большое за прекрасную прогулку 🫶🏻, обязательно обратимся еще 👌🏻",
  },
];
