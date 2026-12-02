"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { categories, extraNav, site, topNav } from "@/data/site";
import { interfaceText, localized, type Language } from "@/data/locale";
import { LanguageSwitch } from "./LanguageSwitch";
import { useEnquire } from "./EnquireProvider";

export function Header({ language }: { language: Language }) {
  const [menu, setMenu] = useState(false);
  const menuDialog = useRef<HTMLDialogElement>(null);
  const contactDialog = useRef<HTMLDialogElement>(null);
  const contactTrigger = useRef<HTMLButtonElement>(null);
  const wordmark = useRef<HTMLAnchorElement>(null);
  const pathname = usePathname();
  const { open } = useEnquire();
  const copy = interfaceText[language];

  useEffect(() => {
    let frame = 0;
    function updateWordmark() {
      frame = 0;
      const link = wordmark.current;
      if (!link) return;
      const rect = link.getBoundingClientRect();
      const media = document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        .some(node => node.closest(".hero, .vessel-gallery__cover"));
      const tone = media ? "photo" : "light";
      if (link.dataset.tone !== tone) link.dataset.tone = tone;
    }

    function queueUpdate() {
      if (!frame) frame = requestAnimationFrame(updateWordmark);
    }

    queueUpdate();
    window.addEventListener("scroll", queueUpdate, { passive: true });
    window.addEventListener("resize", queueUpdate);
    window.addEventListener("pageshow", queueUpdate);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queueUpdate);
      window.removeEventListener("resize", queueUpdate);
      window.removeEventListener("pageshow", queueUpdate);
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
  const secondary = language === "ru" ? topNav : [
    { label: copy.routes, href: localized(language, "/routes") },
    { label: copy.catering, href: localized(language, "/catering") },
  ];

  return (
    <>
      <header className="header">
        <div className="header__inner">
          <button
            className={`burger ${menu ? "burger--open" : ""}`}
            type="button"
            onClick={openMenu}
            aria-label={copy.menu}
            aria-expanded={menu}
            aria-controls="site-menu"
          >
            <span />
            <span />
          </button>

          <nav className="header__nav" aria-label={copy.fleet}>
            {mainThree.map((i) => (
              <Link key={i.href} href={i.href} prefetch={false}>
                {i.label}
              </Link>
            ))}
          </nav>

          <span className="logo header__logo-space" aria-hidden="true">{site.name}</span>

          <div className="header__right">
            {secondary.map((i) => (
              <Link key={i.href} href={i.href} className="header__top" prefetch={false}>
                {i.label}
              </Link>
            ))}
          </div>
        </div>
      </header>

      <Link ref={wordmark} href={localized(language)} className="logo header-logo" prefetch={false}>{site.name}</Link>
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
        <div className="menu__inner">
          <div className="menu__col">
            <h3>{copy.fleet}</h3>
            {mainThree.map((c) => <Link key={c.href} href={c.href} className="menu__big" onClick={closeMenu} prefetch={false}>{c.label}</Link>)}
            <Link href={localized(language, "/arenda-parusnyh-yacht")} onClick={closeMenu} prefetch={false}>{copy.sailing}</Link>
            <Link href={localized(language, "/izbrannoe")} onClick={closeMenu} prefetch={false}>{copy.favorites}</Link>
          </div>
          <div className="menu__col">
            <h3>{copy.menu}</h3>
            {(language === "ru" ? [...categories.slice(4), ...topNav, ...extraNav] : secondary).map((c) => (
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
