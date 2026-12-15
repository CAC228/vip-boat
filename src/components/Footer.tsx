import Link from "next/link";
import { categories, extraNav, topNav } from "@/data/site";
import { documents } from "@/data/editorial";
import { interfaceText, localized, type Language } from "@/data/locale";
import { EnquireForm } from "./EnquireForm";
import { LanguageSwitch } from "./LanguageSwitch";
import { socialLabel, t } from "@/i18n/messages";

import { readSite } from "@/lib/content";

export async function Footer({ language }: { language: Language }) {
  const site = await readSite();
  const copy = interfaceText[language];
  const catalogue = language === "ru" ? categories : [
    { label: copy.yachts, href: localized(language, "/arenda-yachty") },
    { label: copy.boats, href: localized(language, "/arenda-catera") },
    { label: copy.ships, href: localized(language, "/arenda-teplohoda") },
    { label: copy.sailing, href: localized(language, "/arenda-parusnyh-yacht") },
  ];
  const sections = t(language).pages;
  const pages = language === "ru" ? [...topNav, ...extraNav] : [
    { label: copy.cruises, href: localized(language, "/cruises") },
    { label: copy.catering, href: localized(language, "/catering") },
    { label: copy.routes, href: localized(language, "/routes") },
    { label: t(language).home.events, href: localized(language, "/events") },
    { label: sections["prodazha-yacht"].title, href: localized(language, "/prodazha-yacht") },
    { label: sections.sudovladeltsam.title, href: localized(language, "/sudovladeltsam") },
    { label: copy.contact, href: localized(language, "/contacts") },
  ];
  return (
    <footer className="footer" id="contacts">
      <div className="footer__top grid gap-columns pb-17.5 border-b border-b-rule">
        <div className="footer__form">
          <h2 className="h2">{copy.enquiry}</h2>
          <EnquireForm language={language} />
        </div>

        <div className="footer__contacts flex flex-col gap-2.5 text-[15px]">
          <h3>{copy.contact}</h3>
          <a href={site.phoneHref} className="footer__phone font-display text-[34px]">
            {site.phone}
          </a>
          {site.email && <a href={`mailto:${site.email}`}>{site.email}</a>}
          <ul className="footer__socials flex gap-4.5 flex-wrap mt-3.5 text-[13px] tracking-[0.08em]">
            {site.socials.map((s) => (
              <li key={s.label}>
                <a href={s.href} target="_blank" rel="noopener noreferrer">
                  {socialLabel(s.label, language)}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="footer__dir grid grid-cols-3 gap-10 py-15 tablet:grid-cols-2">
        <div>
          <h3>{copy.fleet}</h3>
          {catalogue.map((c) => (
            <Link key={c.href} href={c.href} prefetch={false}>
              {c.label}
            </Link>
          ))}
          <Link href={localized(language, "/izbrannoe")} prefetch={false}>{copy.favorites}</Link>
        </div>
        <div>
          <h3>{copy.menu}</h3>
          {pages.map((c) => (
            <Link key={c.href} href={c.href} prefetch={false}>
              {c.label}
            </Link>
          ))}
        </div>
        {language === "ru" && <div>
          <h3>Документы</h3>
          {Object.entries(documents).filter(([slug]) => slug !== "ai-content-agreement").map(([slug, title]) => (
            <Link key={slug} href={`/${slug}`} prefetch={false}>{title}</Link>
          ))}
        </div>}
      </div>

      <div className="footer__legal pt-6.5 border-t border-t-rule grid gap-2 text-xs text-muted">
        <p>© {site.name}, {new Date().getFullYear()}.</p>
        {language === "ru" && <p>{site.legal.owner} (ИНН {site.legal.inn}, ОГРНИП {site.legal.ogrnip})</p>}
        <LanguageSwitch language={language} />
      </div>
    </footer>
  );
}
