import type { Language } from "@/data/locale";

export function CatalogRating({ value, language }: { value?: number | null; language: Language }) {
  if (!value) return null;
  const label = { ru: "Оценка в каталоге", en: "Fleet rating", zh: "船只评分" }[language] + " · " + value + "/5";
  return <span className="fleet-rating whitespace-nowrap" role="img" aria-label={label} title={label}>★ {value}/5</span>;
}
