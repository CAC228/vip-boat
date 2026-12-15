"use client";

import { DialogClose } from "@/components/DialogControls";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { categories, extraNav, topNav, type site as siteDefaults } from "@/data/site";
import { interfaceText, localized, type Language } from "@/data/locale";
import { LanguageSwitch } from "./LanguageSwitch";
import { socialLabel, t } from "@/i18n/messages";
import { useEnquire } from "./EnquireProvider";
import { trackWordmarkContrast } from "./wordmarkContrast";

export function Header({ language, site }: { language: Language; site: Pick<typeof siteDefaults, "name" | "phone" | "phoneHref" | "socials"> }) {
  const [menu, setMenu] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const logo = useRef<HTMLAnchorElement>(null);
  const pathname = usePathname();
  const menuDialog = useRef<HTMLDialogElement>(null);
  const contactDialog = useRef<HTMLDialogElement>(null);
  const contactTrigger = useRef<HTMLButtonElement>(null);
  const { open } = useEnquire();
  const copy = interfaceText[language];

  useEffect(() => {
    if (logo.current) return trackWordmarkContrast(logo.current);
  }, [site.name]);

  useEffect(() => {
    const header = bar.current;
    const main = document.querySelector("#main-content");
    if (!header || !main) return;

    let hero: Element | null = null;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.target === hero) header.toggleAttribute("data-past-hero", !entry.isIntersecting);
    }, { rootMargin: "-40px 0px 0px" });
    function observeHero() {
      const current = main!.querySelector(":scope > .hero");
      if (current === hero) return;
      if (hero) observer.unobserve(hero);
      hero = current;
      header!.toggleAttribute("data-past-hero", !!hero && hero.getBoundingClientRect().bottom <= 40);
      if (hero) observer.observe(hero);
    }
    const changes = new MutationObserver(observeHero);
    changes.observe(main, { childList: true });
    observeHero();
    return () => {
      changes.disconnect();
      observer.disconnect();
      header.removeAttribute("data-past-hero");
    };
  }, [pathname]);

  function openMenu() {
    menuDialog.current?.showModal();
    setMenu(true);
  }

  function closeMenu() {
    menuDialog.current?.close();
  }

  const mainThree = categories.slice(0, 3).map((item, index) => ({
    href: localized(language, item.href),
    label: [copy.yachts, copy.boats, copy.ships][index],
  }));
  const services = language === "ru" ? topNav : [
    { label: copy.cruises, href: localized(language, "/cruises") },
    { label: copy.catering, href: localized(language, "/catering") },
  ];
  const pages = t(language).pages;
  const moreLinks = language === "ru" ? [...categories.slice(4), ...extraNav] : [
    { label: pages["prodazha-yacht"].title, href: localized(language, "/prodazha-yacht") },
    { label: copy.routes, href: localized(language, "/routes") },
    { label: t(language).home.events, href: localized(language, "/events") },
    { label: copy.contact, href: localized(language, "/contacts") },
    { label: pages.sudovladeltsam.title, href: localized(language, "/sudovladeltsam") },
  ];

  return (
    <>
      <header className="header" ref={bar}>
        <div className="header__inner py-0 px-page grid items-center isolate">
          <div className="header__left flex items-center">
            <button
              className={`burger ${menu ? "burger--open" : ""}`}
              type="button"
              onClick={openMenu}
              aria-label={copy.menu}
              aria-expanded={menu}
              aria-controls="site-menu"
              aria-haspopup="dialog"
            >
              <span />
              <span />
            </button>
            <nav className="header__nav" aria-label={copy.fleet}>
              {mainThree.map(({ href, label }) => <Link key={href} href={href} prefetch={false}>{label}</Link>)}
            </nav>
          </div>

          <Link href={localized(language)} ref={logo} className="logo header-logo relative grid place-items-center min-h-12 border border-white text-ink leading-none whitespace-nowrap" aria-label={site.name} prefetch={false}>
            <span className="header-logo__label" aria-hidden="true">{site.name}</span>
            <canvas className="header-logo__contrast" aria-hidden="true" />
            <svg className="header-logo__plate" aria-hidden="true" focusable="false">
              <defs>
                <text id="vip-boat-glyphs" x="50%" y="50%" dy=".33em" textAnchor="middle">{site.name.toUpperCase()}</text>
                <mask id="vip-boat-cutout" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
                  <rect width="100%" height="100%" fill="white" />
                  <use href="#vip-boat-glyphs" fill="black" />
                </mask>
              </defs>
              <rect width="100%" height="100%" fill="white" mask="url(#vip-boat-cutout)" />
              <use className="header-logo__fallback" href="#vip-boat-glyphs" fill="currentColor" />
            </svg>
          </Link>

          <nav className="header__right" aria-label={copy.services}>
            {services.map(({ href, label }) => <Link key={href} href={href} prefetch={false}>{label}</Link>)}
          </nav>
        </div>
      </header>

      <button className="btn btn--solid btn--sm header__contact" ref={contactTrigger} type="button"
        aria-label={copy.getInTouch} title={copy.getInTouch} aria-haspopup="dialog" aria-controls="site-contact" onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          contactDialog.current?.showModal();
        }}>
        <span aria-hidden="true">✆</span>
      </button>

      <dialog id="site-contact" className="contact-dialog" ref={contactDialog} aria-labelledby="site-contact-title">
        <DialogClose variant="modal" language={language} onClose={() => contactDialog.current?.close()} />
        <h2 className="modal__title font-display font-normal text-[34px] uppercase mb-6" id="site-contact-title">{copy.contact}</h2>
        <a className="contact-dialog__phone inline-flex min-h-12 pb-1 items-center text-brand-hover" href={site.phoneHref}>{site.phone}</a>
        <div className="contact-dialog__messengers flex gap-2.5 mt-2 mb-1 mx-0">
          {site.socials.filter(({ label }) => label === "Telegram" || label === "Max").map(({ label, href }) => (
            <a className="btn btn--ghost" data-channel={label} key={href} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
          ))}
        </div>
        <button className="link-arrow contact-dialog__callback" type="button" onClick={() => {
          contactDialog.current?.close();
          open(undefined, contactTrigger.current);
        }}>{copy.callback}</button>
      </dialog>

      <dialog id="site-menu" className="menu" ref={menuDialog} aria-labelledby="site-menu-title" onClose={() => setMenu(false)}>
        <h2 className="visually-hidden" id="site-menu-title">{copy.menu}</h2>
        <button className="menu__close btn btn--ghost" type="button" onClick={closeMenu}>{copy.close}</button>
        <nav className="menu__services flex flex-wrap max-w-[1200px] pb-3 border-b border-b-rule" aria-label={copy.services}>
          {services.map(({ href, label }) => <Link key={href} href={href} onClick={closeMenu} prefetch={false}>{label}</Link>)}
        </nav>
        <div className="menu__inner mx-auto grid max-w-[1200px] grid-cols-3 gap-10 tablet:grid-cols-1">
          <div className="menu__col">
            <h3>{copy.fleet}</h3>
            {mainThree.map((c) => <Link key={c.href} href={c.href} className="font-display text-[34px] leading-[1.15]" onClick={closeMenu} prefetch={false}>{c.label}</Link>)}
            <Link href={localized(language, "/arenda-parusnyh-yacht")} onClick={closeMenu} prefetch={false}>{copy.sailing}</Link>
            <Link href={localized(language, "/izbrannoe")} onClick={closeMenu} prefetch={false}>{copy.favorites}</Link>
          </div>
          <div className="menu__col">
            <h3>{copy.menu}</h3>
            {moreLinks.map((c) => (
              <Link key={c.href} href={c.href} onClick={closeMenu} prefetch={false}>
                {c.label}
              </Link>
            ))}
          </div>
          <div className="menu__col">
            <h3>{copy.contact}</h3>
            <a href={site.phoneHref}>{site.phone}</a>
            {site.socials.map((s) => (
              <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer">
                {socialLabel(s.label, language)}
              </a>
            ))}
            <LanguageSwitch language={language} />
          </div>
        </div>
      </dialog>
    </>
  );
}
