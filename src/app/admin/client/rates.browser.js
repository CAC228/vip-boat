document.addEventListener("change", event => {
  if (event.target.name !== "rateMode") return;
  const fields = event.target.form.querySelector("[data-rate-fields]");
  fields.disabled = fields.hidden = event.target.value !== "vessel";
});
document.addEventListener("input", event => {
  const season = event.target.closest(".rate-season");
  if (!season) return;
  const [from, to, factor] = Array.from(season.querySelectorAll("input"), field => field.value);
  season.querySelector("small").textContent = from || to ? from + " – " + to + " · ×" + factor.replace(".", ",") : "Даты не заданы";
});

document.addEventListener("change", event => {
  if (event.target.name !== "section") return;
  document.querySelectorAll("[data-tags]").forEach(group => {
    group.hidden = group.dataset.tags !== event.target.value;
    group.querySelectorAll("input").forEach(input => { input.disabled = group.hidden; });
  });
});
