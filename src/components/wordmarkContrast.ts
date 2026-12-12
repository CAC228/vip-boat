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
  const glyph = logo.querySelector<SVGTextElement>("#vip-boat-glyphs");
  const display = canvas?.getContext("2d");
  // A canvas in the wordmark inherits its tracking in Blink. Measure page text independently.
  const buffer = document.createElement("canvas");
  const ctx = buffer.getContext("2d");
  if (!canvas || !display || !ctx || !glyph) return;
  const roots = Array.from(document.querySelectorAll<HTMLElement>("main, footer"));
  let frame = 0;
  let live = true;
  let mask: HTMLImageElement | undefined;
  let maskKey = "";
  function paint() {
    frame = 0;
    if (!canvas || !display || !ctx || !glyph) return;
    const plate = canvas.getBoundingClientRect();
    if (!plate.width || !plate.height) return;
    const scale = window.devicePixelRatio || 1;
    const w = Math.round(plate.width * scale), h = Math.round(plate.height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = buffer.width = w;
      canvas.height = buffer.height = h;
    }
    const type = getComputedStyle(logo);
    const font = `${type.fontStyle} ${type.fontWeight} ${type.fontSize} ${type.fontFamily}`;
    const key = [w, h, plate.width, plate.height, font, type.letterSpacing, glyph.textContent].join("|");
    if (key !== maskKey) {
      maskKey = key;
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", `0 0 ${plate.width} ${plate.height}`);
      svg.setAttribute("width", String(w));
      svg.setAttribute("height", String(h));
      const text = glyph.cloneNode(true) as SVGTextElement;
      text.style.font = font;
      text.style.letterSpacing = type.letterSpacing;
      // The white SVG above the canvas defines the exact edge. Leave enough
      // paint underneath it when the two layers snap to different device pixels.
      text.setAttribute("stroke", "black");
      text.setAttribute("stroke-width", "3");
      text.setAttribute("stroke-linejoin", "round");
      svg.append(text);
      mask = new Image();
      mask.onload = schedule;
      mask.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    }
    if (!mask?.complete || !mask.naturalWidth) {
      display.clearRect(0, 0, w, h);
      logo.removeAttribute("data-cutout-ready");
      return;
    }
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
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
    // Clip the pixels before they reach a visible layer. WebKitGTK can composite a
    // foreignObject canvas outside its SVG clip during scrolling.
    ctx.save();
    ctx.resetTransform();
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0, w, h);
    ctx.restore();
    display.clearRect(0, 0, w, h);
    display.drawImage(buffer, 0, 0);
    logo.setAttribute("data-cutout-ready", "");
  }
  function schedule() {
    if (live && !frame) frame = requestAnimationFrame(paint);
  }
  const sizes = new ResizeObserver(entries => {
    if (entries.some(entry => entry.target === logo)) {
      // WebKit иногда оставляет у текста в SVG прежний шрифт после смены ширины.
      const { fontSize, letterSpacing } = getComputedStyle(logo);
      glyph.style.fontSize = fontSize;
      glyph.style.letterSpacing = letterSpacing;
    }
    schedule();
  });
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
    glyph.style.removeProperty("font-size");
    glyph.style.removeProperty("letter-spacing");
    logo.removeAttribute("data-cutout-ready");
  };
}
