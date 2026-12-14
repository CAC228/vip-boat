"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { localized, type Language } from "@/data/locale";

const key = "vipboat:favorites";
const change = "vipboat:favorites-change";
const copy = {
  ru: { save: "В избранное", saved: "В избранном", empty: "Здесь появятся суда, которые вы добавите из карточек.", fleet: "К каталогу" },
  en: { save: "Save vessel", saved: "Saved", empty: "Vessels you save appear here.", fleet: "Explore the fleet" },
  zh: { save: "收藏", saved: "已收藏", empty: "收藏的船只将显示在这里。", fleet: "查看船只目录" },
};
const initial = () => "[]";

function snapshot() {
  try { return localStorage.getItem(key) ?? initial(); } catch { return initial(); }
}
function subscribe(listener: () => void) {
  window.addEventListener(change, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(change, listener);
    window.removeEventListener("storage", listener);
  };
}
function useFavorites() {
  const values = useSyncExternalStore(subscribe, snapshot, initial);
  try {
    const saved: unknown = JSON.parse(values);
    return Array.isArray(saved) ? saved.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

export function FavoriteButton({ href, language }: { href: string; language: Language }) {
  const saved = useFavorites();
  const active = saved.includes(href);
  return (
    <button className="btn btn--ghost btn--sm" type="button" aria-pressed={active} onClick={() => {
      try {
        localStorage.setItem(key, JSON.stringify(active ? saved.filter(value => value !== href) : [...saved, href]));
        window.dispatchEvent(new Event(change));
      } catch {
        // The current browser may block persistent storage.
      }
    }}>{active ? copy[language].saved : copy[language].save}</button>
  );
}

export function FavoritesList({ vessels, language }: { vessels: { href: string; name: string }[]; language: Language }) {
  const saved = useFavorites();
  const visible = vessels.filter(vessel => saved.includes(vessel.href));
  return visible.length ? (
    <ul className="saved-vessels max-w-[750px] grid gap-2">
      {visible.map(vessel => <li key={vessel.href}>
        <Link href={localized(language, vessel.href)}>{vessel.name} →</Link>
        <FavoriteButton href={vessel.href} language={language} />
      </li>)}
    </ul>
  ) : (
    <div><p>{copy[language].empty}</p><Link className="link-arrow" href={localized(language, "/arenda-yachty")}>{copy[language].fleet} →</Link></div>
  );
}
