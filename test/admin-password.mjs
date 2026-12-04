import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const auth = password => ({ Authorization: "Basic " + Buffer.from("admin:" + password).toString("base64") });
const access = (base, password) => fetch(base + "/api/admin/site", { headers: auth(password) });
const change = (base, password, body, extraHeaders = {}) =>
  fetch(base + "/api/admin/password", { method: "POST", headers: { ...auth(password), "Content-Type":"application/json", ...extraHeaders }, body: JSON.stringify(body) });

export async function verifyInitialPassword({base, data, password, database}) {
  const pageUrl = base + "/admin?section=password";
  assert.equal((await access(base, "incorrect")).status, 401);
  assert.equal((await access(base, "admin")).status, 403);
  const first = await fetch(base + "/admin", { headers: auth("admin"), redirect: "manual" });
  assert.equal(first.status, 303);
  assert.equal(first.headers.get("location"), "/admin?section=password");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ httpCredentials: { username: "admin", password: "admin" }, viewport:{width:320,height:740} });
    await page.goto(base + "/admin");
    await page.getByLabel("Одноразовый код").waitFor();
    assert.equal(page.url(), pageUrl);
    const files = (await readdir(data)).filter(file=>/^admin-setup-[a-f0-9-]+\.txt$/.test(file));
    assert.equal(files.length, 1);
    const setupCode = (await readFile(join(data, files[0]), "utf8")).trim();
    assert.ok(setupCode.length >= 24);
    assert.ok(!(await page.content()).includes(setupCode));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    const input = { currentPassword:"admin", newPassword:password, confirmation:password };
    assert.equal((await change(base, "admin", input)).status,403);
    assert.equal((await change(base, "admin", {...input,setupCode}, {Origin:"https://other.invalid"})).status,403);
    await page.getByLabel("Одноразовый код").fill(setupCode);
    await page.getByLabel("Текущий пароль").fill("admin");
    await page.getByLabel("Новый пароль", {exact:true}).fill(password);
    await page.getByLabel("Повторите новый пароль").fill(password);
    await page.getByRole("button",{name:"Сохранить пароль"}).click();
    await page.getByRole("heading",{name:"Пароль изменён"}).waitFor();
    assert.ok(!(await readdir(data)).includes(files[0]));
    assert.equal((await access(base, "admin")).status,401);
    assert.equal((await access(base, password)).status,200);
    const stored = (await database.pool.query("SELECT payload FROM vip_boat_records WHERE key='private/admin-password'")).rows[0].payload;
    assert.deepEqual(Object.keys(stored).sort(), ["hash","salt"]);
    assert.ok(!JSON.stringify(stored).includes(password));
    const next = await browser.newPage({httpCredentials:{username:"admin",password}});
    await next.goto(base + "/admin");
    await next.getByRole("navigation",{name:"Управление"}).getByRole("link",{name:"Пароль",exact:true}).click();
    assert.equal(await next.getByLabel("Одноразовый код").count(),0);
    assert.equal(await next.getByLabel("Текущий пароль").count(),1);
  } finally { await browser.close(); }
}

export async function verifyPasswordRotation({base, password, restart}) {
  const replacement = randomUUID();
  const body = { currentPassword:password, newPassword:replacement, confirmation:replacement };
  for (const bad of [{currentPassword:"incorrect"}, {confirmation:"incorrect"}, {newPassword:"a",confirmation:"a"}, {newPassword:password,confirmation:password}])
    assert.equal((await change(base, password, {...body,...bad})).status,422);
  const alternatives = [body, {...body,newPassword:randomUUID()}];
  alternatives[1].confirmation = alternatives[1].newPassword;
  const results = await Promise.all(alternatives.map(input=>change(base,password,input)));
  assert.equal(results.filter(r=>r.status===200).length,1);
  assert.ok(results.every(r=>[200,401,409,422].includes(r.status)));
  const winner = alternatives[results.findIndex(r=>r.status===200)].newPassword;
  await restart();
  assert.equal((await access(base,"admin")).status,401);
  assert.equal((await access(base,password)).status,401);
  assert.equal((await access(base,winner)).status,200);
  assert.equal((await fetch(base+"/api/v1/password")).status,404);
  console.log("OK · first password setup, private API, browser rotation, expired credentials and PostgreSQL restart persistence");
}
