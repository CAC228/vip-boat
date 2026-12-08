// The only pixels we change belong to a small, fixed canvas below the letter cutouts.
const photographic = "picture,img,video,iframe,canvas,svg,.photo";
const overlaps = (a: DOMRect, b: DOMRect) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;

function rgb(value: string) {
  return value.match(/^rgba?\(([\d.,\s/]+)\)$/)?.[1].trim().split(/[\s,/]+/).map(Number);
}

function inverse(channels: number[], strength = 1) {
  return `rgba(${channels.slice(0, 3).map(v => Math.round((255 - v) * strength)).join(",")},${channels[3] ?? 1})`;
}

function paintWords(ctx: CanvasRenderingContext2D, node: Text, style: CSSStyleDeclaration, plate: DOMRect) {
  const range = document.createRange();
  range.selectNodeContents(node);
  if (!overlaps(range.getBoundingClientRect(), plate)) return;
  const color = rgb(style.color);
  if (!color) return;
  ctx.fillStyle = inverse(color);
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
  const metrics = ctx.measureText("Hg");
  const ascent = metrics.fontBoundingBoxAscent, descent = metrics.fontBoundingBoxDescent;
  for (const match of node.data.matchAll(/\S+/gu)) {
    const start = match.index;
    range.setStart(node, start);
    range.setEnd(node, start + match[0].length);
    const rects = range.getClientRects();
    if (rects.length > 1) {
      // A word broken by overflow-wrap can occupy several lines.
      let offset = start;
      for (const ch of match[0]) {
        range.setStart(node, offset);
        offset += ch.length;
        range.setEnd(node, offset);
        draw(ch, range.getBoundingClientRect());
      }
    } else if (rects.length) draw(match[0], rects[0]);
  }
  function draw(word: string, rect: DOMRect) {
    if (!overlaps(rect, plate)) return;
    if (style.textTransform === "uppercase") word = word.toUpperCase();
    if (style.textTransform === "lowercase") word = word.toLowerCase();
    ctx.fillText(word, rect.left, rect.top + (rect.height + ascent - descent) / 2);
  }
}

export function trackWordmarkContrast(logo: HTMLElement) {
  const canvas = logo.querySelector("canvas");
  const display = canvas?.getContext("2d");
  // A canvas in the wordmark inherits its tracking in Blink. Measure page text independently.
  const buffer = document.createElement("canvas");
  const ctx = buffer.getContext("2d");
  if (!canvas || !display || !ctx) return;
  const roots = Array.from(document.querySelectorAll<HTMLElement>("main, footer"));
  const footer = roots.find(el => el.matches("footer.footer"));
  let frame = 0;
  let live = true;
  function paint() {
    frame = 0;
    if (!canvas || !display || !ctx) return;
    const plate = canvas.getBoundingClientRect();
    if (!plate.width || !plate.height) return;
    const scale = window.devicePixelRatio || 1;
    const w = Math.round(plate.width * scale), h = Math.round(plate.height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = buffer.width = w;
      canvas.height = buffer.height = h;
    }
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
    const footerBox = footer?.getBoundingClientRect();
    const onFooter = Boolean(footerBox && overlaps(footerBox, plate));
    logo.toggleAttribute("data-footer-contrast", onFooter);
    if (!onFooter) {
      ctx.scale(w / plate.width, h / plate.height);
      ctx.translate(-plate.left, -plate.top);
      const ink = getComputedStyle(logo).color;
      const draw = (element: Element, box: DOMRect, style: CSSStyleDeclaration) => {
        if (style.visibility !== "visible" || style.opacity === "0") return;
        const { left, top, width, height } = box;
        if (element.matches(photographic)) { ctx.clearRect(left, top, width, height); return; }
        const color = rgb(style.backgroundColor);
        if (style.backgroundImage !== "none") ctx.clearRect(left, top, width, height);
        else if (color && (color[3] ?? 1) >= .85) {
          const channels = color.slice(0, 3);
          if (Math.min(...channels) >= 210 || Math.max(...channels) <= 64) {
            ctx.fillStyle = Math.min(...channels) >= 210 ? ink : inverse(color, .45);
            ctx.fillRect(left, top, width, height);
          } else ctx.clearRect(left, top, width, height);
        }
        ctx.save();
        if (style.overflowX !== "visible" || style.overflowY !== "visible") {
          ctx.beginPath(); ctx.rect(left, top, width, height); ctx.clip();
        }
        const children = [];
        for (const child of element === document.body ? roots : element.childNodes) {
          if (child instanceof Text) {
            if (child.data.trim()) paintWords(ctx, child, style, plate);
          } else if (child instanceof Element && !child.matches("dialog,script,style")) {
            const rect = child.getBoundingClientRect();
            const childStyle = overlaps(rect, plate) || !rect.width && !rect.height ? getComputedStyle(child) : null;
            if (childStyle && (overlaps(rect, plate) || childStyle.display === "contents"))
              children.push({ child, rect, style: childStyle, order: Number.parseInt(childStyle.zIndex) || 0 });
          }
        }
        for (const item of children.sort((a, b) => a.order - b.order)) draw(item.child, item.rect, item.style);
        ctx.restore();
      };
      draw(document.body, document.body.getBoundingClientRect(), getComputedStyle(document.body));
    }
    display.clearRect(0, 0, w, h);
    if (!onFooter) display.drawImage(buffer, 0, 0);
    logo.setAttribute("data-cutout-ready", "");
  }
  function schedule() {
    if (live && !frame) frame = requestAnimationFrame(paint);
  }
  const sizes = new ResizeObserver(schedule);
  sizes.observe(logo);
  const changes = new MutationObserver(schedule);
  for (const root of roots) {
    sizes.observe(root);
    changes.observe(root, { subtree: true, childList: true, characterData: true, attributeFilter: ["class", "style", "open", "hidden"] });
    root.addEventListener("transitionend", schedule);
    root.addEventListener("load", schedule, true);
  }
  window.addEventListener("scroll", schedule, { passive: true, capture: true });
  window.addEventListener("resize", schedule);
  void document.fonts.ready.then(schedule);
  schedule();
  return () => {
    live = false;
    window.removeEventListener("scroll", schedule, true);
    window.removeEventListener("resize", schedule);
    sizes.disconnect();
    changes.disconnect();
    for (const root of roots) {
      root.removeEventListener("transitionend", schedule);
      root.removeEventListener("load", schedule, true);
    }
    cancelAnimationFrame(frame);
    logo.removeAttribute("data-cutout-ready");
    logo.removeAttribute("data-footer-contrast");
  };
}
