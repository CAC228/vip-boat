function updateService(event) {
  const service = event.target.closest("details.calc-service");
  if (!service) return;
  const value = key => service.querySelector('[name="extra.' + key + '"]').value;
  const price = value("price");
  service.querySelector("[data-service-name]").textContent = value("label").trim() || "Новая услуга";
  service.querySelector("[data-service-rate]").textContent = price === "" ? "Цена не указана" :
    new Intl.NumberFormat("ru-RU").format(Number(price)) + " ₽ " + service.querySelector('[name="extra.unit"]').selectedOptions[0].dataset.rate;
  service.querySelector("[data-service-hidden]").hidden = value("enabled") !== "false";
}
document.addEventListener("input", updateService);
document.addEventListener("change", updateService);
