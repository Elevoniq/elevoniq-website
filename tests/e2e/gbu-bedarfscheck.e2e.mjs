// Browser-Test fuer den GBU-Bedarfscheck auf /einzelleistungen/gefaehrdungsbeurteilung/.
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
const PAGE = "/einzelleistungen/gefaehrdungsbeurteilung/";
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

const q = (page) => page.locator("#bedarfscheck .gbu-check__question");
const pick = (page, label) => page.locator("#bedarfscheck .gbu-check__option", { hasText: label }).first().click();

test("Hero-Link fuehrt zum Abschnitt, Check laeuft bis Ergebnis A und uebergibt ans Formular", async () => {
  const { context, page, errors } = await open();
  await page.locator('.page-hero a[href="#bedarfscheck"]').click();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => document.activeElement.className), "btn-primary js-gbu-check-start");

  await page.locator(".js-gbu-check-start").click();
  assert.equal(await page.locator(".js-gbu-check-start").isVisible(), false);
  assert.match(await q(page).textContent(), /aktuelle Gefährdungsbeurteilung/);
  assert.match(await page.locator(".gbu-check__progress-text").textContent(), /Frage 1 von 3/);
  assert.equal(await page.locator("#bedarfscheck .gbu-check__back").count(), 0);
  if (SHOTS) await page.locator("#bedarfscheck").screenshot({ path: path.join(SHOTS, "desktop-frage1.png") });

  await pick(page, "Nein.");
  assert.match(await q(page).textContent(), /Cybergefährdungen/);
  assert.equal(await page.locator("#bedarfscheck .gbu-check__back").count(), 1);
  await pick(page, "Nein.");

  assert.match(await q(page).textContent(), /gemeinsame Erstellung/);
  assert.match(await page.locator("#bedarfscheck").textContent(), /Zwei Leistungen\. Ein Termin\. Weniger Aufwand\./);
  assert.match(await page.locator("#bedarfscheck").textContent(), /ab 649 €/);
  if (SHOTS) await page.locator("#bedarfscheck").screenshot({ path: path.join(SHOTS, "desktop-ergebnis-A.png") });

  await page.locator("#bedarfscheck .gbu-check__cta").click();
  await page.waitForTimeout(600);
  const msg = await page.locator('#anfragen [name="nachricht"]').inputValue();
  assert.match(msg, /Herkunft: GBU-Bedarfscheck/);
  assert.match(msg, /Empfohlene Leistung: Gefährdungsbeurteilung und Cybersecurity-Bewertung/);
  assert.match(await page.locator("#gbu-check-uebernahme").textContent(), /übernommen/);
  // Nichts automatisch abgeschickt
  assert.equal(page.url().includes("/danke/"), false);
  if (SHOTS) await page.locator("#anfragen").screenshot({ path: path.join(SHOTS, "desktop-formular.png") });
  assert.deepEqual(errors, []);
  await context.close();
});

test("Zurueck setzt nachfolgende Antworten zurueck; Frage 3 erscheint nur bei vorhandener Bewertung", async () => {
  const { context, page, errors } = await open();
  await page.locator(".js-gbu-check-start").click();
  await pick(page, "Ja, innerhalb der letzten zwei Jahre");
  await pick(page, "Ja.");
  assert.match(await q(page).textContent(), /technisch verändert/);
  assert.match(await page.locator(".gbu-check__progress-text").textContent(), /Frage 3 von 3/);
  await pick(page, "Nein.");
  assert.match(await q(page).textContent(), /kein offensichtlicher Handlungsbedarf/);

  // Zurück zu Frage 3, dann zu Frage 2, Antwort ändern → Frage 3 entfällt, Ergebnis neu
  await page.locator("#bedarfscheck .gbu-check__back").click();
  assert.match(await q(page).textContent(), /technisch verändert/);
  assert.equal(await page.locator('#bedarfscheck .gbu-check__option[aria-pressed="true"]').count(), 1);
  await page.locator("#bedarfscheck .gbu-check__back").click();
  await page.locator("#bedarfscheck .gbu-check__back").click();
  assert.match(await q(page).textContent(), /aktuelle Gefährdungsbeurteilung/);
  await pick(page, "Nein.");
  await pick(page, "Ich weiß es nicht.");
  assert.match(await q(page).textContent(), /Wir helfen Ihnen bei der Klärung/);
  assert.match(await page.locator("#bedarfscheck").textContent(), /Bereits erkennbarer Bedarf/);
  assert.equal(await page.locator("#bedarfscheck .gbu-check__actions .btn-primary").count(), 1);
  assert.equal(await page.locator('#bedarfscheck a[href*="outlook.office.com"]').count(), 0);
  if (SHOTS) await page.locator("#bedarfscheck").screenshot({ path: path.join(SHOTS, "desktop-ergebnis-G.png") });

  await page.locator("#bedarfscheck .gbu-check__restart").click();
  assert.match(await q(page).textContent(), /aktuelle Gefährdungsbeurteilung/);
  assert.equal(await page.locator('#bedarfscheck .gbu-check__option[aria-pressed="true"]').count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("vollstaendig per Tastatur bedienbar", async () => {
  const { context, page, errors } = await open();
  await page.locator(".js-gbu-check-start").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");          // erste Antwort
  await page.keyboard.press("Tab");          // zweite Antwort: "Ja, aber …"
  await page.keyboard.press("Enter");
  assert.match(await q(page).textContent(), /Cybergefährdungen/);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");          // "Nein."
  await page.keyboard.press("Enter");
  assert.match(await q(page).textContent(), /technisch verändert/);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");          // "Nein."
  await page.keyboard.press("Enter");
  assert.match(await q(page).textContent(), /gemeinsamen Termin/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("mobil: kein horizontales Ueberlaufen, Ergebnis lesbar", async () => {
  const { context, page, errors } = await open({ width: 375, height: 812 });
  await page.locator(".js-gbu-check-start").click();
  await pick(page, "Ja, aber");
  await pick(page, "Ja.");
  await pick(page, "Ja.");
  assert.match(await q(page).textContent(), /fachliche Überprüfung/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `horizontaler Ueberlauf: ${overflow}px`);
  const cta = await page.locator("#bedarfscheck .gbu-check__cta").boundingBox();
  assert.ok(cta.x >= 0 && cta.x + cta.width <= 375);
  if (SHOTS) await page.locator("#bedarfscheck").screenshot({ path: path.join(SHOTS, "mobil-ergebnis-H.png") });
  assert.deepEqual(errors, []);
  await context.close();
});

test("Einzelleistung Cybersecurity: Hinweis sichtbar, Leistung wird ans Formular uebergeben", async () => {
  const { context, page, errors } = await open();
  await page.locator(".js-gbu-check-start").click();
  await pick(page, "Ja, innerhalb der letzten zwei Jahre");
  await pick(page, "Nein.");
  await pick(page, "Nein.");
  assert.match(await q(page).textContent(), /Ergänzen Sie Ihre Cybersecurity-Bewertung/);
  const text = await page.locator("#bedarfscheck").textContent();
  assert.match(text, /Vorhandene Unterlagen können berücksichtigt werden/);
  assert.match(text, /Preis wird nach Prüfung des Leistungsumfangs festgelegt/);
  assert.doesNotMatch(text, /Zwei Leistungen\. Ein Termin/);
  assert.equal(await page.locator("#bedarfscheck .gbu-check__cta").textContent(), "Cybersecurity anfragen");
  if (SHOTS) await page.locator("#bedarfscheck").screenshot({ path: path.join(SHOTS, "desktop-ergebnis-C.png") });
  await page.locator("#bedarfscheck .gbu-check__cta").click();
  await page.waitForTimeout(500);
  const msg = await page.locator('#anfragen [name="nachricht"]').inputValue();
  assert.match(msg, /Empfohlene Leistung: Cybersecurity-Bewertung \(Einzelleistung\)/);
  assert.match(await page.locator("#gbu-check-uebernahme").textContent(), /Cybersecurity-Bewertung \(Einzelleistung\)/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("Einzelleistung GBU: Button 'Gefährdungsbeurteilung anfragen'", async () => {
  const { context, page } = await open({ width: 375, height: 812 });
  await page.locator(".js-gbu-check-start").click();
  await pick(page, "Nein.");
  await pick(page, "Ja.");
  await pick(page, "Nein.");
  assert.equal(await page.locator("#bedarfscheck .gbu-check__cta").textContent(), "Gefährdungsbeurteilung anfragen");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0);
  if (SHOTS) await page.locator("#bedarfscheck").screenshot({ path: path.join(SHOTS, "mobil-ergebnis-D.png") });
  await context.close();
});
