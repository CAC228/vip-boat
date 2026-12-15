import { readMediaSettings, readSite, readLanding } from "@/lib/content";
import { Reveal } from "./Reveal";
import type { Language } from "@/data/locale";
import { t } from "@/i18n/messages";

export async function Reviews({ onVessel = false, language = "ru" }: { onVessel?: boolean; language?: Language }) {
  const { reviews } = await readLanding(language);
  const copy = t(language).reviews;
  if (!reviews.length) return null;
  const settings = await readMediaSettings();
  const reviewsUrl = settings.reviews || "https://yandex.ru/maps/?text=" + encodeURIComponent("Vip Boat vip-boat.ru " + (await readSite()).phone);
  return (
    <section className={onVessel ? "reviews reviews--vessel" : "reviews"}>
      {onVessel ? <h2 className="vessel-section-title">{copy.vessel}</h2> : <Reveal>
        <p className="kicker">{copy.kicker}</p>
        <h2 className="h2">{copy.title}</h2>
      </Reveal>}
      <ul className="reviews__grid grid grid-cols-2 gap-6 tablet:grid-cols-1">
        {reviews.map((r, i) => (
          <li key={r.name}>
            <Reveal delay={i * 120} className="review">
              <div className="text-brand tracking-[0.2em]" aria-label={copy.stars}>
                ★★★★★
              </div>
              <p>{r.text}</p>
              <b>{r.name}</b>
            </Reveal>
          </li>
        ))}
      </ul>
      {copy.translated && <p className="text-muted text-[13px] mt-3">{copy.translated}</p>}
      <a className="btn btn--ghost mt-5.5" href={reviewsUrl} target="_blank" rel="noreferrer">{copy.yandex}</a>
    </section>
  );
}
