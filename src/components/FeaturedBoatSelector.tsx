"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { FeaturedLengthRibbon, type LengthRibbonHandle } from "./FeaturedLengthRibbon";
import { useRetryOnReconnect } from "./PhotoRecovery";
import type { Language } from "@/data/locale";
import { t } from "@/i18n/messages";

type FeaturedSize = {
  length: string;
  photo: ReactNode;
  yachts: {
    slug: string;
    name: string;
    href: string;
    capacity: number;
    price: string;
    priceOld: string | null;
  }[];
};

const wrap = (index: number, count: number) => (index % count + count) % count;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
type Motion = "step" | "release" | "instant";
type Selection = { position: number; motion: Motion };
type Gesture = {
  id: number;
  x: number;
  y: number;
  dx: number;
  from: number;
  pixelsPerStep: number;
  dragged: boolean;
};

export function FeaturedBoatSelector({ sizes, language = "ru" }: { sizes: FeaturedSize[]; language?: Language }) {
  const copy = t(language).featured;
  const [active, setActive] = useState(0);
  const [pending, setPending] = useState<Selection | null>(null);
  const [failed, setFailed] = useState<Selection | null>(null);
  const [loading, setLoading] = useState(false);
  const request = useRef<Selection | null>(null);
  const candidate = useRef<HTMLDivElement>(null);
  const ribbon = useRef<LengthRibbonHandle>(null);
  const ribbonPosition = useRef(0);
  const frame = useRef<number | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const count = sizes.length;
  const visible = count ? wrap(active, count) : 0;
  const size = sizes[visible];

  const stopMotion = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);

  const showPosition = useCallback((position: number) => {
    ribbonPosition.current = position;
    ribbon.current?.moveTo(position);
  }, []);

  const rollTo = useCallback((target: number, motion: Motion, after?: () => void, cover?: HTMLDivElement) => {
    stopMotion();
    const from = ribbonPosition.current;
    const distance = Math.abs(target - from);
    if (motion === "instant" || reducedMotion() || (distance < .01 && !cover)) {
      showPosition(target);
      after?.();
      return;
    }

    const duration = motion === "step" ? Math.min(475, 295 + distance * 100)
      : Math.min(295, (cover ? 225 : 145) + distance * 120);
    let start: number | undefined;
    const advance = (now: number) => {
      start ??= now;
      const progress = reducedMotion() ? 1 : Math.min(1, (now - start) / duration);
      const eased = motion === "step" ? progress ** 2 * (3 - 2 * progress) : 1 - (1 - progress) ** 2;
      showPosition(from + (target - from) * eased);
      if (cover) {
        const blend = Math.max(0, (progress - .18) / .82);
        cover.style.opacity = String(blend ** 2 * (3 - 2 * blend));
      }
      if (progress === 1) {
        frame.current = null;
        after?.();
      } else frame.current = requestAnimationFrame(advance);
    };
    frame.current = requestAnimationFrame(advance);
  }, [showPosition, stopMotion]);

  useEffect(() => stopMotion, [stopMotion]);

  useEffect(() => {
    if (!pending) return;
    const cover = candidate.current;
    const img = cover?.querySelector("img");
    let listening = true;
    let settled = false;
    const current = () => listening && !settled && request.current === pending;
    function settle(ready: boolean) {
      if (!current() || !pending) return;
      settled = true;
      window.clearTimeout(notice);
      window.clearTimeout(timeout);
      setLoading(false);
      if (ready) {
        rollTo(pending.position, pending.motion, () => {
          if (request.current !== pending) return;
          request.current = null;
          setActive(pending.position);
          setPending(null);
        }, img ? cover ?? undefined : undefined);
      } else {
        request.current = null;
        setPending(null);
        setFailed(pending);
        rollTo(active, pending.motion);
      }
    }
    const reject = () => settle(false);
    const notice = window.setTimeout(() => {
      if (!current()) return;
      setLoading(true);
      rollTo(active, pending.motion === "instant" ? "instant" : "release");
    }, 180);
    const timeout = window.setTimeout(reject, 12_000);
    if (!img) { settle(true); return; }
    const decode = () => {
      if (!current() || !img.naturalWidth) return;
      const source = img.currentSrc;
      void img.decode().then(() => {
        if (img.currentSrc === source) settle(true);
      }, () => {
        if (img.currentSrc === source) reject();
      });
    };
    img.addEventListener("load", decode);
    img.addEventListener("error", reject);
    img.loading = "eager";
    if (img.complete) decode();
    return () => {
      listening = false;
      window.clearTimeout(notice);
      window.clearTimeout(timeout);
      img.removeEventListener("load", decode);
      img.removeEventListener("error", reject);
      cover?.style.removeProperty("opacity");
    };
  }, [active, pending, rollTo]);

  useRetryOnReconnect(Boolean(failed), () => {
    if (failed && !gesture.current) select(failed.position, failed.motion);
  });

  if (!size) return null;

  function select(position: number, motion: Motion) {
    if (request.current?.position === position) return;
    stopMotion();
    setFailed(null);
    setLoading(false);
    request.current = position === active ? null : { position, motion };
    setPending(request.current);
    if (!request.current) rollTo(active, motion);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (count < 2 || !event.isPrimary || event.button !== 0 || gesture.current) return;
    if (event.target instanceof Element && event.target.closest("button")) return;
    suppressClick.current = false;
    gesture.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0,
      from: ribbonPosition.current, pixelsPerStep: Math.max(60, event.currentTarget.clientWidth * .29), dragged: false,
    };
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.id) return;
    current.dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.dragged && Math.abs(current.dx) > 10 && Math.abs(current.dx) > Math.abs(dy) * 1.2) {
      current.dragged = true;
      event.currentTarget.setPointerCapture(current.id);
      stopMotion();
      current.from = ribbonPosition.current;
      request.current = null;
      setPending(null);
      setFailed(null);
      setLoading(false);
    }
    if (current.dragged && !reducedMotion()) {
      const steps = -current.dx / current.pixelsPerStep;
      const distance = Math.abs(steps);
      const travel = distance <= .82 ? distance : .82 + .25 * (1 - Math.exp(-4 * (distance - .82)));
      showPosition(current.from + Math.sign(steps) * travel);
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.id) return;
    gesture.current = null;
    if (!current.dragged) return;
    suppressClick.current = !cancelled;
    const moved = !cancelled && Math.abs(current.dx) > 30;
    if (moved) select(Math.round(current.from) - Math.sign(current.dx), "release");
    else rollTo(active, "release");
  }

  const next = pending ? wrap(pending.position, count) : visible;
  const photos = next === visible ? [visible] : [visible, next];

  return (
    <div className="featured__body">
      <div className="featured__stage relative aspect-[920/357] select-none isolate"
        onPointerDown={start} onPointerMove={drag} onPointerUp={finish} onPointerCancel={event => finish(event, true)}
        onPointerLeave={event => { if (!gesture.current?.dragged) finish(event, true); }}
        onClickCapture={event => {
          if (!suppressClick.current || !event.detail) return;
          suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}>
        <FeaturedLengthRibbon ref={ribbon} lengths={sizes.map(item => item.length)} unit={copy.unit} onSelect={position => select(position, "step")}>
          {photos.map(index => {
            const item = sizes[index];
            const waiting = index !== visible;
            return <div key={item.length} className={waiting ? "featured__photo-pending" : "featured__photo"}
              ref={waiting ? candidate : undefined} aria-hidden={waiting || undefined}
              onDragStart={event => event.preventDefault()}>{item.photo}</div>;
          })}
        </FeaturedLengthRibbon>
        {count > 1 && <>
          <div className="featured__meter absolute z-3 pointer-events-none" role="slider" tabIndex={0} aria-label={copy.length} aria-controls="featured-yachts"
            aria-valuemin={1} aria-valuemax={count} aria-valuenow={visible + 1} aria-valuetext={size.length + " " + copy.unit}
            onKeyDown={event => {
              const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
              if (!direction && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              const from = request.current?.position ?? active;
              const index = wrap(from, count);
              const target = direction ? Math.max(0, Math.min(count - 1, index + direction)) : event.key === "Home" ? 0 : count - 1;
              select(from + target - index, "instant");
            }} />
          <button type="button" className="featured__arrow left-0" aria-label={copy.previous}
            aria-controls="featured-yachts" onClick={event => select((request.current?.position ?? active) - 1, event.detail > 0 ? "step" : "instant")}>‹</button>
          <button type="button" className="featured__arrow right-0" aria-label={copy.next}
            aria-controls="featured-yachts" onClick={event => select((request.current?.position ?? active) + 1, event.detail > 0 ? "step" : "instant")}>›</button>
        </>}
        {loading && <span className="featured__feedback absolute z-4 top-[9%] left-1/2 max-w-[62%] py-1.5 px-2.5 bg-[#174e57] text-white text-center" role="status">{copy.loading}</span>}
        {failed && <button className="featured__feedback absolute z-4 top-[9%] left-1/2 max-w-[62%] py-1.5 px-2.5 bg-[#174e57] text-white text-center" type="button"
          onClick={event => select(failed.position, event.detail > 0 ? failed.motion : "instant")}>{copy.retry}</button>}
      </div>
      <section className="featured__info" id="featured-yachts" aria-labelledby="featured-length-heading">
        {count > 1 && <p className="featured__gesture hidden">{copy.swipe}</p>}
        <h3 id="featured-length-heading" aria-live="polite">{copy.heading} {size.length} {copy.unit}</h3>
        <ul className="featured__matches list-none m-0 p-0 border-t border-t-rule" aria-label={copy.matches}>
          {size.yachts.map(boat => (
            <li key={boat.slug}>
              <Link className="featured__match grid items-center min-h-12 py-[11px]" href={boat.href} prefetch={false}>
                <span className="featured__match-name wrap-anywhere">{boat.name}</span>
                <span className="featured__match-arrow text-brand-hover" aria-hidden="true">→</span>
                <span className="featured__match-details flex flex-wrap items-baseline text-[13px]">
                  <span className="featured__meta">{copy.upTo(boat.capacity)}</span>
                  <span className="featured__price font-[650]">{boat.priceOld && <s>{boat.priceOld}</s>}{copy.from(boat.price)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
