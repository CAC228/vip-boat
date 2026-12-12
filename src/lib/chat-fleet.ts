import type { FleetSection, RentalVessel } from "@/data/rental";

const clean = (text: string) => text.toLowerCase().replaceAll("ё", "е").replace(/[^\p{L}\d]+/gu, " ").trim();
const guestCount = /(?<![\p{L}\d])(?:нас\s+(?:(?:теперь|будет|всего)\s+){0,2}(\d{1,4})(?=\s*(?:$|\n|[,.!?;…—](?!\d)))|(\d{1,4})\s*(?:гост(?:ь|я|ю|ем|е|и|ей|ям|ями|ях)?|человек(?:а|ом)?|чел|guests?|people))(?![\p{L}\d])/giu;
const oneOption = /(?:^| )(?:одно|один|одну|1|one) (?:подходящ\p{L}* |suitable )?(?:судно|вариант|яхту|катер|теплоход|boat|vessel|option|yacht)(?: |$)/u;

const vesselTypes: [FleetSection, RegExp][] = [
  ["arenda-parusnyh-yacht", /(?:^| )(?:парусн\p{L}* яхт\p{L}*|парусник\p{L}*|sailing yachts?)(?: |$)/u],
  ["arenda-yachty", /(?:^| )(?:яхт[ауые]|яхт|yachts?)(?: |$)/u],
  ["arenda-catera", /(?:^| )(?:катер(?:а|ов)?|motorboats?)(?: |$)/u],
  ["arenda-teplohoda", /(?:^| )(?:теплоход(?:а|ы|ов)?|riverboats?)(?: |$)/u],
];

function requestedSection(questions: string[]) {
  for (let i = questions.length - 1; i >= 0; i--) {
    const text = clean(questions[i]);
    if (/(?:любое судно|любой тип|тип не важен|без разницы|any vessel)/u.test(text)) return;
    // В следующих репликах сохраняем только явно заданное ограничение.
    const strict = text.match(/(?:^| )(?:только|именно|only) (.+)$/u)?.[1];
    const request = strict ?? (i === questions.length - 1
      ? text.match(/(?:^| )(?:нужна|нужен|нужны|ищу|ищем|хочу|хотим|подбери(?:те)?|предложи(?:те)?|need|want|suggest) (.+)$/u)?.[1]
      : undefined);
    if (!request) continue;
    if (/(?:^| )(?:или|либо|or)(?: |$)/u.test(request)) return;
    const section = vesselTypes.find(([, pattern]) => pattern.test(request))?.[0];
    if (section) return section;
  }
}

export function selectChatFleet(fleet: RentalVessel[], page: string, questions: string[]) {
  const counts = questions.flatMap(text => Array.from(text.matchAll(guestCount), match => Number(match[1] ?? match[2])));
  const guests = counts.findLast(count => count > 0);
  const question = clean(questions.at(-1) || "");
  const mentioned = fleet.find(vessel => {
    const name = clean(vessel.name).replace(/^(?:яхта|катер|теплоход|аренда теплохода) /, "");
    return name.length >= 4 && (" " + question + " ").includes(" " + name + " ");
  });
  const focus = mentioned ?? fleet.find(vessel => vessel.href === page);

  if (guests) {
    // Открытая карточка нужна для ответа о ней. Её категория сама по себе не ограничивает подбор.
    const section = requestedSection(questions);
    const price = (vessel: RentalVessel) => vessel.price || Number.MAX_SAFE_INTEGER;
    const choices = fleet.filter(vessel => vessel.capacity >= guests && (!section || vessel.section === section))
      .sort((a, b) => a.capacity - b.capacity || price(a) - price(b))
      .slice(0, oneOption.test(question) ? 1 : 3);
    return { guests, focus, choices };
  }

  const words = [...new Set(clean(questions.slice(-3).join(" ")).match(/[\p{L}\d]{3,}/gu) ?? [])].slice(0, 40);
  const section = page.split("/")[1];
  const score = (vessel: RentalVessel) => {
    const name = clean(vessel.name);
    return (vessel === focus ? 20 : 0) + (vessel.section === section ? 3 : 0)
      + words.reduce((sum, word) => sum + (name.includes(word) ? 5 : 0), 0);
  };
  const choices = [...fleet].sort((a, b) => score(b) - score(a)).slice(0, 10);
  return { guests, focus, choices };
}
