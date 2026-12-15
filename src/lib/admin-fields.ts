import { serviceEditor, parseServices } from "./admin-calculators";
import { defaultCalculator, type CalculatorConfig, type ExtraService, type MinHoursRule } from "./estimate";
import { categoryRates, type VesselRates } from "./vessel-rates";
import { minHoursEditor, parseMinHoursRules, parseVesselRates, vesselRatesEditor } from "./admin-vessel-rates";
import { documents, isEditorialSection } from "@/data/editorial";
import { fleetSections } from "@/data/rental";
import { saleCategories } from "@/data/site";
import { vesselFilters } from "@/data/fleet-filters";
import { blockTable, editorGroup, escape, vesselEditors, InvalidInput } from "./admin-layout";
import { ZodError } from "zod";
import { photoKey } from "./media";
import { photoOrder } from "./admin-photo-order";
import type { VesselDeckPlan, VesselDescriptionBlock } from "@/data/types";
import { type Resource } from "./management";

type Kind = "text" | "number" | "decimal" | "area" | "lines" | "choice";
type Field = {
  key: string;
  label: string;
  kind: Kind;
  choices?: Record<string, string>;
  required?: boolean;
  range?: [number, number];
};
type Section = { title: string; fields: Field[] };
const field = (key: string, label: string, kind: Kind = "text", required = false): Field => ({
  key,
  label,
  kind,
  required,
});
const select = (key: string, label: string, choices: Record<string, string>): Field => ({
  key,
  label,
  kind: "choice",
  choices,
});
const panel = (title: string, ...fields: Field[]): Section => ({ title, fields });
const fleetChoices = Object.fromEntries(Object.entries(fleetSections).map(([k, v]) => [k, v.title]));
const addresses = panel(
  "Публикация",
  field("slug", "Адрес карточки латиницей", "text", true),
  select("published", "Видимость на сайте", { true: "Опубликовано", false: "Скрыто" }),
);
const title = field("name", "Название", "text", true);
const description = field("description", "Описание", "area");
const fullCopy = panel("Подробности карточки", field("bodyRu", "Полное описание на русском", "area"),
  field("specifications", "Характеристики, по одной в строке", "lines"),
  field("faqRu", "Вопросы и ответы на русском. Ответ пишите со следующей строки, между вопросами оставляйте пустую строку", "area"));
const foreign = { en: "English", zh: "中文" } as const;
const foreignCopy = (language: keyof typeof foreign) => panel(foreign[language] + " · подробности",
  field(language + ".body", "Полное описание · " + foreign[language], "area"),
  field(language + ".specifications", "Характеристики · " + foreign[language] + ", по одной в строке", "lines"),
  field(language + ".faq", "Вопросы и ответы · " + foreign[language] + ". Ответ со следующей строки, между вопросами пустая строка", "area"));
const vesselLanguage = (language: keyof typeof foreign) => panel(
  foreign[language] + (language === "zh" ? " · без китайского описания судно не показывается на китайской версии" : ""),
  field(language + ".name", "Название · " + foreign[language]),
  field(language + ".description", "Описание · " + foreign[language], "area"),
  field(language + ".amenities", "Удобства · " + foreign[language] + ", по одному в строке", "lines"),
  field(language + ".pier", "Причал · " + foreign[language]),
);
const translated = (language: string, label: string) =>
  panel(
    label,
    field("name." + language, "Название", "text", language === "ru"),
    field("description." + language, "Описание", "area", language === "ru"),
    field("duration." + language, "Продолжительность"),
  );
const article = [
  addresses,
  translated("ru", "Русский"),
  translated("en", "English"),
  translated("zh", "中文"),
  panel("Материалы", field("image", "Обложка", "text", true), field("menu", "Ссылка на меню")),
  fullCopy,
  foreignCopy("en"),
  foreignCopy("zh"),
  panel("Стоимость и гости", field("priceFrom", "Стоимость от, ₽", "number"), field("priceOld", "Цена до скидки, ₽", "number"),
    field("capacity", "Максимум гостей", "number")),
];
const programPhotos = field("photos", "Фотографии программы, по одной в строке", "lines");
const cruiseCopy = (key: string, label: string, kind: Kind = "area") => [
  field(key + ".ru", label, kind), field(key + ".en", label + " · EN", kind), field(key + ".zh", label + " · 中文", kind),
];
const fee = (key: string, name: string) => field(key, name, "number", true);
const hoursField = (key: string, label: string): Field => ({
  ...field(key, label, "number", true),
  range: [1, 24],
});
const multiplier = (key: string, name: string) => field(key, name, "decimal", true);
const sections: Partial<Record<Resource, Section[]>> = {
  vessels: [
    addresses,
    panel(
      "Основное",
      title,
      select("section", "Категория", fleetChoices),
      field("capacity", "Гостей на борту", "number", true),
      field("length", "Длина, м"),
      fee("price", "Тариф за час, ₽"),
      field("priceOld", "Цена до скидки, ₽/ч", "number"),
      description,
      field("amenities", "Удобства, по одному в строке", "lines"),
      { ...field("catalogRating", "Оценка в каталоге от 1 до 5", "decimal"), range: [1, 5] },
      select("companyReviews", "Отзывы о VIP Boat в карточке", { false: "Скрыть", true: "Показать" }),
    ),
    fullCopy,
    vesselLanguage("en"),
    foreignCopy("en"),
    vesselLanguage("zh"),
    foreignCopy("zh"),
    panel(
      "Компоновка",
      select("configuration.decks", "Палубы", { "": "Не указано", "1": "Одна", "2": "Две" }),
      select("configuration.premium", "Премиум", { "": "Не указано", true: "Да", false: "Нет" }),
      ...Object.entries({
        banquet: "Мест на банкете",
        buffet: "Мест на фуршете",
        tables: "Столы",
        chairs: "Стулья",
      }).map(([k, v]) => field("configuration." + k, v, "number")),
    ),
    panel(
      "Фото и видео",
      field("photos", "Фотографии экстерьера, по одной в строке", "lines"),
      field("interiorPhotos", "Фотографии интерьера", "lines"),
      field("previewVideo", "Превью, MP4 или WebM"),
      field("video", "Видеообзор, файл или ссылка VK/RuTube"),
      field("tour", "3D-тур, ссылка HTTPS"),
    ),
    panel(
      "Причал",
      field("pier.name", "Название причала"),
      field("pier.lat", "Широта", "decimal"),
      field("pier.lon", "Долгота", "decimal"),
      field("pierVideo", "Видеообзор причала"),
    ),
  ],
  partners: [
    addresses,
    panel(
      "Партнёр",
      title,
      description,
      field("en.name", "Название · English"),
      field("en.description", "Описание · English", "area"),
      field("zh.name", "Название · 中文"),
      field("zh.description", "Описание · 中文", "area"),
      field("photos", "Фотографии, по одной в строке", "lines"),
      field("video", "Видеообзор"),
    ),
    panel(
      "Меню",
      field("menus.banquet", "Банкетное меню"),
      field("menus.reception", "Фуршетное меню"),
      field("menus.lunch", "Обеды"),
    ),
  ],
  sales: [
    addresses,
    panel(
      "Предложение",
      title,
      select("category", "Раздел продажи", saleCategories),
      field("meta", "Характеристики", "text", true),
      field("price", "Цена", "text", true),
      field("image", "Фотография", "text", true),
      field("href", "Ссылка на предложение", "text", true),
    ),
    panel(
      "Страница яхты",
      field("builder", "Верфь"),
      field("model", "Модель"),
      field("year", "Год", "number"),
      field("length", "Длина, м", "decimal"),
      field("priceEur", "Цена в евро для поисковиков", "number"),
      field("description", "Описание. Жирный текст — **так**, абзацы через пустую строку", "area"),
      field("specifications", "Характеристики, по одной в строке: Название — значение", "lines"),
      field("photos", "Фотографии, по одной в строке: сначала экстерьер, потом интерьер", "lines"),
      field("interiorPhotos", "Из них интерьер, по одной в строке", "lines"),
      field("planLines", "Схемы палуб, по одной в строке: Название | Name | 名称 | ссылка на схему", "lines"),
      field("videoLink", "Ссылка на видео"),
    ),
    ...(["en", "zh"] as const).map(language => panel(
      foreign[language] + (language === "zh" ? " · без китайского описания страница яхты не показывается на китайской версии" : ""),
      field(language + ".name", "Название · " + foreign[language]),
      field(language + ".meta", "Краткие характеристики · " + foreign[language]),
      field(language + ".price", "Цена · " + foreign[language]),
      field(language + ".description", "Описание · " + foreign[language], "area"),
      field(language + ".specifications", "Характеристики · " + foreign[language] + ", по одной в строке", "lines"),
    )),
  ],
  routes: [...article, panel("Видео и схема маршрута",
    field("video", "Видеообзор маршрута, MP4/WebM или ссылка VK/RuTube"), field("routeMap", "Схема маршрута, изображение"), programPhotos)],
  events: [...article, panel("Фото и видео", programPhotos, field("video", "Видеообзор мероприятия"))],
  catering: [...article, panel("Фото и видео", programPhotos, field("video", "Видеообзор программы"))],
  cruises: [...article,
    panel("Галерея круиза",
      select("mediaMode", "Если фото второй галереи или видео не заданы", { own: "Использовать только материалы этого круиза", shared: "Взять недостающие из раздела «Медиа и документы»" }),
      field("placePhotos", "Посещаемые места, по одной фотографии в строке", "lines"),
      ...cruiseCopy("galleryTitle", "Название второй галереи", "text"),
      field("galleryPhotos", "Фотографии второй галереи, по одной в строке", "lines"),
      field("cabinTour", "3D-тур каюты, ссылка HTTPS")),
    panel("Программа и каюта", ...cruiseCopy("cabinDescription", "Описание каюты"), field("cabinPhoto", "Фотография каюты"),
      ...cruiseCopy("included", "Что входит, по одному пункту в строке"),
      field("video", "Видеообзор круиза, MP4/WebM или ссылка VK/RuTube")),
    panel("Причал отправления", field("pier.name", "Название или адрес причала"),
      field("pier.lat", "Широта", "decimal"), field("pier.lon", "Долгота", "decimal"), field("pierVideo", "Видеообзор причала")),
    panel("Схемы", field("routeMap", "Схема маршрута, изображение"), field("deckPlan", "Планировка судна, изображение")),
  ],
  site: [
    panel(
      "Первый экран",
      field("city", "Город", "text", true),
      field("heroTitle.0", "Верхняя строка заголовка", "text", true),
      field("heroTitle.1", "Основная строка заголовка", "text", true),
      field("heroText", "Подзаголовок", "area", true),
      field("en.city", "Город · English"),
      field("en.heroTitle", "Заголовок · English"),
      field("en.heroText", "Подзаголовок · English", "area"),
      field("zh.city", "Город · 中文"),
      field("zh.heroTitle", "Заголовок · 中文"),
      field("zh.heroText", "Подзаголовок · 中文", "area"),
      field("heroPhotos", "Кадры слайдера · фото или видео MP4/WebM, по одному в строке", "lines", true),
    ),
    panel(
      "Контакты",
      field("phone", "Телефон", "text", true),
      field("email", "Электронная почта"),
      field("socialLines", "Соцсети, название и ссылка через |", "lines"),
    ),
  ],
  media: [
    panel("Главная", field("social", "Видео на главной"),
      field("reels", "Вертикальные видео внизу главной (как рилсы), по одному в строке", "lines"),
      field("reviews", "Отзывы в Яндекс Картах")),
    panel(
      "Круизы",
      field("cruisePhotos", "Фотографии круизов, по одной в строке", "lines"),
      field("cruiseVideo", "Видео круизов"),
    ),
    panel("Документы", ...Object.entries(documents).map(([k, v]) => field("documents." + k, v))),
  ],
  landing: [
    panel(
      "Вступление",
      field("introTitle", "Заголовок, две строки", "lines", true),
      field("introText", "Текст", "area", true),
      field("occasions", "Поводы, по одному в строке", "lines"),
    ),
    panel(
      "Продажа яхт",
      field("saleTitle", "Заголовок, две строки", "lines", true),
      field("saleText", "Текст", "area", true),
      field("saleImage", "Фотография", "text", true),
    ),
    ...(["en", "zh"] as const).map(language => panel(
      foreign[language] + " · пустые поля заменяются стандартным переводом",
      field(language + ".introTitle", "Заголовок вступления, две строки", "lines"),
      field(language + ".introText", "Текст вступления", "area"),
      field(language + ".occasions", "Поводы, по одному в строке", "lines"),
      field(language + ".saleTitle", "Заголовок продажи, две строки", "lines"),
      field(language + ".saleText", "Текст продажи", "area"),
    )),
  ],
  pricing: [
    panel(
      "Длительность аренды",
      hoursField("minHours", "Минимум часов"),
      hoursField("maxHours", "Максимум часов"),
    ),
    panel(
      "Коэффициенты стандартного календаря",
      multiplier("peak", "Высокий сезон · 10 июня — 5 июля"),
      multiplier("season", "Сезон · 22 мая — 13 сентября"),
      multiplier("weekend", "Пятница — воскресенье"),
      multiplier("evening", "До 08:00 и с 18:00"),
    ),
    panel(
      "Кейтеринг",
      select("buffetEnabled", "Фуршет", { true: "Доступен", false: "Скрыт" }),
      select("banquetEnabled", "Банкет", { true: "Доступен", false: "Скрыт" }),
      fee("buffetPerGuest", "Фуршет, ₽ с гостя"),
      fee("buffetMinimum", "Минимум за фуршет, ₽"),
      fee("banquetPerGuest", "Банкет, ₽ с гостя"),
      fee("banquetMinimum", "Минимум за банкет, ₽"),
    ),
  ],
};

export function editorValidation(group: Resource, error: unknown) {
  if (error instanceof InvalidInput) return error;
  if (!(error instanceof ZodError) || !["routes", "cruises", "site"].includes(group)) return;
  const keys = new Set(sections[group]?.flatMap(section => section.fields.map(f => f.key)));
  const fields = new Map<string, string>();
  for (const issue of error.issues) {
    const key = issue.path.filter(part => typeof part !== "number").join(".");
    if (!keys.has(key)) return;
    const row = key === "heroPhotos" && typeof issue.path[1] === "number" ? `Строка ${issue.path[1] + 1}. ` : "";
    if (!fields.has(key)) fields.set(key, row + issue.message);
  }
  if (fields.size) return new InvalidInput("Исправьте отмеченные поля и сохраните ещё раз.", undefined, fields);
}

type ObjectData = Record<string, unknown>;
function child(value: unknown, key: string) {
  return value && typeof value === "object" ? (value as ObjectData)[key] : undefined;
}
const read = (row: ObjectData, path: string) => path.split(".").reduce<unknown>(child, row);
const lines = (raw: string) =>
  raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
const strings = (raw: unknown) => (Array.isArray(raw) ? raw.map(String) : []);
const stamp = (name: string, value: string) =>
  '<input type="hidden" name="' + name + '" value="' + escape(value) + '">';

const repeating = {
  reasons: {
    title: "Преимущества",
    columns: {
      kicker: "Надзаголовок",
      first: "Первая строка",
      second: "Вторая строка",
      text: "Текст",
      image: "Фотография",
      kickerEn: "Надзаголовок · English",
      firstEn: "Первая строка · English",
      secondEn: "Вторая строка · English",
      textEn: "Текст · English",
      kickerZh: "Надзаголовок · 中文",
      firstZh: "Первая строка · 中文",
      secondZh: "Вторая строка · 中文",
      textZh: "Текст · 中文",
    },
  },
  vesselTypes: { title: "Категории флота", columns: { title: "Название", text: "Текст", href: "Ссылка",
    titleEn: "Название · English", textEn: "Текст · English", titleZh: "Название · 中文", textZh: "Текст · 中文" } },
  reviews: { title: "Отзывы", columns: { name: "Имя гостя", text: "Отзыв",
    nameEn: "Имя · English", textEn: "Отзыв · English", nameZh: "Имя · 中文", textZh: "Отзыв · 中文" } },
  saleSteps: { title: "Этапы покупки", columns: { title: "Название", text: "Описание",
    titleEn: "Название · English", textEn: "Описание · English", titleZh: "Название · 中文", textZh: "Описание · 中文" } },
};
function repeatValues(group: string, keys: string[], form: URLSearchParams) {
  return form
    .getAll(group + "." + keys[0])
    .map((_, i) => Object.fromEntries(keys.map((k) => [k, form.getAll(group + "." + k)[i]?.trim() ?? ""])))
    .filter((row) => Object.values(row).some(Boolean));
}
const catalogRepeats = {
  materials: { title: "Меню и дополнительные материалы", columns: { title: "Название", text: "Описание", photo: "Фотография", href: "Ссылка" } },
  guestReviews: { title: "Отзывы гостей", columns: { name: "Имя гостя", text: "Отзыв", rating: "Оценка от 1 до 5" } },
};
function repeatEditors(data: ObjectData, draft?: URLSearchParams, sections: Record<string, {title: string; columns: Record<string, string>}> = repeating) {
  return Object.entries(sections)
    .map(([group, spec]) => {
      const row = (values: ObjectData) =>
        "<div data-editor-row>" +
        Object.entries(spec.columns)
          .map(
            ([k, label]) =>
              "<label>" +
              label +
              (k === "text" || k === "textEn" || k === "textZh"
                ? '<textarea name="' +
                  group +
                  "." +
                  k +
                  '">' +
                  escape(String(values[k] ?? "")) +
                  "</textarea>"
                : '<input ' + (k === "rating" ? 'type="number" min="1" max="5" ' : '') + 'name="' + group + "." + k + '" value="' + escape(String(values[k] ?? "")) + '">') +
              "</label>",
          )
          .join("") +
        '<button type="button" data-editor-action="remove">Удалить строку</button></div>';
      const values: ObjectData[] = draft
        ? repeatValues(group, Object.keys(spec.columns), draft)
        : (data[group] as ObjectData[]) || [];
      return editorGroup(group, spec.title,
        "<div data-editor-rows>" +
        values.map(row).join("") +
        "</div><template>" +
        row({}) +
        '</template><button type="button" data-editor-action="add">Добавить строку</button>', "data-editor"
      );
    });
}
export function renderFields(
  group: Resource,
  row: ObjectData,
  draft?: URLSearchParams,
  invalid?: InvalidInput,
  category: CalculatorConfig = defaultCalculator,
) {
  const values = { ...row };
  if (group === "vessels") {
    const interior = new Set(strings(row.interiorImages).map(photoKey));
    values.photos = strings(row.images).filter((p) => !interior.has(photoKey(p)));
    values.interiorPhotos = row.interiorImages;
    values.tour = row.tourUrl;
  }
  if (group === "site" && Array.isArray(row.socials))
    values.socialLines = row.socials.map((s) => s.label + " | " + s.href);
  if (group === "sales" && Array.isArray(row.deckPlans))
    values.planLines = (row.deckPlans as ObjectData[]).map((p) => [p.title, p.titleEn ?? "", p.titleZh ?? "", p.photo].join(" | "));
  let firstError = true;
  function control(f: Field) {
    const raw = read(values, f.key);
    const value = draft?.get(f.key) ?? (Array.isArray(raw) ? raw.join("\n") : String(raw ?? ""));
    const message = invalid?.fields?.get(f.key);
    const errorId = "error-" + f.key;
    const invalidProps = message ? ` aria-invalid="true" aria-describedby="${errorId}"${firstError ? " autofocus" : ""}` : "";
    if (message) firstError = false;
    const props =
      ' name="' +
      f.key +
      '"' +
      invalidProps +
      (f.required ? " required" : "") +
      (f.range ? ` min="${f.range[0]}" max="${f.range[1]}"` : "") +
      (f.key === "slug" && row.slug ? " readonly" : "");
    const label = (message ? '<div class="invalid-field grid gap-1 min-w-0 text-[#892f23]">' : "") + "<label>" + escape(f.label);
    const end = message ? `</label><small id="${errorId}">${escape(message)}</small></div>` : "</label>";
    if (f.choices)
      return (
        label +
        "<select" +
        props +
        ">" +
        Object.entries(f.choices)
          .map(
            ([id, name]) =>
              '<option value="' +
              escape(id) +
              '"' +
              (id === value ? " selected" : "") +
              ">" +
              escape(name) +
              "</option>",
          )
          .join("") +
        "</select>" + end
      );
    if (f.key === "heroPhotos")
      return label + "<textarea" + props + ' data-hero-slides rows="4" spellcheck="false">\n' + escape(value) + "</textarea>" + end
        + "<small>Скопируйте ссылку в медиатеке. Вставка ссылки заменяет текущую строку. Для нового кадра начните пустую строку.</small>";
    if (f.kind === "area" || f.kind === "lines") {
      const area = label + "<textarea" + props + ' rows="3">\n' + escape(value) + "</textarea>" + end;
      return group === "vessels" && (f.key === "photos" || f.key === "interiorPhotos")
        ? photoOrder(f.key, lines(value), area)
        : area;
    }
    const numeric = f.kind === "number" || f.kind === "decimal";
    return (
      label +
      "<input" +
      props +
      (numeric ? ' type="number" step="' + (f.kind === "number" ? "1" : "any") + '"' : "") +
      ' value="' +
      escape(value) +
      '">' + end
    );
  }
  const formSections = (sections[group] ?? []).map((s) => {
    const help = group === "vessels" && s.fields[0].key === "photos"
      ? '<p class="photo-order-hint" data-photo-order-help hidden>Перетащите фото за миниатюру или воспользуйтесь стрелками.</p>'
      : "";
    const body = help + '<div class="fields">' + s.fields.map(control).join("") + "</div>";
    return editorGroup(s.fields[0].key.replaceAll(".", "-"), s.title, body);
  });
  if (group === "pricing") {
    formSections.unshift(serviceEditor(row.extras as ExtraService[], draft));
    const standard = categoryRates({ ...(row as unknown as CalculatorConfig), rates: null });
    formSections.push(
      vesselRatesEditor(row.rates as VesselRates | null | undefined, standard, draft, "pricing"),
      minHoursEditor(row.minHoursRules as MinHoursRule[] | undefined, draft),
    );
  }
  if (group === "landing") formSections.push(...repeatEditors(row, draft));
  if (group === "vessels" || isEditorialSection(group)) formSections.push(...repeatEditors(row, draft, catalogRepeats));
  if (group === "vessels") {
    const vessel = {
      descriptionBlocks: row.descriptionBlocks as VesselDescriptionBlock[],
      deckPlans: row.deckPlans as VesselDeckPlan[],
    };
    formSections.splice(2, 0, vesselRatesEditor(row.rentalRates as VesselRates | null | undefined, categoryRates(category), draft));
    formSections.push(
      editorGroup("tags", "Фильтры каталога", vesselTags(row, draft), 'class="tags"'),
      ...vesselEditors(vessel, draft, invalid),
    );
  }
  const index = formSections.length >= 4
    ? '<div class="edit-tools"><details class="section-jump min-w-0"><summary>Разделы формы</summary><nav aria-label="Разделы формы">' +
      formSections.map((s) => `<a href="#${s.target}">${escape(s.title)}</a>`).join("") +
      '</nav></details><button type="submit" class="secondary">Сохранить изменения</button></div>'
    : "";
  return index + formSections.map((s) => s.html).join("");
}

function vesselTags(row: ObjectData, draft?: URLSearchParams) {
  const tags = draft ? draft.getAll("tags") : strings(row.tags);
  const selectedSection = draft?.get("section") ?? row.section ?? "arenda-yachty";
  return Object.entries(vesselFilters)
    .map(([section, choices]) =>
      choices.length
        ? '<div data-tags="' +
          section +
          '"' +
          (section === selectedSection ? "" : " hidden") +
          ">" +
          choices
            .map(
              (tag) =>
                '<label><input type="checkbox" name="tags" value="' +
                escape(tag.id) +
                '"' +
                (tags.includes(tag.id) ? " checked" : "") +
                (section === selectedSection ? "" : " disabled") +
                "> " +
                escape(tag.text.ru) +
                "</label>",
            )
            .join("") +
          "</div>"
        : "",
    )
    .join("");
}

export function parseFields(group: Resource, form: URLSearchParams) {
  if (group === "pricing" && form.get("inherit") === "1") return { inherit: true };
  if (group === "pricing" && !form.has("calculatorEditor")) {
    const oldKeys = [
      "peak",
      "season",
      "weekend",
      "evening",
      "serving",
      "decor",
      "photographer",
      "buffetPerGuest",
      "buffetMinimum",
      "banquetPerGuest",
      "banquetMinimum",
    ];
    return Object.fromEntries(
      oldKeys
        .filter((key) => form.has(key))
        .map((key) => [key, form.get(key)?.trim() ? Number(form.get(key)) : null]),
    );
  }
  const output: ObjectData = {};
  for (const section of sections[group] ?? [])
    for (const f of section.fields) {
      const raw = form.get(f.key)?.trim() ?? "";
      let value: unknown = raw;
      if (f.kind === "lines") value = lines(raw);
      if (f.kind === "number" || f.kind === "decimal" || f.key === "configuration.decks")
        value = raw === "" ? undefined : Number(raw);
      if (
        f.key === "published" ||
        f.key === "companyReviews" ||
        f.key === "configuration.premium" ||
        f.key === "buffetEnabled" ||
        f.key === "banquetEnabled"
      )
        value = raw === "" ? undefined : raw === "true";
      const [parent, key] = f.key.split(".");
      if (key) {
        const nested = (output[parent] ??= {}) as ObjectData;
        if (value !== "" && value !== undefined) nested[key] = value;
      } else output[parent] = value;
    }
  for (const language of ["en", "zh"]) {
    const copy = output[language];
    if (!copy || typeof copy !== "object") continue;
    for (const [key, value] of Object.entries(copy as ObjectData)) if (Array.isArray(value) && !value.length) delete (copy as ObjectData)[key];
  }
  if (group === "pricing") {
    output.extras = parseServices(form);
    if (form.has("rateMode")) output.rates = parseVesselRates(form);
    const rules = parseMinHoursRules(form);
    if (rules) output.minHoursRules = rules;
  }
  if (group === "vessels" || isEditorialSection(group)) {
    output.materials = repeatValues("materials", Object.keys(catalogRepeats.materials.columns), form);
    output.guestReviews = repeatValues("guestReviews", Object.keys(catalogRepeats.guestReviews.columns), form)
      .map(row => ({ ...row, rating: Number(row.rating) }));
  }
  if (group === "vessels") {
    if (form.has("rateMode")) output.rentalRates = parseVesselRates(form);
    const { photos, interiorPhotos, tour } = output;
    delete output.photos;
    delete output.interiorPhotos;
    delete output.tour;
    output.priceOld ??= null;
    output.catalogRating ??= null;
    output.companyReviews ??= false;
    const inside = new Map(strings(interiorPhotos).map((p) => [photoKey(p), p]));
    const all = new Map([...strings(photos), ...inside.values()].map((p) => [photoKey(p), p]));
    output.images = [...all.values()];
    output.interiorImages = [...all].filter(([key]) => inside.has(key)).map(([, value]) => value);
    output.tourUrl = tour;
    output.tags = form.getAll("tags");
    if (!Object.keys(output.pier as ObjectData).length) output.pier = null;
    output.descriptionBlocks = form
      .getAll("blockTitle")
      .map((title, i) => ({
        title: title.trim(),
        text: form.getAll("blockText")[i]?.trim(),
        titleEn: form.getAll("blockTitleEn")[i]?.trim() || undefined,
        textEn: form.getAll("blockTextEn")[i]?.trim() || undefined,
        titleZh: form.getAll("blockTitleZh")[i]?.trim() || undefined,
        textZh: form.getAll("blockTextZh")[i]?.trim() || undefined,
        photo: form.getAll("blockPhoto")[i]?.trim(),
        table: blockTable(form.getAll("blockTable")[i] ?? "", i),
      }))
      .filter((b) => b.title || b.text || b.photo || b.table);
    output.deckPlans = form
      .getAll("planTitle")
      .map((title, i) => ({ title: title.trim(), titleEn: form.getAll("planTitleEn")[i]?.trim() || undefined, titleZh: form.getAll("planTitleZh")[i]?.trim() || undefined, photo: form.getAll("planPhoto")[i]?.trim() }))
      .filter((p) => p.title || p.photo);
  } else if (group === "sales") {
    output.deckPlans = strings(output.planLines).map((line) => {
      const parts = line.split("|").map((part) => part.trim());
      const photo = parts.pop() ?? "";
      const [title = "", titleEn, titleZh] = parts;
      return { title, ...(titleEn && { titleEn }), ...(titleZh && { titleZh }), photo };
    });
    delete output.planLines;
  } else if (group === "landing") {
    for (const [key, spec] of Object.entries(repeating))
      output[key] = repeatValues(key, Object.keys(spec.columns), form);
  } else if (group === "site") {
    output.heroTitle = [child(output.heroTitle, "0"), child(output.heroTitle, "1")];
    output.socials = strings(output.socialLines).map((line) => {
      const at = line.indexOf("|");
      return { label: at < 0 ? "" : line.slice(0, at).trim(), href: line.slice(at + 1).trim() };
    });
    delete output.socialLines;
  } else if (["routes", "catering", "events", "cruises"].includes(group)) {
    if (group === "cruises" && !Object.keys(output.pier as ObjectData).length) delete output.pier;
    const localizedKeys = group === "cruises" ? ["name", "description", "duration", "galleryTitle", "cabinDescription", "included"] : ["name", "description", "duration"];
    for (const key of localizedKeys) {
      const loc = output[key] as ObjectData;
      if (key !== "name" && key !== "description" && !Object.keys(loc).length) {
        delete output[key];
        continue;
      }
      loc.en ??= loc.ru;
      loc.zh ??= loc.ru;
    }
  }
  return output;
}
export { stamp };
