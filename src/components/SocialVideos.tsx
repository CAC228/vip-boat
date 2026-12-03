import { readMediaSettings, readSite } from "@/lib/content";
import { ExternalMedia } from "./ExternalMedia";
import { Photo } from "./Photo";
import { mediaExamples } from "@/data/showcase";

export async function SocialVideos() {
  const { social } = await readMediaSettings();
  const site = await readSite();
  const channel = site.socials.find(link => link.label === "ВКонтакте");
  if (!social && !channel) return null;
  return (
    <section className="social-videos">
      <div>
        <h2 className="h2">Смотрите прогулки и суда</h2>
        {channel && <a className="btn btn--ghost" href={channel.href} target="_blank" rel="noreferrer">Vip Boat ВКонтакте ↗</a>}
      </div>
      {social && <ExternalMedia src={social} title="Видео Vip Boat"
        poster={social === mediaExamples.social ? <Photo src="meridian-381" sizes="(max-width: 860px) 90vw, 45vw" /> : undefined} />}
    </section>
  );
}
