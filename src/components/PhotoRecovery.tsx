"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Language } from "@/data/locale";

const retryText = { ru: "Повторить", en: "Retry", zh: "重试" };

export function useRetryOnReconnect(enabled: boolean, retry: () => void) {
  const latest = useRef(retry);
  useLayoutEffect(() => { latest.current = retry; }, [retry]);
  useLayoutEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    function reconnect() {
      // В Chromium сразу после online первый запрос ещё может получить ERR_INTERNET_DISCONNECTED.
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (navigator.onLine) latest.current();
      }, 250);
    }
    window.addEventListener("online", reconnect);
    return () => {
      window.removeEventListener("online", reconnect);
      window.clearTimeout(timer);
    };
  }, [enabled]);
}

function retryStaticPhotos() {
  // У обычных обложек и миниатюр нет собственного состояния загрузки.
  for (const img of document.querySelectorAll<HTMLImageElement>(".photo img")) {
    if (!img.complete || img.naturalWidth || img.closest(".retryable-photo, [data-carousel]")) continue;
    const src = img.getAttribute("src");
    if (!src) continue;
    // В WebKit повторное присваивание того же src не перезапускает выбор из srcset.
    const sources = img.closest("picture")?.querySelectorAll<HTMLSourceElement | HTMLImageElement>("[srcset]") ?? [img];
    const variants = Array.from(sources, el => ({ el, srcset: el.srcset }));
    img.removeAttribute("src");
    for (const { el } of variants) el.removeAttribute("srcset");
    for (const { el, srcset } of variants) if (srcset) el.srcset = srcset;
    img.src = src;
  }
}

export function StaticPhotoRecovery() {
  useRetryOnReconnect(true, retryStaticPhotos);
  return null;
}

export function RetryablePhoto({ children, language, active = true }: {
  children: ReactNode;
  language: Language;
  active?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const wasActive = useRef(active);

  function retry() {
    setFailed(false);
    setAttempt(value => value + 1);
  }

  useRetryOnReconnect(failed, retry);
  useEffect(() => {
    // Возврат из галереи тоже даёт обложке шанс загрузиться, даже без события online.
    if (active && !wasActive.current && failed) retry();
    wasActive.current = active;
  }, [active, failed]);

  return <div className="retryable-photo relative" data-failed={failed || undefined}
    onErrorCapture={event => { if (event.target instanceof HTMLImageElement) setFailed(true); }}
    onLoadCapture={event => { if (event.target instanceof HTMLImageElement) setFailed(false); }}>
    <Fragment key={attempt}>{children}</Fragment>
    {failed && active && <button className="photo-retry" type="button" onClick={retry}
      aria-label={retryText[language]}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7" />
      </svg>
      <span>{retryText[language]}</span>
    </button>}
  </div>;
}
