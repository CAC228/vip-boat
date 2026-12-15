import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { InteriorHeading } from "@/components/rental/InteriorHeading";
import { isLanguage, languages, localized, type Language } from "@/data/locale";
import { t } from "@/i18n/messages";
import "./site.css";

const names: Record<Language, string> = { ru: "Русский", en: "English", zh: "简体中文" };

async function pageLanguage(): Promise<Language> {
  const value = (await headers()).get("x-vip-language") ?? "ru";
  return isLanguage(value) ? value : "ru";
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${t(await pageLanguage()).notFound.title} | Vip Boat` };
}

export default async function GlobalNotFound() {
  const language = await pageLanguage();
  const copy = t(language).notFound;
  return (
    <html lang={language === "zh" ? "zh-Hans" : language}>
      <body>
        <main>
          <InteriorHeading title={copy.title} subtitle={copy.text} home={{ href: localized(language), label: copy.home }} />
          <div className="interior-content">
            <Link href={localized(language, "/arenda-yachty")} className="btn btn--solid" prefetch={false}>{copy.catalogue}</Link>
            <nav className="locale-switch" aria-label={copy.language}>
              {languages.filter(item => item !== language).map(item => {
                const tag = item === "zh" ? "zh-Hans" : item;
                return <Link key={item} href={localized(item)} lang={tag} hrefLang={tag} prefetch={false}>{names[item]}</Link>;
              })}
            </nav>
          </div>
        </main>
      </body>
    </html>
  );
}
