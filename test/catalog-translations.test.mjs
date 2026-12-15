import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { testDatabase } from "./database.mjs";
import { translationRefusal as refusal } from "../src/lib/translation-check.ts";

test("catalog translations are complete, without GigaChat refusals or leftover Russian", async t => {
  const { db, close } = await testDatabase();
  t.after(close);
  const entries = prefix => db.boatRecord.findMany({ where: { key: { startsWith: prefix + "/" } } });
  const cards = (await entries("source-catalog")).map(row => row.key.slice("source-catalog/".length));
  assert.ok(cards.length > 0, "Каталог пуст");
  const file = process.env.CATALOG_TRANSLATIONS;
  const rows = file
    ? [...readFileSync(file, "utf8").matchAll(/\('source-translation\/([^']+)', \$vipboat\$([\s\S]*?)\$vipboat\$::jsonb, 1\)/g)]
        .map(match => [match[1], JSON.parse(match[2])])
    : (await entries("source-translation")).map(row => [row.key.slice("source-translation/".length), row.payload]);
  assert.deepEqual(rows.map(([key]) => key).sort(), cards.sort());
  const problems = [];
  for (const [key, copy] of rows)
    for (const language of ["en", "zh"]) {
      if (!copy[language]?.name?.trim() || !copy[language]?.description?.trim()) problems.push(`${key} ${language}: нет названия или описания`);
      for (const [field, value] of Object.entries(copy[language] ?? {})) {
        const text = [value].flat().join("\n");
        if (refusal.test(text)) problems.push(`${key} ${language}.${field}: отказ GigaChat вместо перевода`);
        else if (/[а-яё]/i.test(text)) problems.push(`${key} ${language}.${field}: осталась кириллица «${text.match(/.{0,20}[а-яё]+/i)[0]}»`);
      }
    }
  assert.deepEqual(problems, [], "Проверьте переводы и подготовьте новую миграцию");
});
