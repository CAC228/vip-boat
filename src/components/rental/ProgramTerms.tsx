import type { EditorialCard } from "@/data/editorial";
import type { Language } from "@/data/locale";
import { rub } from "@/lib/img";

export function ProgramTerms({ item, language }: { item: EditorialCard; language: Language }) {
  const { capacity, priceFrom, priceOld } = item;
  const labels = {
    ru: { from: "От", capacity: "Максимум гостей" },
    en: { from: "From", capacity: "Maximum guests" },
    zh: { from: "起价", capacity: "最多人数" },
  }[language];
  return <>
    {capacity ? <p>{labels.capacity} · {capacity}</p> : null}
    {priceFrom ? <p>{priceOld && priceOld > priceFrom ? <><del>{rub(priceOld)}</del>{" "}</> : null}{labels.from} {rub(priceFrom)}</p> : null}
  </>;
}
