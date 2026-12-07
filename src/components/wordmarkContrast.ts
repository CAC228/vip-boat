// Paint the page ink at its source so photographs still show through the SVG cutout.
const media = "picture,img,video,iframe,canvas,svg,dialog,script,style,.photo";

function contrastColor(color: string, surface = false) {
  const rgba = color.match(/^rgba?\(([\d.,\s/]+)\)$/)?.[1].trim().split(/[\s,/]+/).map(Number);
  if (!rgba) return "";
  const [red, green, blue, alpha = 1] = rgba;
  if (surface) {
    if (alpha < .85) return "";
    // Let photos cover the ink naturally. Only solid paper needs a legible fill.
    if (Math.min(red, green, blue) >= 210) return "var(--ink)";
    if (Math.max(red, green, blue) > 64) return "";
  }
  // A full inverse of a dark panel would disappear into the white plate.
  const brightness = surface ? .45 : 1;
  const rgb = [red, green, blue].map(channel => Math.round((255 - channel) * brightness));
  return `rgba(${rgb.join(", ")}, ${alpha})`;
}

type Brush = { color: string; clip: "text" | "border-box"; position: string; size: string };

function brushesFor(element: HTMLElement, area: DOMRect, textInk: string, surface: string): Brush[] {
  const ink: Brush[] = [];
  const background: Brush[] = [];
  let advance = 0;
  // An inline link can wrap. Its decoration is laid out in one strip, then sliced across lines.
  for (const line of element.getClientRects()) {
    const left = Math.max(line.left, area.left), right = Math.min(line.right, area.right);
    const top = Math.max(line.top, area.top), bottom = Math.min(line.bottom, area.bottom);
    if (left < right && top < bottom) {
      const position = `${advance + left - line.left}px ${top - line.top}px`;
      const size = `${right - left}px ${bottom - top}px`;
      if (textInk) ink.push({ color: textInk, clip: "text", position, size });
      if (surface) background.push({ color: surface, clip: "border-box", position, size });
    }
    advance += line.width;
  }
  if (!ink.length && !background.length) return [];
  if (textInk) ink.push({ color: "currentColor", clip: "text", position: "0 0", size: "100% 100%" });
  // The last layer sets the clip for the element's original background color.
  return [...ink, ...background, { color: "", clip: "border-box", position: "0 0", size: "auto" }];
}

export function trackWordmarkContrast(logo: HTMLElement) {
  if (!CSS.supports("background-clip", "text") && !CSS.supports("-webkit-background-clip", "text")) return;
  const relativeColors = CSS.supports("color", "rgb(from white calc(255 - r) g b)");
  const roots = document.querySelectorAll<HTMLElement>("main, footer");
  const footer = document.querySelector("footer.footer");
  const active = new Set<HTMLElement>();
  let frame = 0;

  function clear(element: HTMLElement) {
    element.removeAttribute("data-wordmark-paint");
    for (const prop of ["--wm-images", "--wm-clips", "--wm-positions", "--wm-sizes"]) {
      element.style.removeProperty(prop);
    }
  }

  function paint() {
    frame = 0;
    const plate = logo.getBoundingClientRect();
    const footerBox = footer?.getBoundingClientRect();
    const onFooter = !!footerBox && footerBox.top < plate.bottom && footerBox.bottom > plate.top;
    logo.toggleAttribute("data-footer-contrast", onFooter);
    if (onFooter) {
      // The compositor can scroll the footer while JS is idle. Keep all ink on the fixed plate.
      active.forEach(clear);
      active.clear();
      logo.toggleAttribute("data-cutout-ready", true);
      return;
    }
    // Keep the entire paint window behind the opaque rim, including at fractional zoom.
    const inset = 5;
    const area = new DOMRect(plate.left + inset, plate.top + inset, plate.width - 2 * inset, plate.height - 2 * inset);
    const next = new Map<HTMLElement, { text: boolean; brushes: Brush[] }>();

    function visit(element: HTMLElement) {
      if (element.matches(media)) return;
      const rect = element.getBoundingClientRect();
      if (rect.width && rect.height) {
        if (rect.right <= area.left || rect.left >= area.right || rect.bottom <= area.top || rect.top >= area.bottom) return;
        const style = getComputedStyle(element);
        if (active.has(element) || style.backgroundImage === "none") {
          const hasText = Array.from(element.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
          let textInk = "";
          if (hasText) textInk = relativeColors ? "var(--wm-negative)" : contrastColor(style.color);
          const surface = contrastColor(style.backgroundColor, true);
          if (textInk || surface) {
            const brushes = brushesFor(element, area, textInk, surface);
            if (brushes.length) next.set(element, { text: Boolean(textInk), brushes });
          }
        }
      } else if (getComputedStyle(element).display !== "contents") {
        return;
      }
      for (const child of element === document.body ? roots : element.children) {
        if (child instanceof HTMLElement) visit(child);
      }
    }

    visit(document.body);
    // Finish all layout reads before updating paint-only custom properties.
    for (const element of active) {
      if (!next.has(element)) clear(element);
    }
    active.clear();
    for (const [element, { text, brushes }] of next) {
      active.add(element);
      element.dataset.wordmarkPaint = text ? "text" : "surface";
      element.style.setProperty("--wm-images", brushes.map(b => b.color ? `linear-gradient(${b.color}, ${b.color})` : "none").join(","));
      element.style.setProperty("--wm-clips", brushes.map(b => b.clip).join(","));
      element.style.setProperty("--wm-positions", brushes.map(b => b.position).join(","));
      element.style.setProperty("--wm-sizes", brushes.map(b => b.size).join(","));
    }
    logo.toggleAttribute("data-cutout-ready", true);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  const sizes = new ResizeObserver(schedule);
  sizes.observe(logo);
  const content = new MutationObserver(schedule);
  for (const root of roots) {
    sizes.observe(root);
    content.observe(root, { subtree: true, childList: true, characterData: true, attributeFilter: ["class", "open", "hidden"] });
    root.addEventListener("transitionend", schedule);
  }
  window.addEventListener("scroll", schedule, { passive: true, capture: true });
  window.addEventListener("resize", schedule);
  schedule();
  return () => {
    window.removeEventListener("scroll", schedule, true);
    window.removeEventListener("resize", schedule);
    sizes.disconnect();
    roots.forEach(root => root.removeEventListener("transitionend", schedule));
    content.disconnect();
    cancelAnimationFrame(frame);
    active.forEach(clear);
    logo.removeAttribute("data-cutout-ready");
    logo.removeAttribute("data-footer-contrast");
  };
}
