// Browser-Test fuer Kostenrechner und Modellwahl auf /laufende-betreuung/betriebskontrolle/.
// Ausfuehren: `npm run test:e2e` (nicht Teil von `npm test`).
// Gleicher Aufbau wie consent.e2e.mjs: eigener statischer Server, System-Chrome,
// jede Anfrage an fremde Hosts wird abgebrochen. Es wird nichts gesendet.
//
// Optional: SCREENSHOT_DIR=/pfad npm run test:e2e  → Screenshots Desktop/Mobil.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAGE = "/laufende-betreuung/betriebskontrolle/";
const SHOTS = process.env.SCREENSHOT_DIR || "";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon",
};

function startServer() {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(root)) return res.writeHead(403).end();
    try {
      if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
      res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
      res.end(fs.readFileSync(file));
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

let server, baseUrl, browser;

before(async () => {
  server = await startServer();
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = await import("playwright-core");
  const opts = { headless: true };
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH;
  else opts.channel = "chrome";
  browser = await chromium.launch(opts);
});

after(async () => {
  await browser?.close();
  await new Promise((r) => (server ? server.close(r) : r()));
});

async function open(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  const local = new URL(baseUrl).host;
  const foreign = [];
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.host === local || u.protocol === "data:") return route.continue();
    foreign.push(u.href);
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(baseUrl + PAGE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(200);
  // Cookie-Banner wegklicken (nur notwendige), damit er nichts verdeckt
  const decline = page.locator("#cookie-decline");
  if (await decline.isVisible().catch(() => false)) await decline.click();
  return { context, page, errors, foreign };
}


const out = (page, key) => page.locator(`[data-bk-out="${key}"]`).first().textContent();

test("Rechner: Eingabe, Stepper, ungueltige Werte", async () => {
  const { context, page, errors, foreign } = await open();
  assert.equal(await out(page, "fullMonthly"), "39,00 €");
  await page.fill("#bk-count", "12");
  assert.equal(await out(page, "appMonthly"), "71,88 €");
  assert.equal(await out(page, "appYearly"), "862,56 €");
  assert.equal(await out(page, "fullMonthly"), "468,00 €");
  assert.equal(await out(page, "fullYearly"), "5.616,00 €");
  await page.click('[data-bk-step="1"]');
  assert.equal(await page.inputValue("#bk-count"), "13");
  assert.equal(await out(page, "fullMonthly"), "507,00 €");
  await page.fill("#bk-count", "0");
  assert.equal(await out(page, "fullMonthly"), "–");
  assert.equal(await page.getAttribute("#bk-count", "aria-invalid"), "true");
  assert.ok(await page.locator(".js-bk-hint").isVisible());
  await page.fill("#bk-count", "");
  await page.click('[data-bk-step="-1"]');
  assert.equal(await page.inputValue("#bk-count"), "1");
  assert.deepEqual(errors, []);
  assert.equal(foreign.filter((u) => /google/.test(u)).length, 0);
  await context.close();
});

test("Modellwahl uebernimmt Leistungsmodell und Anzahl ins Formular, sendet nichts", async () => {
  const { context, page, errors } = await open();
  let posts = 0;
  page.on("request", (r) => { if (r.url().includes("/api/contact")) posts++; });
  await page.fill("#bk-count", "4");
  await page.locator('#kostenrechner [data-bk-model="full-service"]').click();
  await page.waitForTimeout(600);
  assert.equal(await page.inputValue('#anfragen [name="leistungsmodell"]'), "full-service");
  assert.equal(await page.inputValue('#anfragen [name="anzahl_aufzuege"]'), "4");
  assert.match(await page.locator(".js-bk-handover-note").textContent(), /Aufzugswärter Full-Service, 4 Aufzüge/);
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.name), "name");
  // Wechsel auf App, Anzahl aendern: vom Rechner befuelltes Feld wird aktualisiert
  await page.fill("#bk-count", "6");
  await page.locator('#leistungsmodelle [data-bk-model="app"]').click();
  assert.equal(await page.inputValue('#anfragen [name="leistungsmodell"]'), "app");
  assert.equal(await page.inputValue('#anfragen [name="anzahl_aufzuege"]'), "6");
  // Vom Nutzer eingegebene Anzahl wird nicht ueberschrieben
  await page.fill('#anfragen [name="anzahl_aufzuege"]', "3");
  await page.evaluate(() => document.querySelector('#anfragen [name="anzahl_aufzuege"]').removeAttribute("data-bk-filled"));
  await page.locator('[data-bk-model="unklar"]').click();
  assert.equal(await page.inputValue('#anfragen [name="anzahl_aufzuege"]'), "3");
  assert.equal(await page.inputValue('#anfragen [name="leistungsmodell"]'), "unklar");
  assert.equal(posts, 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("Mobil 360 px: kein horizontaler Ueberlauf der Seite", async () => {
  const { context, page, errors } = await open({ width: 360, height: 780 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `Ueberlauf ${overflow}px`);
  if (SHOTS) {
    await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = "eager"; }));
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOTS, "betriebskontrolle-mobil.png"), fullPage: true });
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("Desktop-Screenshot (optional)", async () => {
  if (!SHOTS) return;
  const { context, page } = await open({ width: 1366, height: 900 });
  await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = "eager"; }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, "betriebskontrolle-desktop.png"), fullPage: true });
  await context.close();
});
