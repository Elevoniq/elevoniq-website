// Browser-Test fuer den Pruefbericht-Check (/einzelleistungen/pruefbericht-check/).
// Ausfuehren: `npm run test:e2e`.
//
// - eigener statischer Server, System-Chrome (wie die uebrigen e2e-Tests)
// - /api/upload wird im Browser simuliert: es wird KEINE Anfrage an hub-backend verschickt
// - nur synthetische Test-PDFs, keine echten Kundendokumente
// - jede Anfrage an fremde Hosts (Google, Cloudflare) wird abgebrochen und nur gezaehlt
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAGE = "/einzelleistungen/pruefbericht-check/";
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

// Synthetisches PDF beliebiger Groesse (kein echtes Dokument)
const pdf = (name, bytes = 2048) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.concat([Buffer.from("%PDF-1.4\n% Synthetische Testdatei\n"), Buffer.alloc(Math.max(0, bytes - 40), 0x20), Buffer.from("\n%%EOF\n")]),
});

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

const MIRROR = () => {
  const dl = [];
  const origPush = Array.prototype.push;
  dl.push = function () {
    for (const a of arguments) {
      try {
        if (a && a[0] === "event") {
          const log = JSON.parse(sessionStorage.getItem("__ev") || "[]");
          const params = {};
          for (const k in a[2] || {}) params[k] = typeof a[2][k] === "function" ? "[fn]" : a[2][k];
          log.push({ name: a[1], params });
          sessionStorage.setItem("__ev", JSON.stringify(log));
        }
      } catch {}
    }
    return origPush.apply(this, arguments);
  };
  window.dataLayer = dl;
};

const FAKE_GTAG = `(function(){var dl=window.dataLayer=window.dataLayer||[];
function h(a){if(a&&a[0]==='event'&&a[2]&&typeof a[2].event_callback==='function'){setTimeout(a[2].event_callback,20);}}
for(var i=0;i<dl.length;i++)h(dl[i]);var p=dl.push;dl.push=function(){for(var j=0;j<arguments.length;j++)h(arguments[j]);return p.apply(this,arguments);};})();`;

async function session({ consent = "accept", apiStatus = 201, apiBody, component = false } = {}) {
  const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
  const local = new URL(baseUrl).host;
  const s = { uploads: [], foreign: [] };
  await context.addInitScript(MIRROR);
  await context.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.host === local && u.pathname === "/api/upload") {
      s.uploads.push(route.request().postDataBuffer()?.toString("latin1") || "");
      await new Promise((r) => setTimeout(r, 150));
      return route.fulfill({
        status: apiStatus, contentType: "application/json",
        body: JSON.stringify(apiBody || (apiStatus < 300 ? { ok: true } : { error: "Testfehler" })),
      });
    }
    if (u.host === local || u.protocol === "data:") return route.continue();
    s.foreign.push(u.href);
    if (u.hostname === "www.googletagmanager.com" && u.pathname === "/gtag/js") {
      return route.fulfill({ status: 200, contentType: "text/javascript", body: FAKE_GTAG });
    }
    return route.abort();
  });
  if (component) await withComponent(context);
  s.context = context;
  s.page = await context.newPage();
  await s.page.goto(baseUrl + PAGE, { waitUntil: "domcontentloaded" });
  await s.page.waitForTimeout(150);
  if (consent === "accept") await s.page.click("#cookie-accept");
  if (consent === "decline") await s.page.click("#cookie-decline");
  await s.page.waitForTimeout(150);
  s.fill = async () => {
    await s.page.fill('input[name="sf_email"]', "test@example.com");
    if (await s.page.isVisible('input[name="sf_besteller_typ"][value="unternehmer"]')) await s.page.check('input[name="sf_besteller_typ"][value="unternehmer"]'); // Bestellblock nur bei data-pb-orders="on"
    if (await s.page.isVisible('input[name="sf_agb"]')) await s.page.check('input[name="sf_agb"]'); // Bestellblock nur bei data-pb-orders="on"
    if (await s.page.isVisible('input[name="widerrufsverzicht"]')) await s.page.check('input[name="widerrufsverzicht"]'); // Bestellblock nur bei data-pb-orders="on"
  };
  s.all = async () => JSON.parse((await s.page.evaluate(() => sessionStorage.getItem("__ev"))) || "[]");
  s.events = async () => (await s.all()).filter((e) => e.name === "form_submit_kontakt");
  return s;
}


test("Erfolg: CTA-Klick, Upload-Start einmal, genau eine Conversion ohne PII, dann /danke/", async () => {
  const s = await session();
  await s.page.click('.page-hero [data-pb-cta="hero"]');
  await s.page.waitForTimeout(100);
  await s.fill();
  await s.page.setInputFiles("#pb-file-input", [pdf("pruefbericht.pdf")]);
  await s.page.setInputFiles("#pb-file-input", [pdf("pruefbericht-2.pdf"), pdf("pruefbericht-3.pdf")]);
  const btn = s.page.locator("#pruefbericht-form button[type=submit]");
  await btn.click();
  await btn.click({ force: true }).catch(() => {});
  await s.page.waitForURL(/\/danke\/\?produkt=pruefbericht-check$/, { timeout: 5000 });
  assert.equal(s.uploads.length, 1, "genau eine Uebermittlung");
  assert.match(s.uploads[0], /name="queueType"\r\n\r\nassessment-report/);
  assert.match(s.uploads[0], /name="sf_anliegen"\r\n\r\neinordnen/);
  const all = await s.all();
  const names = all.map((e) => e.name);
  assert.equal(names.filter((n) => n === "pruefbericht_cta_click").length, 1);
  assert.equal(all.find((e) => e.name === "pruefbericht_cta_click").params.cta_position, "hero");
  assert.equal(names.filter((n) => n === "pruefbericht_upload_start").length, 1, "Upload-Start nur einmal");
  const conv = await s.events();
  assert.equal(conv.length, 1);
  assert.equal(conv[0].params.produkt, "pruefbericht-check");
  assert.doesNotMatch(JSON.stringify(all), /example\.com|pruefbericht[-.0-9]*\.pdf/);
  await s.page.waitForTimeout(100);
  assert.match(await s.page.textContent("#danke-subline"), /Prüfbericht erhalten/);
  assert.match(await s.page.textContent("#danke-steps"), /Eingangsbestätigung[\s\S]*noch keine Auswertung[\s\S]*Fertige Auswertung[\s\S]*im ELEVATOR HUB® bereit/);
  assert.equal(await s.page.getAttribute("#danke-hub", "href"), "https://customer.elevoniq.de/");
  await s.context.close();
});

test("Fehler vom Server: keine Conversion, keine Weiterleitung, Eingaben bleiben", async () => {
  const s = await session({ apiStatus: 502 });
  await s.fill();
  await s.page.setInputFiles("#pb-file-input", [pdf("pruefbericht.pdf")]);
  await s.page.click("#pruefbericht-form button[type=submit]");
  await s.page.waitForSelector("#pb-error", { state: "visible" });
  assert.equal(new URL(s.page.url()).pathname, PAGE);
  assert.equal((await s.events()).length, 0);
  assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
  assert.equal(await s.page.locator("#pruefbericht-form button[type=submit]").isDisabled(), false);
  await s.context.close();
});

test("Pflichtfelder: ohne Datei oder E-Mail keine Uebermittlung; Name und Firma optional", async () => {
  const s = await session();
  if (await s.page.isVisible('input[name="sf_besteller_typ"][value="unternehmer"]')) await s.page.check('input[name="sf_besteller_typ"][value="unternehmer"]'); // Bestellblock nur bei data-pb-orders="on"
  if (await s.page.isVisible('input[name="sf_agb"]')) await s.page.check('input[name="sf_agb"]'); // Bestellblock nur bei data-pb-orders="on"
  if (await s.page.isVisible('input[name="widerrufsverzicht"]')) await s.page.check('input[name="widerrufsverzicht"]'); // Bestellblock nur bei data-pb-orders="on"
  await s.page.click("#pruefbericht-form button[type=submit]");
  await s.page.waitForSelector("#pb-error", { state: "visible" });
  assert.equal(s.uploads.length, 0);
  await s.page.setInputFiles("#pb-file-input", [pdf("pruefbericht.pdf")]);
  await s.page.click("#pruefbericht-form button[type=submit]");
  assert.equal(s.uploads.length, 0, "ohne E-Mail keine Uebermittlung");
  await s.page.fill('input[name="sf_email"]', "test@example.com");
  await s.page.click("#pruefbericht-form button[type=submit]");
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  assert.equal(s.uploads.length, 1, "Name und Firma sind optional");
  await s.context.close();
});

test("ohne Einwilligung: Upload und Weiterleitung, keine Events, keine Anfrage an Google", async () => {
  const s = await session({ consent: "decline" });
  await s.page.click('.page-hero [data-pb-cta="hero"]');
  await s.fill();
  await s.page.setInputFiles("#pb-file-input", [pdf("pruefbericht.pdf")]);
  await s.page.click("#pruefbericht-form button[type=submit]");
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  assert.equal((await s.all()).length, 0);
  assert.equal(s.foreign.filter((u) => /google/.test(u)).length, 0);
  await s.context.close();
});

test("mobil (375 px): kein seitliches Scrollen", async () => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  await context.route("**/*", (route) => (new URL(route.request().url()).host === new URL(baseUrl).host ? route.continue() : route.abort()));
  const page = await context.newPage();
  await page.goto(baseUrl + PAGE, { waitUntil: "load" });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `seitlicher Ueberlauf ${overflow}px`);
  await context.close();
});

// ---- Vorher-Nachher-Komponente (eiq-ba) ----

// Kleines synthetisches Bild (SVG als data-URI), keine Datei im Repository
const DEMO_IMG = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#F4F7F6"/><text x="80" y="160" font-size="96">Synthetisches Testbild</text></svg>');
const REAL_MEDIA = `<button type="button" class="eiq-ba__media" data-eiq-ba-full="${DEMO_IMG}" data-eiq-ba-title="Testbild Nachher"><img src="${DEMO_IMG}" width="1600" height="1200" alt="Synthetisches Testbild" loading="lazy" decoding="async"><span class="eiq-ba__zoom-hint" aria-hidden="true">Vergrößern</span></button>`;

// Der Bereich ist bis zur Bildlieferung nicht auf der Seite. Die Tests bauen ihn aus der Vorlage ein,
// optional mit synthetischen Bildern statt Platzhaltern (Zustand nach Lieferung der echten Bilder).
function pageHtml({ images = false } = {}) {
  const raw = fs.readFileSync(path.join(root, "einzelleistungen/pruefbericht-check/index.html"), "utf8");
  let ba = fs.readFileSync(path.join(root, "docs/komponenten/vorlagen/pruefbericht-check-vorher-nachher.html"), "utf8");
  if (images) ba = ba.replace(/<div class="eiq-ba__placeholder"[^>]*>[\s\S]*?<\/div>/g, REAL_MEDIA);
  return raw.replace("<!-- KUNDENNUTZEN -->", ba + "\n<!-- KUNDENNUTZEN -->")
    .replace(/<\/body>(?![\s\S]*<\/body>)/, '<script src="../../assets/js/before-after.js" defer></script>\n</body>');
}
async function withComponent(context, opts, url = baseUrl + PAGE) {
  const body = pageHtml(opts);
  await context.route(url, (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body }));
}
async function pageWithImages(context) { await withComponent(context, { images: true }); }

async function panelBoxes(width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  await context.route("**/*", (route) => (["127.0.0.1", ""].includes(new URL(route.request().url()).hostname) || route.request().url().startsWith("data:") ? route.continue() : route.abort()));
  await withComponent(context);
  const page = await context.newPage();
  await page.goto(baseUrl + PAGE, { waitUntil: "load" });
  const b = await page.locator(".eiq-ba__panel--before").boundingBox();
  const a = await page.locator(".eiq-ba__panel--after").boundingBox();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await context.close();
  return { b, a, overflow };
}

test("Vorher/Nachher: Desktop nebeneinander, mobil untereinander, ohne Ueberlauf", async () => {
  const d = await panelBoxes(1280);
  assert.ok(Math.abs(d.b.y - d.a.y) < 4, "Desktop: gleiche Hoehe");
  assert.ok(d.a.x > d.b.x + d.b.width, "Desktop: Nachher rechts von Vorher");
  const m = await panelBoxes(375);
  assert.ok(m.a.y >= m.b.y + m.b.height, "mobil: Nachher unter Vorher");
  assert.ok(m.overflow <= 0, `mobil: seitlicher Ueberlauf ${m.overflow}px`);
});

test("Vorher/Nachher: CTA fuehrt zum Upload-Formular und meldet cta_position", async () => {
  const s = await session({ component: true });
  await s.page.click('.eiq-ba [data-pb-cta="vorher-nachher"]');
  await s.page.waitForTimeout(400);
  assert.match(s.page.url(), /#pruefbericht-formular$/);
  const ev = (await s.all()).filter((e) => e.name === "pruefbericht_cta_click");
  assert.equal(ev.length, 1);
  assert.equal(ev[0].params.cta_position, "vorher-nachher");
  assert.equal(s.uploads.length, 0, "kein Upload durch den CTA");
  await s.context.close();
});

test("Vorher/Nachher: Bild vergroessern, mit Esc und Schliessen-Knopf schliessen", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  await context.route("**/*", (route) => (new URL(route.request().url()).host === new URL(baseUrl).host || route.request().url().startsWith("data:") ? route.continue() : route.abort()));
  await pageWithImages(context);
  const page = await context.newPage();
  await page.goto(baseUrl + PAGE, { waitUntil: "load" });
  assert.equal(await page.locator("[data-eiq-ba-placeholder]").count(), 0);
  const trigger = page.locator(".eiq-ba__panel--after .eiq-ba__media");
  await trigger.click();
  const dlg = page.locator("dialog.eiq-ba-dialog");
  assert.equal(await dlg.evaluate((d) => d.open), true);
  assert.equal(await dlg.locator(".eiq-ba-dialog__title").textContent(), "Testbild Nachher");
  await page.keyboard.press("Escape");
  assert.equal(await dlg.evaluate((d) => d.open), false);
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains("eiq-ba__media")), true, "Fokus zurueck am Bild");
  await page.locator(".eiq-ba__panel--before .eiq-ba__media").click();
  await page.click(".eiq-ba-dialog__close");
  assert.equal(await dlg.evaluate((d) => d.open), false);
  await context.close();
});

test("Vorher/Nachher: auf elevoniq.de werden Platzhalter nicht angezeigt", async () => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === "elevoniq.de") {
      let file = path.join(root, decodeURIComponent(u.pathname));
      try {
        if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
        return route.fulfill({ status: 200, contentType: MIME[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) });
      } catch { return route.fulfill({ status: 404, body: "" }); }
    }
    return route.abort();
  });
  await withComponent(context, {}, "https://elevoniq.de" + PAGE);
  const page = await context.newPage();
  await page.goto("https://elevoniq.de" + PAGE, { waitUntil: "load" });
  assert.equal(await page.locator("#beispielergebnis").isVisible(), false);
  assert.equal(await page.locator("#pruefbericht-formular").isVisible(), true, "Formular bleibt sichtbar");
  await context.close();
});

test("Bestellschalter aus: Bestellblock verborgen, kostenpflichtige Anliegen als unverbindliche Anfrage, keine Bestellfelder", async () => {
  const s = await session({ consent: "decline" });
  assert.equal(await s.page.isVisible("#pb-order-block"), false);
  assert.equal(await s.page.getAttribute("#pruefbericht-form", "data-pb-orders"), "off");
  const texts = await s.page.$$eval("#pb-anliegen-select option", (os) => os.map((o) => o.textContent));
  assert.deepEqual(texts.slice(1), ["Anfrage Mängelangebot prüfen: 148 € netto", "Anfrage Angebote einholen: 249 € netto"]);
  await s.page.selectOption("#pb-anliegen-select", "angebot_pruefen");
  assert.equal((await s.page.textContent("#pb-submit")).trim(), "Prüfbericht auswerten und unverbindlich anfragen");
  assert.ok(await s.page.isVisible("text=Mit dem Absenden geben Sie keine Bestellung ab."));
  await s.fill();
  await s.page.setInputFiles("#pb-file-input", [pdf("pruefbericht.pdf")]);
  // Angebot prüfen braucht das Reparaturangebot (quotation-coverage); ohne geht nichts raus
  assert.ok(await s.page.isVisible("#pb-angebot-field"));
  await s.page.click("#pb-submit");
  await s.page.waitForTimeout(300);
  assert.equal(s.uploads.length, 0);
  await s.page.setInputFiles("#pb-angebot-input", [pdf("angebot.pdf")]);
  await s.page.click("#pb-submit");
  await s.page.waitForURL(/\/danke\//, { timeout: 15000 });
  assert.equal(s.uploads.length, 1);
  assert.match(s.uploads[0], /name="sf_anliegen"\r\n\r\nangebot_pruefen/);
  assert.match(s.uploads[0], /name="sf_angebot_datei"; filename="angebot.pdf"/);
  for (const k of ["sf_agb", "widerrufsverzicht", "sf_besteller_typ", "sf_widerruf"]) assert.doesNotMatch(s.uploads[0], new RegExp(`name="${k}"`), k);
  await s.context.close();
});

test("Angebotsfeld nur bei „Angebot prüfen“ sichtbar; zwei Prüfberichte werden dort abgefangen", async () => {
  const s = await session({ consent: "decline" });
  assert.equal(await s.page.isVisible("#pb-angebot-field"), false);
  assert.equal(await s.page.isDisabled("#pb-angebot-input"), true);
  await s.page.selectOption("#pb-anliegen-select", "angebote_einholen");
  assert.equal(await s.page.isVisible("#pb-angebot-field"), false);
  await s.page.selectOption("#pb-anliegen-select", "angebot_pruefen");
  assert.equal(await s.page.isVisible("#pb-angebot-field"), true);
  await s.fill();
  await s.page.setInputFiles("#pb-file-input", [pdf("teil1.pdf"), pdf("teil2.pdf")]);
  await s.page.setInputFiles("#pb-angebot-input", [pdf("angebot.pdf")]);
  await s.page.click("#pb-submit");
  await s.page.waitForSelector("#pb-error", { state: "visible" });
  assert.match(await s.page.textContent("#pb-error"), /genau einen Prüfbericht und genau ein Angebot/);
  assert.equal(s.uploads.length, 0);
  await s.page.selectOption("#pb-anliegen-select", "einordnen");
  assert.equal(await s.page.isVisible("#pb-angebot-field"), false);
  await s.context.close();
});
