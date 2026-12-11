"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

type FeaturedBoat = {
  slug: string;
  name: string;
  href: string;
  length: string;
  capacity: number;
  price: string;
  priceOld: string | null;
  amenities: string[];
  photo: ReactNode;
};

const face = "M 20 154 C 25 242 204 294 460 294 C 716 294 895 242 900 154 L 900 203 C 895 291 716 343 460 343 C 204 343 25 291 20 203 Z";
const back = "M 20 151 C 26 70 217 26 460 26 C 703 26 894 70 900 151 L 900 196 C 894 115 703 71 460 71 C 217 71 26 115 20 196 Z";
const faceText = "M 25 185 C 104 284 238 330 460 330 C 682 330 816 284 895 185";
const backText = "M 35 169 C 100 85 247 47 460 47 C 673 47 820 85 885 169";
const offsets = [-3, -2, -1, 0, 1, 2, 3];
const wrap = (index: number, count: number) => (index % count + count) % count;
type Selection = { index: number; shift: number };

export function FeaturedBoatSelector({ options }: { options: FeaturedBoat[] }) {
  const [active, setActive] = useState(0);
  const [pending, setPending] = useState<Selection | null>(null);
  const [failed, setFailed] = useState<Selection | null>(null);
  const [loading, setLoading] = useState(false);
  const request = useRef<Selection | null>(null);
  const candidate = useRef<HTMLAnchorElement>(null);
  const strip = useRef<SVGGElement>(null);
  const motion = useRef<Animation | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number; dx: number; dragged: boolean } | null>(null);
  const suppressClick = useRef(false);
  const count = options.length;
  const visible = active < count ? active : 0;
  const boat = options[visible];

  const moveNumbers = useCallback((shift: number) => {
    motion.current?.cancel();
    if (strip.current) strip.current.style.transform = "";
    if (strip.current && shift && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      motion.current = strip.current.animate(
        [{ transform: "translateX(" + shift + "px)", opacity: .7 }, { transform: "translateX(0px)", opacity: 1 }],
        { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    }
  }, []);

  useEffect(() => {
    if (!pending) return;
    const img = candidate.current?.querySelector("img");
    let listening = true;
    const current = () => listening && request.current === pending;
    function settle(ready: boolean) {
      if (!current() || !pending) return;
      request.current = null;
      setLoading(false);
      setPending(null);
      if (ready) {
        setActive(pending.index);
        moveNumbers(pending.shift);
      } else setFailed(pending);
    }
    if (!img) { settle(true); return; }
    const reject = () => settle(false);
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
    const notice = window.setTimeout(() => { if (current()) setLoading(true); }, 180);
    const timeout = window.setTimeout(reject, 12_000);
    return () => {
      listening = false;
      window.clearTimeout(notice);
      window.clearTimeout(timeout);
      img.removeEventListener("load", decode);
      img.removeEventListener("error", reject);
    };
  }, [pending, moveNumbers]);

  if (!boat) return null;

  function select(index: number, source: "pointer" | "keyboard", shift = 0) {
    const next = wrap(index, count);
    if (request.current?.index === next) return;
    const distance = source === "pointer" ? shift : 0;
    setFailed(null);
    setLoading(false);
    moveNumbers(next === visible ? distance : 0);
    request.current = next === visible ? null : { index: next, shift: distance };
    setPending(request.current);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (count < 2 || !event.isPrimary || event.button !== 0 || gesture.current) return;
    if (event.target instanceof Element && event.target.closest("button")) return;
    suppressClick.current = false;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dragged: false };
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.id) return;
    current.dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.dragged && Math.abs(current.dx) > 10 && Math.abs(current.dx) > Math.abs(dy) * 1.2) {
      current.dragged = true;
      event.currentTarget.setPointerCapture(current.id);
      motion.current?.cancel();
    }
    if (current.dragged && strip.current && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      strip.current.style.transform = "translateX(" + Math.max(-35, Math.min(35, current.dx * .27)) + "px)";
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.id) return;
    gesture.current = null;
    if (!current.dragged) return;
    suppressClick.current = !cancelled;
    const moved = !cancelled && Math.abs(current.dx) > 30;
    if (!moved) moveNumbers(Math.max(-35, Math.min(35, current.dx * .27)));
    else select((request.current?.index ?? visible) - Math.sign(current.dx), "pointer", Math.max(-35, Math.min(35, current.dx * .27)));
  }

  const steps = count >= 7 ? offsets : offsets.filter(n => n >= -Math.floor((count - 1) / 2) && n <= Math.floor(count / 2));
  function stepLabel(offset: number) {
    return options[wrap(visible + offset, count)].length;
  }
  const photos = pending && pending.index < count && pending.index !== visible ? [visible, pending.index] : [visible];

  return (
    <div className="featured__body">
      <div className="featured__stage"
        onPointerDown={start} onPointerMove={drag} onPointerUp={finish} onPointerCancel={event => finish(event, true)}
        onPointerLeave={event => { if (!gesture.current?.dragged) finish(event, true); }}
        onClickCapture={event => {
          if (!suppressClick.current || !event.detail) return;
          suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}>
        <svg className="featured__ribbon featured__ribbon--back" viewBox="0 0 920 357" aria-hidden="true">
          <defs>
            <linearGradient id="length-ribbon-back">
              <stop stopColor="#d8d8d0" /><stop offset=".5" stopColor="#fdfcf8" /><stop offset="1" stopColor="#d8d8d0" />
            </linearGradient>
            <path id="length-ribbon-back-text" d={backText} />
          </defs>
          <path d={back} fill="url(#length-ribbon-back)" stroke="#fffcf6" strokeWidth="1.5" />
          {[-5, -4, 4, 5].slice(0, count).map((offset, index) => (
            <text key={offset} className="featured__back-value" dy="21">
              <textPath href="#length-ribbon-back-text" startOffset={["10%", "24%", "76%", "90%"][index]} textAnchor="middle">
                {stepLabel(offset)} м
              </textPath>
            </text>
          ))}
        </svg>
        {photos.map(index => {
          const item = options[index];
          const waiting = index !== visible;
          return <Link key={item.slug} href={item.href} aria-label={item.name} prefetch={false}
            className={waiting ? "featured__photo-pending" : "featured__photo"} ref={waiting ? candidate : undefined}
            aria-hidden={waiting || undefined} tabIndex={waiting ? -1 : undefined}
            draggable={false} onDragStart={event => event.preventDefault()}>{item.photo}</Link>;
        })}
        <svg className="featured__ribbon featured__ribbon--front" viewBox="0 0 920 357" aria-hidden="true">
          <defs>
            <linearGradient id="length-ribbon-face">
              <stop stopColor="#e9e9e2" /><stop offset=".5" stopColor="#fff" /><stop offset="1" stopColor="#e9e9e2" />
            </linearGradient>
            <path id="length-ribbon-face-text" d={faceText} />
          </defs>
          <path d={face} fill="url(#length-ribbon-face)" stroke="white" strokeWidth="1.5" />
          <g ref={strip}>
            {steps.map(offset => (
              <text className="featured__length" data-distance={Math.abs(offset)} key={offset}
                onClick={() => select(visible + offset, "pointer", offset * 8)}>
                <textPath href="#length-ribbon-face-text" startOffset={(50 + offset * 13.5) + "%"} textAnchor="middle">
                  {stepLabel(offset)} <tspan className="featured__unit">м</tspan>
                </textPath>
              </text>
            ))}
          </g>
        </svg>
        {count > 1 && <>
          <div className="featured__meter" role="slider" tabIndex={0} aria-label="Длина яхты" aria-controls="featured-boat"
            aria-valuemin={1} aria-valuemax={count} aria-valuenow={visible + 1} aria-valuetext={boat.length + " м · " + boat.name}
            onKeyDown={event => {
              const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
              if (!direction && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              const index = direction ? Math.max(0, Math.min(count - 1, (request.current?.index ?? visible) + direction)) : event.key === "Home" ? 0 : count - 1;
              select(index, "keyboard");
            }} />
          <button type="button" className="featured__arrow featured__arrow--prev" aria-label="Предыдущая яхта по размеру"
            aria-controls="featured-boat" onClick={event => select((request.current?.index ?? visible) - 1, event.detail ? "pointer" : "keyboard", -18)}>‹</button>
          <button type="button" className="featured__arrow featured__arrow--next" aria-label="Следующая яхта по размеру"
            aria-controls="featured-boat" onClick={event => select((request.current?.index ?? visible) + 1, event.detail ? "pointer" : "keyboard", 18)}>›</button>
        </>}
        {loading && <span className="featured__feedback" role="status">Загружаем фото…</span>}
        {failed && <button className="featured__feedback" type="button"
          onClick={event => select(failed.index, event.detail ? "pointer" : "keyboard", failed.shift)}>Повторить загрузку фото</button>}
      </div>
      <article className="featured__info" id="featured-boat" aria-label="Выбранная яхта">
        {count > 1 && <p className="featured__gesture"><span aria-hidden="true">↔</span> Смахните, чтобы выбрать яхту</p>}
        <h3 aria-live="polite">{boat.name}</h3>
        <p className="featured__meta">{boat.length} м · до {boat.capacity} человек</p>
        <p className="featured__price">
          {boat.priceOld && <s>{boat.priceOld}</s>}от {boat.price} / час
        </p>
        <ul className="tags" aria-label="На борту">
          {boat.amenities.map(amenity => <li key={amenity}>{amenity}</li>)}
        </ul>
        <Link className="link-arrow" href={boat.href} prefetch={false}>Подробнее о яхте →</Link>
      </article>
    </div>
  );
}
