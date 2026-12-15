import { readLanding } from "@/lib/content";
import type { Language } from "@/data/locale";
import { t } from "@/i18n/messages";
import { MediaCarousel } from "./MediaCarousel";
import { Photo } from "./Photo";

export async function Reasons({ language = "ru" }: { language?: Language }) {
  const { reasons } = await readLanding(language);
  if (!reasons.length) return null;
  const frames = reasons.map(r => (
        <article key={r.first + r.second} className="reason grid min-h-[80vh] border-t border-t-rule">
          <div className="reason__media min-h-[50vh]">
            <Photo src={r.image} sizes="(max-width: 860px) 100vw, 50vw" />
          </div>
          <div className="reason__body flex flex-col justify-center">
            <p className="kicker">{r.kicker}</p>
            <h2 className="reason__title font-display font-normal leading-[1.02] uppercase mb-6.5">
              {r.first}
              <br />
              {r.second}
            </h2>
            <p className="reason__text max-w-[520px] text-[17px] text-muted">{r.text}</p>
          </div>
        </article>
  ));
  return (
    <section className="reasons">
      <MediaCarousel frames={frames} label={t(language).home.reasonsLabel} language={language} className="reason-carousel" autoplay pauseOnHover={false} />
    </section>
  );
}
