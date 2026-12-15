import type { MediaSettings, Partner, SailingListing, VesselMedia } from "@/lib/content";

const assets = "/media/showcase/";
const storage = "https://storage.yandexcloud.net/vip-boat-images/";

export const azimutTour = "https://3dmytour.ru/3d/azimut62s/";
export const pierFilm = "https://storage.yandexcloud.net/ftp-upload/2025/08/2025-08-06_20_47_20250806_Rechnoj_jaht_klub_na_Petrovskoj_kose.mp4";
export const pierFilmSource = "https://tvspb.ru/programs/stories/3578176";
export const charismaSource = "https://nauyachts.com/ru/yachts/buy/charisma-ii/";
export const charismaPlans = [
  { title: "Флайбридж", photo: assets + "charisma-flybridge.webp" },
  { title: "Главная палуба", photo: assets + "charisma-main.webp" },
  { title: "Нижняя палуба", photo: assets + "charisma-lower.webp" },
];

export const vesselExamples: VesselMedia[] = [
  {
    slug: "meridian-381", tags: ["river", "flybridge"], photos: [],
    previewVideo: assets + "meridian-preview.mp4", video: assets + "meridian-tour.mp4",
    deckPlans: charismaPlans,
    pier: { name: "Крестовский остров, Южная дорога, 4", lat: 59.96668457, lon: 30.24732890 },
    pierVideo: pierFilm,
    descriptionBlocks: [{
      title: "Палуба и салон",
      text: "С флайбриджа открывается вид на набережные. За столом в закрытом салоне можно собраться всей компанией.",
      photo: "/media/meridian-381-salon-1-800.webp",
      table: [["На борту", "Характеристики"], ["Длина × ширина", "12 × 4 м"], ["Гостей", "До 11"], ["Кают", "3"]],
    }],
  },
  {
    slug: "moulin-rouge", tags: ["cabin", "toilet"], photos: [],
    pier: { name: "Набережная реки Мойки, 58", lat: 59.93271597, lon: 30.31511672 },
    pierVideo: pierFilm,
  },
];

export const sailingExamples: SailingListing[] = [{
  slug: "pauline", name: "Парусная яхта Pauline", capacity: 10, price: 5000, length: "9,41",
  description: "Pauline — парусная яхта Beason 31. Из кокпита открывается вид на залив, а в каюте есть стол и камбуз.",
  images: [assets + "pauline.webp", assets + "pauline-cockpit.webp"],
  en: { name: "Pauline sailing yacht", description: "Pauline is a Beason 31 sailing yacht. The cockpit looks out over the Gulf of Finland, and the cabin has a table and a galley." },
  zh: { name: "Pauline 帆船", description: "Pauline 是一艘 Beason 31 帆船。驾驶舱可眺望芬兰湾，船舱内设有餐桌和厨房。" },
}];

export const partnerExamples: Partner[] = [
  { slug: "vi-group", name: "VI Group", description: "Авторские закуски и банкетная подача на борту.",
    photos: [assets + "vi-group.webp"], video: storage + "vi-group-nakritiy.mp4",
    menus: { banquet: storage + "vi_group.pdf", reception: storage + "Меню фуршет 2025.pdf", lunch: "/menus/lunch.txt" } },
  { slug: "eva-catering", name: "EVA Catering", description: "Выездная кухня и сервировка для камерных праздников.",
    photos: [assets + "eva-catering.webp"], menus: { banquet: storage + "eva.pdf" } },
  { slug: "art-nuvo", name: "Art Nuvo", description: "Свадебные банкеты, мобильные фуршеты и праздничные торты.",
    photos: [assets + "art-nuvo.webp"], menus: { banquet: storage + "art_nuvo.pdf", reception: storage + "Арт Нуво Кейтеринг Фуршеты 2025 от 25 персон.pdf" } },
  { slug: "unity-group", name: "Unity Group", description: "Ресторанное меню для праздничного стола на воде.",
    photos: [assets + "unity-group.webp"], menus: { banquet: storage + "unity.pdf" } },
];

export const bocharovVideo = storage + "Аренда теплохода Политрук Бочаров в Санкт-Петербур.mp4";
export const mediaExamples: MediaSettings = {
  social: assets + "meridian-tour.mp4",
  reviews: "https://yandex.ru/maps/org/spbkater_ru/192123962816/reviews/",
  cruisePhotos: ["/media/politruk-bocharov-800.webp", assets + "bocharov-deck.webp", "/media/politruk-bocharov-salon-800.webp"],
  cruiseVideo: bocharovVideo,
};

export const moscowCruiseMedia = {
  cabinTour: azimutTour,
  cabinPhoto: "azimut-62-salon",
  video: bocharovVideo,
  pier: { name: "Вариант посадки — Крестовский остров, Южная дорога, 4. Точный причал согласуют при бронировании.", lat: 59.9667882, lon: 30.2473904 },
  pierVideo: pierFilm,
  deckPlan: charismaPlans[1].photo,
};
