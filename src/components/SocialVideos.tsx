import { readMediaSettings, readSite } from "@/lib/content";
import { ExternalMedia } from "./ExternalMedia";
import { Photo } from "./Photo";
import { mediaExamples } from "@/data/showcase";
import type { Language } from "@/data/locale";
import { t } from "@/i18n/messages";

export async function SocialVideos({ language = "ru" }: { language?: Language }) {
  const copy = t(language).home;
  const { social, reels = [] } = await readMediaSettings();
  const site = await readSite();
  const channel = site.socials.find(link => link.label === "ВКонтакте");
  if (!social && !channel && !reels.length) return null;
  return (
    <section className="social-videos" data-reels={reels.length ? "" : undefined}>
      <div>
        <h2 className="h2">{copy.socialTitle}</h2>
        {channel && <a className="btn btn--ghost" href={channel.href} target="_blank" rel="noreferrer">{copy.socialChannel}</a>}
      </div>
      {reels.length ? (
        <ul className="reels" aria-label={copy.videos}>
          {reels.map((src, index) => (
            <li key={src + index} className="reels__item">
              <ExternalMedia src={src} title={copy.video + " " + (index + 1)} language={language} />
            </li>
          ))}
        </ul>
      ) : social && <ExternalMedia src={social} title={copy.video} language={language}
        poster={social === mediaExamples.social ? <Photo src="meridian-381" sizes="(max-width: 860px) 90vw, 45vw" /> : undefined} />}
    </section>
  );
}
