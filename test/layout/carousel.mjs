export async function swipeFrame(target, direction = 1) {
  await target.evaluate((el, direction) => {
    const [start, end] = direction === 1 ? [120, 40] : [40, 120];
    for (const [type, x] of [["touchstart", start], ["touchend", end]]) {
      const event = new Event(type, { bubbles: true });
      const point = { clientX: x, clientY: 70 };
      Object.assign(event, { touches: type === "touchstart" ? [point] : [], changedTouches: [point] });
      el.dispatchEvent(event);
    }
  }, direction);
}

export async function changeFrame(carousel, isMobile, direction = 1) {
  const button = carousel.getByRole("button", { name: direction === -1 ? "Предыдущий кадр" : "Следующий кадр" });
  if (isMobile) return button.tap();
  return direction === -1 ? button.press("Enter") : button.click();
}
