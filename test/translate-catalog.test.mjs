import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const key = Buffer.from("11111111-2222-3333-4444-555555555555:66666666-7777-8888-9999-000000000000").toString("base64");

test("catalog translation script writes en and zh copies for every requested card", async () => {
  const requests = [];
  const server = createServer(async (request, response) => {
    const parts = [];
    for await (const chunk of request) parts.push(chunk);
    const send = payload => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(payload));
    if (request.url === "/oauth") return send({ access_token: "local", expires_at: Date.now() + 600_000 });
    const { messages } = JSON.parse(Buffer.concat(parts).toString("utf8"));
    const [system, user] = messages.map(message => message.content);
    requests.push(system);
    const chinese = system.includes("китайский");
    const answer = user.split("\n").map(line => line && (chinese ? "中 " : "EN ") + line.replace(/[а-яё]/gi, "x")).join("\n");
    send({ choices: [{ message: { content: answer } }] });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const dir = mkdtempSync(join(tmpdir(), "vip-translate-"));
  try {
    const out = join(dir, "migration.sql");
    await run(process.execPath, ["scripts/translate-catalog.mjs", "--only", "fitzgerald,valaam", "--out", out, "--cache", join(dir, "cache.json")], {
      env: { ...process.env, GIGACHAT_AUTH_KEY: key, GIGACHAT_SCOPE: "GIGACHAT_API_PERS", GIGACHAT_TRANSLATE_MODEL: "", GIGACHAT_OAUTH_URL: base + "/oauth", GIGACHAT_COMPLETIONS_URL: base + "/completion" },
    });
    const sql = readFileSync(out, "utf8");
    const rows = [...sql.matchAll(/\('([^']+)', \$vipboat\$([\s\S]*?)\$vipboat\$::jsonb, 1\)/g)].map(m => [m[1], JSON.parse(m[2])]);
    assert.deepEqual(rows.map(([key]) => key).sort(), ["source-translation/arenda-teplohoda/fitzgerald", "source-translation/cruises/valaam"]);
    const [, boat] = rows.find(([key]) => key.endsWith("fitzgerald"));
    const source = readFileSync("prisma/migrations/0005_catalog_source/migration.sql", "utf8");
    const card = JSON.parse(JSON.parse(/\('source-catalog\/arenda-teplohoda\/fitzgerald', \$vipboat\$([\s\S]*?)\$vipboat\$/.exec(source)[1]));
    for (const language of ["en", "zh"]) {
      const copy = boat[language];
      assert.ok(copy.name && copy.description && copy.body && copy.faq && copy.pier);
      assert.equal(copy.specifications.length, card.attributes.length);
      assert.equal(copy.amenities.length, card.amenities.length);
      assert.equal(copy.body.split("\n\n").length, card.body.split(/\n{2,}/).length);
    }
    assert.match(boat.zh.description, /^中 /);
    assert.match(sql, /ON CONFLICT \(key\) DO NOTHING;\n$/);
    const calls = requests.length;
    await run(process.execPath, ["scripts/translate-catalog.mjs", "--only", "fitzgerald,valaam", "--out", out, "--cache", join(dir, "cache.json")], {
      env: { ...process.env, GIGACHAT_AUTH_KEY: key, GIGACHAT_SCOPE: "GIGACHAT_API_PERS", GIGACHAT_TRANSLATE_MODEL: "", GIGACHAT_OAUTH_URL: base + "/oauth", GIGACHAT_COMPLETIONS_URL: base + "/completion" },
    });
    assert.equal(requests.length, calls);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    server.closeAllConnections();
    server.close();
  }
});

test("catalog translation stops at once with a clear reason when GigaChat refuses the key", async () => {
  let tokenCalls = 0;
  const server = createServer((request, response) => {
    tokenCalls++;
    response.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ code: 7, message: "scope from db not fully includes consumed scope" }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const dir = mkdtempSync(join(tmpdir(), "vip-translate-"));
  const env = { ...process.env, GIGACHAT_SCOPE: "GIGACHAT_API_PERS", GIGACHAT_OAUTH_URL: base + "/oauth", GIGACHAT_COMPLETIONS_URL: base + "/c" };
  const args = ["scripts/translate-catalog.mjs", "--out", join(dir, "m.sql"), "--cache", join(dir, "c.json")];
  try {
    const refused = await run(process.execPath, args, { env: { ...env, GIGACHAT_AUTH_KEY: key } }).catch(error => error);
    assert.equal(refused.code, 1);
    assert.match(refused.stderr, /HTTP 400 7: scope from db not fully includes consumed scope \(ключ выпущен для другой версии API/);
    assert.equal(tokenCalls, 1);
    const broken = await run(process.execPath, args, { env: { ...env, GIGACHAT_AUTH_KEY: key.slice(0, -5) + ">" } }).catch(error => error);
    assert.equal(broken.code, 1);
    assert.match(broken.stderr, /GIGACHAT_AUTH_KEY повреждён/);
    assert.equal(tokenCalls, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    server.closeAllConnections();
    server.close();
  }
});

test("a failed card in a parallel batch never leaves a partial migration", async t => {
  const dir = mkdtempSync(join(tmpdir(), "vip-translate-"));
  const out = join(dir, "migration.sql");
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/oauth") return res.end(JSON.stringify({ access_token: "mock", expires_at: Date.now() + 600000 }));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { messages } = JSON.parse(Buffer.concat(chunks).toString());
    const [system, input] = messages.map(m => m.content);
    const content = /Валаам/i.test(input) ? "Я не могу перевести" :
      input.split("\n").map(line => line && (system.includes("китайский") ? "中文" : "Test")).join("\n");
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const args = ["scripts/translate-catalog.mjs", "--only", "yalta,valaam,fitzgerald", "--concurrency", "2",
    "--upsert", "--out", out, "--cache", join(dir, "cache.json")];
  const failure = await run(process.execPath, args, {
    env: { ...process.env, GIGACHAT_AUTH_KEY: key, GIGACHAT_SCOPE: "GIGACHAT_API_PERS",
      GIGACHAT_OAUTH_URL: base + "/oauth", GIGACHAT_COMPLETIONS_URL: base + "/completion" },
  }).catch(error => error);
  assert.equal(failure.code, 1, failure.stderr);
  assert.match(failure.stderr, /cruises\/valaam/);
  assert.match(failure.stderr, /миграция не записана/);
  assert.match(failure.stdout, /fitzgerald/);
  assert.equal(existsSync(out), false);
});
