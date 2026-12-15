import { homeHero, readSite } from "@/lib/content";
import type { Language } from "@/data/locale";
import { t } from "@/i18n/messages";
import { Photo } from "./Photo";
import { MediaCarousel } from "./MediaCarousel";
import { heroMediaType, heroPoster } from "@/lib/hero-media";

export async function Hero({ language = "ru" }: { language?: Language }) {
  const site = await readSite();
  const copy = t(language).home;
  const foreign = language === "ru" ? undefined : await homeHero(language);
  const valid = site.heroPhotos.filter(asset => heroMediaType(asset));
  const slides = valid.length ? valid : ["hero"];
  const videos = slides.map(asset => heroMediaType(asset) === "video" ? asset : null);
  const poster = heroPoster(slides);
  return (
    <section className="hero hero--carousel">
      <div className="hero__media absolute inset-0">
        <MediaCarousel label={copy.fleetLabel} language={language} autoplay backgroundVideos={videos} fallback={<Photo src="hero" sizes="100vw" priority />}
          frames={slides.map((asset, index) =>
          <Photo key={asset} src={videos[index] ? poster : asset} sizes="100vw" priority={index === 0} />
        )} />
      </div>
      <div className="hero__content">
        <p className="kicker">{foreign?.city ?? site.city}</p>
        <h1 className="hero__title">
          {foreign ? <span>{foreign.title}</span> : <>
            <span className="hero__title-small">{site.heroTitle[0]}</span>
            <span>{site.heroTitle[1]}</span>
          </>}
        </h1>
        <p className="hero__sub max-w-[540px] opacity-92 mb-9">{foreign?.description ?? site.heroText}</p>
        <div className="hero__cta flex flex-wrap gap-3.5">
          <a className="btn btn--solid" href="#catalog">{copy.choose}</a>
        </div>
      </div>
    </section>
  );
}
