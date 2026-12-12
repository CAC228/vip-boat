import { readLanding } from "@/lib/content";
import { MediaCarousel } from "./MediaCarousel";
import { Photo } from "./Photo";

export async function Reasons() {
  const { reasons } = await readLanding();
  if (!reasons.length) return null;
  const frames = reasons.map(r => (
        <article key={r.first + r.second} className="reason">
          <div className="reason__media">
            <Photo src={r.image} sizes="(max-width: 860px) 100vw, 50vw" />
          </div>
          <div className="reason__body">
            <p className="kicker">{r.kicker}</p>
            <h2 className="reason__title">
              {r.first}
              <br />
              {r.second}
            </h2>
            <p className="reason__text">{r.text}</p>
          </div>
        </article>
  ));
  return (
    <section className="reasons">
      <MediaCarousel frames={frames} label="Прогулки с Vip Boat" className="reason-carousel" autoplay pauseOnHover={false} />
    </section>
  );
}
