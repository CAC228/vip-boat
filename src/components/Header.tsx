"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { categories, extraNav, site, topNav } from "@/data/site";
import { interfaceText, localized, type Language } from "@/data/locale";
import { LanguageSwitch } from "./LanguageSwitch";
import { useEnquire } from "./EnquireProvider";
import { trackWordmarkContrast } from "./wordmarkContrast";

export function Header({ language }: { language: Language }) {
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
  }, [pathname]);

  useEffect(() => {
    const header = bar.current;
    const hero = document.querySelector("#main-content > .hero");
    if (!header || !hero) return;

    // Switch the links when the photo passes the navigation line.
    const observer = new IntersectionObserver(([entry]) => {
      header.toggleAttribute("data-past-hero", !entry.isIntersecting);
    }, { rootMargin: "-40px 0px 0px" });
    observer.observe(hero);
    return () => {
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
  const moreLinks = language === "ru" ? [...categories.slice(4), ...extraNav] : [
    { label: copy.routes, href: localized(language, "/routes") },
  ];

  return (
    <>
      <header className="header" ref={bar}>
        <div className="header__inner">
          <div className="header__left">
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

          <Link href={localized(language)} ref={logo} className="logo header-logo" aria-label={site.name} prefetch={false}>
            <span className="header-logo__label" aria-hidden="true">{site.name}</span>
            <svg className="header-logo__plate" aria-hidden="true" focusable="false">
              <defs>
                <text id="vip-boat-letters" x="50%" y="50%" dy=".33em" textAnchor="middle">{site.name.toUpperCase()}</text>
                <mask id="vip-boat-cutout" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
                  <rect width="100%" height="100%" fill="white" />
                  <use className="header-logo__opening" href="#vip-boat-letters" fill="black" stroke="black" strokeLinejoin="round" />
                </mask>
              </defs>
              <g mask="url(#vip-boat-cutout)">
                <rect width="100%" height="100%" fill="white" />
                <use className="header-logo__edge" href="#vip-boat-letters" fill="currentColor" stroke="currentColor" strokeLinejoin="round" />
              </g>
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
        <button className="modal__close" type="button" onClick={() => contactDialog.current?.close()} aria-label={copy.close}>×</button>
        <h2 className="modal__title" id="site-contact-title">{copy.contact}</h2>
        <a className="contact-dialog__phone" href={site.phoneHref}>{site.phone}</a>
        <div className="contact-dialog__messengers">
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
        <nav className="menu__services" aria-label={copy.services}>
          {services.map(({ href, label }) => <Link key={href} href={href} onClick={closeMenu} prefetch={false}>{label}</Link>)}
        </nav>
        <div className="menu__inner">
          <div className="menu__col">
            <h3>{copy.fleet}</h3>
            {mainThree.map((c) => <Link key={c.href} href={c.href} className="menu__big" onClick={closeMenu} prefetch={false}>{c.label}</Link>)}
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
                {s.label}
              </a>
            ))}
            <LanguageSwitch language={language} />
          </div>
        </div>
      </dialog>
    </>
  );
}
