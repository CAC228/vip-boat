import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { readdirSync } from "node:fs";
const latest = readdirSync("prisma/migrations").filter(name => name.includes("catalog_translations")).sort().at(-1);
const file = process.env.CATALOG_TRANSLATIONS ?? "prisma/migrations/" + latest + "/migration.sql";
const refusal = /языков\S* модел|не облада\S* собственн\S* мнени|ответ сгенерирован|as an ai/i;

test("catalog translations are complete, without GigaChat refusals or leftover Russian", { skip: !existsSync(file) && "translations are not generated yet" }, () => {
  const rows = [...readFileSync(file, "utf8").matchAll(/\('source-translation\/([^']+)', \$vipboat\$([\s\S]*?)\$vipboat\$::jsonb, 1\)/g)]
    .map(match => [match[1], JSON.parse(match[2])]);
  const source = readFileSync("prisma/migrations/0005_catalog_source/migration.sql", "utf8");
  const cards = [...source.matchAll(/\('source-catalog\/([^']+)', /g)].map(match => match[1]);
  assert.deepEqual(rows.map(([key]) => key).sort(), cards.sort());
  const problems = [];
  for (const [key, copy] of rows)
    for (const language of ["en", "zh"]) {
      if (!copy[language]?.name || !copy[language]?.description) problems.push(`${key} ${language}: нет названия или описания`);
      for (const [field, value] of Object.entries(copy[language] ?? {})) {
        const text = [value].flat().join("\n");
        if (refusal.test(text)) problems.push(`${key} ${language}.${field}: отказ GigaChat вместо перевода`);
        else if (/[а-яё]/i.test(text)) problems.push(`${key} ${language}.${field}: осталась кириллица «${text.match(/.{0,20}[а-яё]+/i)[0]}»`);
      }
    }
  assert.deepEqual(problems, [], "Перезапустите npm run catalog:translate");
});
