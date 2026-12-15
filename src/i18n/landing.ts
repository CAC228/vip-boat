import type { Language } from "@/data/locale";

type Foreign = Exclude<Language, "ru">;
type Text = Record<Foreign, string>;
export type LandingRow = Record<string, string>;

export type ForeignLanding = {
  introTitle?: string[];
  introText?: string;
  occasions?: string[];
  saleTitle?: string[];
  saleText?: string;
};

const intro: Record<Foreign, Required<ForeignLanding>> = {
  en: {
    introTitle: ["the best day", "on the water"],
    introText: "Vip Boat is a catalogue of vessels for hire in St Petersburg. It brings together real yachts, motorboats and riverboats with up-to-date prices, photos and genuine reviews. Fuel is included in the charter price, and on yachts a skipper and crew work with you.",
    occasions: ["Date", "Birthday", "Corporate party", "Wedding", "Graduation", "River and canal cruise", "Fishing in the gulf", "Sunset on the water"],
    saleTitle: ["buy", "a yacht"],
    saleText: "We will find a yacht that suits your goals and budget: new or pre-owned, for family, friends or business. We will show you the vessel, arrange an inspection and a sea trial, and help with the paperwork.",
  },
  zh: {
    introTitle: ["最美好的一天", "在水上"],
    introText: "Vip Boat 是圣彼得堡船只租赁目录，汇集了真实的游艇、快艇和游船，提供最新价格、照片和真实评价。租金已包含燃油费，游艇上有船长和船员为您服务。",
    occasions: ["约会", "生日", "公司聚会", "婚礼", "毕业典礼", "河道与运河游览", "海湾垂钓", "水上日落"],
    saleTitle: ["购买", "游艇"],
    saleText: "我们将根据您的需求和预算为您挑选游艇：新船或二手船，适合家庭、朋友或商务用途。我们会带您看船，安排验船和试航，并协助办理手续。",
  },
};

const occasionSource = ["Свидание", "День рождения", "Корпоратив", "Свадьба", "Выпускной", "Прогулка по рекам и каналам", "Рыбалка в заливе", "Закат на воде"];

const reasons: { source: string; kicker: Text; first: Text; second: Text; text: Text }[] = [
  {
    source: "Только реальные",
    kicker: { en: "Why Vip Boat", zh: "为什么选择 Vip Boat" }, first: { en: "Only real", zh: "只有真实的" }, second: { en: "vessels", zh: "船只" },
    text: {
      en: "Our catalogue lists only the yachts, motorboats and riverboats that actually go out on the water. No pictures just to lure you in: you see exactly the vessel you are hiring.",
      zh: "目录中只收录真正在水上运营的游艇、快艇和游船。没有只为吸引眼球的图片——您看到的就是您将要租用的那艘船。",
    },
  },
  {
    source: "Цены без",
    kicker: { en: "Why Vip Boat", zh: "为什么选择 Vip Boat" }, first: { en: "Prices with", zh: "价格透明" }, second: { en: "no surprises", zh: "没有意外" },
    text: {
      en: "Motorboat hire in St Petersburg starts from 6,000 RUB. The full price is shown on every vessel page. No extra charges at the pier and no hidden terms in the contract.",
      zh: "圣彼得堡快艇租赁 6000 卢布起。每艘船的页面都标明了完整价格。码头上没有额外收费，合同中也没有隐藏条款。",
    },
  },
  {
    source: "Страховка",
    kicker: { en: "Why Vip Boat", zh: "为什么选择 Vip Boat" }, first: { en: "Insurance", zh: "保险" }, second: { en: "included", zh: "已包含" },
    text: {
      en: "Every vessel is insured. You go out on the water with full legal protection: it is part of the charter terms, not an extra.",
      zh: "每艘船都已投保。您出行时享有完整的法律保障——这是租赁条件的一部分，而不是附加选项。",
    },
  },
  {
    source: "Капитан",
    kicker: { en: "Why Vip Boat", zh: "为什么选择 Vip Boat" }, first: { en: "A skipper", zh: "专业船长" }, second: { en: "on board", zh: "随船服务" },
    text: {
      en: "Every vessel comes with a professional skipper who knows the waters of the Neva, the canals and the Gulf of Finland. You need no licence or boating experience.",
      zh: "每艘船都配有熟悉涅瓦河、运河和芬兰湾水域的专业船长。您无需驾照或驾驶经验。",
    },
  },
];

const vesselTypes: Record<string, { title: Text; text: Text }> = {
  "/arenda-yachty": {
    title: { en: "Yachts", zh: "游艇" },
    text: {
      en: "Head out into the Gulf of Finland, celebrate an occasion or spend an evening on the water with views of the city. Motor yachts of every size: from small cruisers to spacious ones with cabins and a fitted deck.",
      zh: "驶向芬兰湾、庆祝节日，或在水上欣赏城市风光度过一个夜晚。各种载客量的机动游艇：从小型游览艇到配有船舱和完善甲板的宽敞游艇。",
    },
  },
  "/arenda-catera": {
    title: { en: "Motorboats", zh: "快艇" },
    text: {
      en: "A fast and flexible option. A motorboat with a skipper suits a cruise along the rivers and canals, fishing in the gulf or a small group of up to 11 people. Prices are transparent and the skipper is included.",
      zh: "快速灵活的选择。带船长的快艇适合游览河道与运河、在海湾垂钓，或最多 11 人的小团体出行。价格公开透明，费用已包含船长。",
    },
  },
  "/arenda-teplohoda": {
    title: { en: "Riverboats", zh: "游船" },
    text: {
      en: "For large events: corporate parties, weddings, birthdays and graduations. A riverboat takes from 20 to 170+ guests and has everything for a comfortable celebration on the water.",
      zh: "适合大型活动：公司聚会、婚礼、生日和毕业典礼。游船可容纳 20 至 170 多位客人，船上配备水上庆祝所需的一切。",
    },
  },
};

const reviews: Record<string, { name: Text; text: Text }> = {
  "Вячеслав": {
    name: { en: "Vyacheslav", zh: "Vyacheslav" },
    text: {
      en: "Thank you so much for a wonderful cruise, everything went brilliantly. The crew were attentive and polite. I don't think this is our last trip, we have a whole summer ahead. Good luck to you.",
      zh: "非常感谢这次美好的水上之旅，一切都非常顺利。工作人员细心又礼貌。我想这不会是我们最后一次出行，整个夏天还在前面。祝你们一切顺利。",
    },
  },
  "Marina Klantsataya": {
    name: { en: "Marina Klantsataya", zh: "Marina Klantsataya" },
    text: {
      en: "Everything was wonderful and very comfortable, a beautiful yacht, the crew were super attentive. Thank you so much for a lovely cruise 🫶🏻, we will definitely book again 👌🏻",
      zh: "一切都很棒，非常舒适，游艇很漂亮，工作人员超级细心。非常感谢这次美好的航行 🫶🏻，我们一定会再来 👌🏻",
    },
  },
};

const saleSteps: Record<string, { title: Text; text: Text }> = {
  "Подбор": {
    title: { en: "Selection", zh: "挑选" },
    text: { en: "We clarify your goals, budget and preferred yacht class and suggest options.", zh: "了解您的需求、预算和期望的游艇级别，并提供候选方案。" },
  },
  "Осмотр": {
    title: { en: "Inspection", zh: "验船" },
    text: { en: "We arrange a viewing and a sea trial so you can assess the vessel in person.", zh: "安排看船和水上试航，让您亲自评估船只。" },
  },
  "Сделка": {
    title: { en: "Purchase", zh: "交易" },
    text: { en: "We support you through the paperwork and the handover of the yacht to its new owner.", zh: "全程协助办理文件，并将游艇交付给新船主。" },
  },
};

const suffix = { en: "En", zh: "Zh" } as const;
const filled = (value: unknown) => typeof value === "string" && value.trim() ? value : undefined;

export function defaultRowTranslations(group: "reasons" | "vesselTypes" | "reviews" | "saleSteps", row: LandingRow): LandingRow {
  const result: LandingRow = {};
  for (const language of ["en", "zh"] as const) {
    const end = suffix[language];
    if (group === "reasons") {
      const known = reasons.find(item => row.first?.startsWith(item.source));
      if (known) Object.assign(result, { ["kicker" + end]: known.kicker[language], ["first" + end]: known.first[language], ["second" + end]: known.second[language], ["text" + end]: known.text[language] });
    } else if (group === "vesselTypes") {
      const known = vesselTypes[row.href];
      if (known) Object.assign(result, { ["title" + end]: known.title[language], ["text" + end]: known.text[language] });
    } else if (group === "reviews") {
      const known = reviews[row.name];
      if (known) Object.assign(result, { ["name" + end]: known.name[language], ["text" + end]: known.text[language] });
    } else {
      const known = saleSteps[row.title];
      if (known) Object.assign(result, { ["title" + end]: known.title[language], ["text" + end]: known.text[language] });
    }
  }
  return result;
}

export function withDefaultTranslations<T extends LandingRow>(group: Parameters<typeof defaultRowTranslations>[0], rows: T[]): T[] {
  return rows.map(row => {
    const defaults = defaultRowTranslations(group, row);
    const merged: LandingRow = { ...row };
    for (const [key, value] of Object.entries(defaults)) if (!filled(merged[key])) merged[key] = value;
    return merged as T;
  });
}

export function translatedRows<T extends LandingRow>(rows: T[], language: Language, keys: string[], required: string[]): T[] {
  if (language === "ru") return rows;
  const end = suffix[language];
  return rows.flatMap(row => {
    if (required.some(key => !filled(row[key + end]))) return [];
    return [{ ...row, ...Object.fromEntries(keys.map(key => [key, filled(row[key + end]) ?? row[key]])) } as T];
  });
}

export function foreignLanding(language: Foreign, saved: ForeignLanding | undefined, occasions: string[]): Required<ForeignLanding> {
  const base = intro[language];
  const lines = (value?: string[]) => value?.map(item => item.trim()).filter(Boolean);
  const mapped = occasions.flatMap(item => {
    const index = occasionSource.indexOf(item);
    return index < 0 ? [] : [base.occasions[index]];
  });
  return {
    introTitle: lines(saved?.introTitle)?.length ? lines(saved?.introTitle)! : base.introTitle,
    introText: filled(saved?.introText) ?? base.introText,
    occasions: lines(saved?.occasions)?.length ? lines(saved?.occasions)! : mapped,
    saleTitle: lines(saved?.saleTitle)?.length ? lines(saved?.saleTitle)! : base.saleTitle,
    saleText: filled(saved?.saleText) ?? base.saleText,
  };
}
