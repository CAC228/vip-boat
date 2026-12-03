import { readSite } from "@/lib/content";
import { Photo } from "./Photo";
import { MediaCarousel } from "./MediaCarousel";

export async function Hero() {
  const site = await readSite();
  return (
    <section className="hero hero--carousel">
      <div className="hero__media">
        <MediaCarousel label="Флот Vip Boat" autoplay frames={site.heroPhotos.map((asset, index) =>
          <Photo key={asset} src={asset} sizes="100vw" priority={index === 0} />
        )} />
      </div>
      <div className="hero__content">
        <p className="kicker">{site.city}</p>
        <h1 className="hero__title">
          <span className="hero__title-small">{site.heroTitle[0]}</span>
          <span>{site.heroTitle[1]}</span>
        </h1>
        <p className="hero__sub">{site.heroText}</p>
        <div className="hero__cta">
          <a className="btn btn--solid" href="#catalog">Выбрать судно</a>
        </div>
      </div>
    </section>
  );
}
