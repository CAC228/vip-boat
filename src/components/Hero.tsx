import { readSite } from "@/lib/content";
import { Photo } from "./Photo";
import { MediaCarousel } from "./MediaCarousel";
import { heroMediaType, heroPoster } from "@/lib/hero-media";

export async function Hero() {
  const site = await readSite();
  const valid = site.heroPhotos.filter(asset => heroMediaType(asset));
  const slides = valid.length ? valid : ["hero"];
  const videos = slides.map(asset => heroMediaType(asset) === "video" ? asset : null);
  const poster = heroPoster(slides);
  return (
    <section className="hero hero--carousel">
      <div className="hero__media absolute inset-0">
        <MediaCarousel label="Флот Vip Boat" autoplay backgroundVideos={videos} fallback={<Photo src="hero" sizes="100vw" priority />}
          frames={slides.map((asset, index) =>
          <Photo key={asset} src={videos[index] ? poster : asset} sizes="100vw" priority={index === 0} />
        )} />
      </div>
      <div className="hero__content">
        <p className="kicker">{site.city}</p>
        <h1 className="hero__title">
          <span className="hero__title-small">{site.heroTitle[0]}</span>
          <span>{site.heroTitle[1]}</span>
        </h1>
        <p className="hero__sub max-w-[540px] opacity-92 mb-9">{site.heroText}</p>
        <div className="hero__cta flex flex-wrap gap-3.5">
          <a className="btn btn--solid" href="#catalog">Выбрать судно</a>
        </div>
      </div>
    </section>
  );
}
