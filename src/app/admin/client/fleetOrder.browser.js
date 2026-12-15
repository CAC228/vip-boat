document.querySelector("[data-fleet-order]")?.addEventListener("click", event => {
  const button = event.target.closest("[data-move]");
  if (!button) return;
  const row = button.closest("li");
  const list = row.parentElement;
  const direction = button.dataset.move;
  if (direction === "first") list.prepend(row);
  if (direction === "last") list.append(row);
  if (direction === "up" && row.previousElementSibling) row.previousElementSibling.before(row);
  if (direction === "down" && row.nextElementSibling) row.nextElementSibling.after(row);
  const position = Array.from(list.children).indexOf(row) + 1;
  button.closest("form").querySelector("[data-order-status]").textContent = "Позиция " + position + " из " + list.children.length + ". Сохраните изменения.";
  button.focus({ preventScroll: true });
  row.scrollIntoView({ block: "nearest", behavior: "instant" });
});
