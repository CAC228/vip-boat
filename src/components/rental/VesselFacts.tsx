type Fact = { label: string; value?: string };

function parseFact(row: string): Fact {
  const match = /^(.*?)\s*(?:\s[—–-]\s|:\s+)\s*(.+)$/.exec(row.trim());
  return match && match[1] ? { label: match[1].trim(), value: match[2].trim() } : { label: row.trim() };
}

export function VesselFacts({ specifications = [], amenities, language = "ru" }: { specifications?: string[]; amenities: string[]; language?: "ru" | "en" | "zh" }) {
  const labels = { ru: ["Характеристики", "Удобства на борту"], en: ["Specifications", "Amenities on board"], zh: ["船只参数", "船上设施"] }[language];
  const rows = specifications.filter(row => row.trim()).map(parseFact);
  const facts = rows.filter(row => row.value !== undefined);
  const normalize = (text: string) => text.trim().toLocaleLowerCase("ru");
  const represented = new Set(facts.flatMap(({ label, value }) => [normalize(label), ...(value ? [normalize(value)] : [])]));
  const extras = [...new Set([...rows.filter(row => !row.value).map(row => row.label), ...amenities])]
    .filter(item => item.trim() && !represented.has(normalize(item)));
  return <>
    {facts.length > 0 && <dl className="vessel-facts grid grid-cols-1 mt-5 mb-4 mx-0" aria-label={labels[0]}>
      {facts.map(({ label, value }, i) => <div key={i}>
        <dt>{label}</dt><dd>{value}</dd>
      </div>)}
    </dl>}
    {extras.length > 0 && <ul className="tags flex flex-wrap gap-2 mt-0 mb-5.5 mx-0" aria-label={labels[1]}>
      {extras.map(item => <li key={item}>{item}</li>)}
    </ul>}
  </>;
}
