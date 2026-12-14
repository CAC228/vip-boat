import { fleetSectionCopy, fleetSections, type FleetSection } from "@/data/rental";
import { catalogForOrder } from "./content";
import { isOrderedCatalog, readFleetOrder, salesCatalog, saveFleetOrder, type OrderedCatalog } from "./fleet-order";
import { escape } from "./admin-layout";
import { Problem, version } from "./management";
import { readUrlEncoded } from "./urlencoded";

const href = (section: OrderedCatalog) => "/admin?section=fleet-order&category=" + section;
const sectionFrom = (params: URLSearchParams) => {
  const name = params.get("category") ?? "arenda-yachty";
  if (!isOrderedCatalog(name)) throw new Problem(404, "Каталог не найден.");
  return name;
};

export const fleetOrderScript = String.raw`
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
`;

export async function fleetOrderPanel(params: URLSearchParams) {
  const section = sectionFrom(params);
  const [vessels, stored] = await Promise.all([catalogForOrder(section), readFleetOrder(section)]);
  const sections: OrderedCatalog[] = [...Object.keys(fleetSections) as FleetSection[], salesCatalog];
  const tabs = sections.map(key =>
    '<a href="' + href(key) + '"' + (key === section ? ' aria-current="page"' : "") + '>' +
    escape(key === salesCatalog ? "Продажа яхт" : fleetSectionCopy(key, "ru").name) + "</a>",
  ).join("");
  const controls = [["first", "В начало", "⇤"], ["up", "Выше", "↑"], ["down", "Ниже", "↓"], ["last", "В конец", "⇥"]];
  const resource = section === salesCatalog ? "sales" : "vessels";
  const rows = vessels.map(vessel => '<li><div><a href="/admin?section=' + resource + '&amp;id=' + escape(vessel.slug) +
    '">' + escape(vessel.name) + '</a><input type="hidden" name="slug" value="' + escape(vessel.slug) +
    '"></div><div class="fleet-order-buttons">' + controls.map(([move, label, icon]) =>
      '<button class="secondary" type="button" data-move="' + move + '" title="' + label + '" aria-label="' +
      label + ' · ' + escape(vessel.name) + '">' + icon + '</button>',
    ).join("") + '</div></li>').join("");
  const copy = section === salesCatalog ? "← Продажа яхт" : "← Флот";
  return '<a class="back" href="/admin?section=' + resource + '">' + copy + '</a><nav class="calc-scopes flex flex-wrap gap-1.5 mt-0 mb-3 mx-0" aria-label="Категории флота">' +
    tabs + (section === salesCatalog ? '</nav><p>В этом порядке карточки видны в каталоге продажи яхт.</p>'
      : '</nav><p>Этот порядок видят клиенты при сортировке «Рекомендуемые».</p>') +
    (params.has("saved") ? '<p class="saved" role="status">Порядок сохранён.</p>' : '') +
    (rows ? '<form class="sheet" method="post" action="' + href(section) + '" data-fleet-order>' +
      '<input type="hidden" name="revision" value="' + (stored?.revision ?? 0) +
      '"><div class="fleet-order-save flex flex-wrap items-center py-2 border-b border-b-rule"><button type="submit">Сохранить порядок</button><span data-order-status role="status"></span></div>' +
      '<ol class="fleet-order-list ps-7 m-0">' + rows + '</ol></form>' : '<p>В этом каталоге пока нет опубликованных судов.</p>');
}

export async function submitFleetOrder(request: Request, params: URLSearchParams) {
  const section = sectionFrom(params);
  const form = await readUrlEncoded(request, 32 * 1024);
  if (!form) throw new Problem(400, "Проверьте форму порядка.");
  await saveFleetOrder(section, await catalogForOrder(section), form.getAll("slug"), version(form.get("revision")));
  return href(section) + "&saved=1";
}
