// Browser-Test fuer /betreiberpflichten/ und /betreiberpflichten/schaubild/ (Desktop und Mobil).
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
const PAGE = "/betreiberpflichten/";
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

async function open(viewport = { width: 1280, height: 900 }, pagePath = PAGE, consent = false) {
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
  await page.goto(baseUrl + pagePath, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(200);
  // Cookie-Banner wegklicken (nur notwendige), damit er nichts verdeckt
  const decline = page.locator(consent ? "#cookie-accept" : "#cookie-decline");
  if (await decline.isVisible().catch(() => false)) await decline.click();
  return { context, page, errors, foreign };
}

const VIEWPORTS = { desktop: { width: 1280, height: 900 }, mobil: { width: 375, height: 812 } };

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  test(`Hauptseite ${name}: kein horizontales Scrollen, keine Fehler, Pflichtkarten und FAQ bedienbar`, async () => {
    const { context, page, errors } = await open(vp);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `horizontaler Überlauf ${overflow}px`);
    assert.equal(await page.locator("h1").count(), 1);
    assert.equal(await page.locator(".bp-card").count(), 9);
    for (const id of ["pflichten", "betreiber", "verwechslungen", "akteure", "leistungen", "faq", "quellen"]) {
      assert.equal(await page.locator(`#${id}`).count(), 1, id);
    }
    const first = page.locator(".bp-faq-item").first();
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `betreiberpflichten-${name}-oben.png`) });
      await page.locator("#pflichten").scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(SHOTS, `betreiberpflichten-${name}-checkliste.png`) });
      await page.screenshot({ path: path.join(SHOTS, `betreiberpflichten-${name}-ganz.png`), fullPage: true });
    }
    await first.locator("summary").click();
    assert.equal(await first.evaluate((d) => d.open), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test(`Schaubild ${name}: Tabelle lesbar, Druckknopf vorhanden, keine Fehler`, async () => {
    const { context, page, errors } = await open(vp, "/betreiberpflichten/schaubild/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `horizontaler Überlauf ${overflow}px`);
    assert.equal(await page.locator(".sb-table tbody tr").count(), 9);
    assert.ok(await page.locator("#sb-print").isVisible());
    // Alle Spalten ohne seitliches Wischen sichtbar: jede Zelle liegt vollständig im Viewport-Breitenbereich
    const cut = await page.$$eval(".sb-table td, .sb-table tbody th", (cells) =>
      cells.filter((c) => { const r = c.getBoundingClientRect(); return r.right > window.innerWidth + 1 || r.left < -1; }).length);
    assert.equal(cut, 0, `${cut} Zellen abgeschnitten`);
    if (SHOTS) {
      await page.screenshot({ path: path.join(SHOTS, `schaubild-${name}.png`), fullPage: true });
      if (name === "desktop") {
        await page.emulateMedia({ media: "print" });
        await page.pdf({ path: path.join(SHOTS, "schaubild-druck.pdf"), format: "A4", landscape: true, printBackground: true });
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test("Tracking: CTA-Klick nur mit Einwilligung, mit Position und Ziel", async () => {
  // ohne Einwilligung
  let { context, page } = await open(VIEWPORTS.desktop);
  await page.evaluate(() => { document.addEventListener("click", (e) => e.preventDefault()); });
  await page.locator('[data-bp-cta="pflicht-instandhaltung"]').first().click();
  let events = await page.evaluate(() => (window.dataLayer || []).filter((a) => a[0] === "event" && a[1] === "betreiberpflichten_cta_click").length);
  assert.equal(events, 0);
  await context.close();
  // mit Einwilligung
  ({ context, page } = await open(VIEWPORTS.desktop, PAGE, true));
  await page.evaluate(() => { document.addEventListener("click", (e) => e.preventDefault()); });
  await page.locator('[data-bp-cta="pflicht-instandhaltung"]').first().click();
  const ev = await page.evaluate(() => (window.dataLayer || []).filter((a) => a[0] === "event" && a[1] === "betreiberpflichten_cta_click").map((a) => a[2]));
  assert.equal(ev.length, 1);
  assert.deepEqual(ev[0], { cta_position: "pflicht-instandhaltung", ziel: "vertragscheck" });
  const conv = await page.evaluate(() => (window.dataLayer || []).filter((a) => a[1] === "form_submit_kontakt").length);
  assert.equal(conv, 0);
  await context.close();
});
