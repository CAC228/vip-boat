import { site } from "@/data/site";
import { readMediaSettings } from "@/lib/content";
import { ExternalMedia } from "./ExternalMedia";

export async function SocialVideos() {
  const { social } = await readMediaSettings();
  const channel = site.socials.find(link => link.label === "ВКонтакте");
  if (!social && !channel) return null;
  return (
    <section className="social-videos">
      <div>
        <h2 className="h2">Смотрите прогулки и суда</h2>
        {channel && <a className="btn btn--ghost" href={channel.href} target="_blank" rel="noreferrer">Vip Boat ВКонтакте ↗</a>}
      </div>
      {social && <ExternalMedia src={social} title="Видео Vip Boat" />}
    </section>
  );
}
