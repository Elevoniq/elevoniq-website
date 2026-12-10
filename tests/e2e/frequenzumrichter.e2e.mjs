// Browser-Test fuer /einzelleistungen/frequenzumrichter/ (SEO-Arbeitspaket Frequenzumrichter).
// Ausfuehren: `npm run test:e2e`.
// - /api/upload wird im Browser simuliert: KEINE Anfrage an hub-backend
// - nur synthetische Testdateien; fremde Hosts werden abgebrochen
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAGE = "/einzelleistungen/frequenzumrichter/";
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
    await s.page.check('input[name="sf_besteller_typ"][value="unternehmer"]');
    await s.page.check('input[name="sf_agb"]');
    await s.page.check('input[name="widerrufsverzicht"]');
  };
  s.all = async () => JSON.parse((await s.page.evaluate(() => sessionStorage.getItem("__ev"))) || "[]");
  s.events = async () => (await s.all()).filter((e) => e.name === "form_submit_kontakt");
  return s;
}



const userInfoOf = (body) => JSON.parse((body.match(/name="userInfo"\r\n\r\n(\{.*?\})\r\n/s) || [])[1] || "null");

test("Nur E-Mail und Pflichtangaben: Upload mit Zusatzfeldern, genau eine Conversion ohne PII, dann /danke/", async () => {
  const s = await session();
  await s.fill();
  await s.page.fill("#sf_telefon", "030 123456");
  await s.page.selectOption("#sf_anlagenstatus", "stillstand");
  await s.page.setInputFiles("#files", [pdf("angebot.pdf"), { name: "typenschild.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]) }]);
  await s.page.click("#frequenzumrichter-form button[type=submit]");
  await s.page.waitForURL(/\/danke\/\?produkt=frequenzumrichter$/, { timeout: 5000 });
  assert.equal(s.uploads.length, 1);
  assert.match(s.uploads[0], /name="queueType"\r\n\r\nother-documents/);
  const info = userInfoOf(s.uploads[0]);
  assert.equal(info.email, "test@example.com");
  assert.equal(info.leistung, "express-angebot");
  assert.equal(info.sf_telefon, "030 123456");
  assert.equal(info.sf_anlagenstatus, "stillstand");
  const conv = await s.events();
  assert.equal(conv.length, 1);
  assert.deepEqual(Object.keys(conv[0].params).filter((k) => !k.startsWith("event_")), ["produkt"]);
  assert.equal(conv[0].params.produkt, "frequenzumrichter");
  assert.doesNotMatch(JSON.stringify(await s.all()), /example\.com|030 123456|angebot\.pdf|typenschild/);
  await s.page.waitForTimeout(100);
  assert.match(await s.page.textContent("#danke-subline"), /Anfrage zum Frequenzumrichter erhalten/);
  await s.context.close();
});

test("Serverfehler 400: Meldung des Servers mit documents@, keine Conversion, Eingaben bleiben", async () => {
  const s = await session({ apiStatus: 400, apiBody: { error: "Bitte geben Sie eine gültige E-Mail-Adresse an." } });
  await s.fill();
  await s.page.click("#frequenzumrichter-form button[type=submit]");
  await s.page.waitForSelector("#fu-error", { state: "visible" });
  assert.match(await s.page.textContent("#fu-error"), /gültige E-Mail-Adresse[\s\S]*documents@elevoniq\.de/);
  assert.equal(await s.page.getAttribute("#fu-error a", "href"), "mailto:documents@elevoniq.de");
  assert.equal((await s.events()).length, 0);
  assert.equal(new URL(s.page.url()).pathname, PAGE);
  assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
  await s.context.close();
});

test("Serverfehler 5xx: keine Conversion, keine Weiterleitung", async () => {
  const s = await session({ apiStatus: 502 });
  await s.fill();
  await s.page.click("#frequenzumrichter-form button[type=submit]");
  await s.page.waitForSelector("#fu-error", { state: "visible" });
  assert.equal((await s.events()).length, 0);
  assert.equal(await s.page.locator("#frequenzumrichter-form button[type=submit]").isDisabled(), false);
  await s.context.close();
});

test("Kostenlose Anfrage: Button und Hinweis eindeutig, Bestellblock verborgen und nicht gesendet", async () => {
  const s = await session({ consent: "decline" });
  assert.equal(await s.page.inputValue("#sf_service"), "express-angebot");
  assert.match(await s.page.textContent("#fu-submit-note"), /kostenlos und unverbindlich/);
  assert.equal((await s.page.textContent("#frequenzumrichter-form button[type=submit]")).trim(), "Kostenlos anfragen");
  assert.equal(await s.page.isVisible("#fu-order-fields"), false);
  await s.fill();
  await s.page.click("#frequenzumrichter-form button[type=submit]");
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  const info = userInfoOf(s.uploads[0]);
  for (const k of ["sf_rechnungsanschrift", "sf_anlagenstandort", "sf_beauftragung"]) assert.ok(!(k in info), k);
  await s.context.close();
});

test("Kostenpflichtige Beauftragung: Rechnungsdaten und Bestätigung Pflicht, Button benennt die Beauftragung", async () => {
  const s = await session({ consent: "decline" });
  await s.page.selectOption("#sf_service", "vor-ort-check");
  assert.equal((await s.page.textContent("#frequenzumrichter-form button[type=submit]")).trim(), "Kostenpflichtig beauftragen");
  assert.match(await s.page.textContent("#fu-submit-note"), /Verbindliche Beauftragung: Vor-Ort-Check 989 €/);
  assert.equal(await s.page.isVisible("#fu-order-fields"), true);
  assert.equal(await s.page.isVisible("#sf_anlagenstandort"), true);
  assert.match(await s.page.textContent("#fu-beauftragung-text"), /verbindlich[\s\S]*989 € netto/);
  // Nur E-Mail und Pflichtangaben reichen jetzt nicht
  await s.fill();
  await s.page.click("#frequenzumrichter-form button[type=submit]");
  await s.page.waitForTimeout(300);
  assert.equal(s.uploads.length, 0, "ohne Rechnungsdaten keine Übermittlung");
  for (const id of ["#sf_vorname", "#sf_nachname", "#sf_firma", "#sf_auftraggeber", "#sf_rechnungsanschrift", "#sf_anlagenstandort"]) {
    assert.equal(await s.page.$eval(id, (el) => el.required), true, id);
  }
  await s.page.fill("#sf_vorname", "Erika");
  await s.page.fill("#sf_nachname", "Test");
  await s.page.fill("#sf_firma", "Test Verwaltung GmbH");
  await s.page.fill("#sf_auftraggeber", "Test Verwaltung GmbH");
  await s.page.fill("#sf_rechnungsanschrift", "Teststrasse 1, 10115 Berlin");
  await s.page.fill("#sf_anlagenstandort", "Beispielweg 2, 10115 Berlin");
  await s.page.check("#sf_beauftragung");
  await s.page.click("#frequenzumrichter-form button[type=submit]");
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  const info = userInfoOf(s.uploads[0]);
  assert.equal(info.leistung, "vor-ort-check");
  assert.equal(info.sf_rechnungsanschrift, "Teststrasse 1, 10115 Berlin");
  assert.equal(info.sf_anlagenstandort, "Beispielweg 2, 10115 Berlin");
  assert.equal(info.sf_beauftragung, "ja");
  assert.equal(info.sf_auftraggeber, "Test Verwaltung GmbH");
  await s.context.close();
});

test("Verbraucher / WEG: Firma optional, Auftraggeber Pflicht, Gesamtpreise inkl. USt.", async () => {
  const s = await session({ consent: "decline" });
  await s.page.selectOption("#sf_service", "angebot-gegenpruefen");
  await s.page.check('input[name="sf_besteller_typ"][value="verbraucher"]');
  assert.equal(await s.page.$eval("#sf_firma", (el) => el.required), false, "Firma optional für Verbraucher");
  assert.equal(await s.page.$eval("#sf_auftraggeber", (el) => el.required), true);
  assert.match(await s.page.textContent("#fu-submit-note"), /296,31 € inkl\. 19 % USt\. pro Gerät/);
  await s.page.selectOption("#sf_service", "vor-ort-check");
  assert.match(await s.page.textContent("#fu-submit-note"), /1\.176,91 € inkl\. 19 % USt\.$/);
  assert.doesNotMatch(await s.page.textContent("#fu-submit-note"), /\.\.$/);
  await s.page.selectOption("#sf_service", "angebot-gegenpruefen");
  assert.match(await s.page.textContent("#fu-beauftragung-text"), /296,31 € inkl\. 19 % USt\./);
  assert.match(await s.page.textContent('#sf_service option[value="vor-ort-check"]'), /1\.176,91 € inkl\. USt\./);
  await s.page.check('input[name="sf_besteller_typ"][value="unternehmer"]');
  assert.match(await s.page.textContent("#fu-submit-note"), /249 € netto zzgl\. MwSt\./);
  assert.match(await s.page.textContent('#sf_service option[value="vor-ort-check"]'), /989 € netto/);
  assert.equal(await s.page.$eval("#sf_firma", (el) => el.required), true);
  // WEG als Verbraucher: vollstaendige Beauftragung ohne Firma
  await s.page.check('input[name="sf_besteller_typ"][value="verbraucher"]');
  await s.page.fill('input[name="sf_email"]', "weg@example.com");
  await s.page.fill("#sf_vorname", "Erika");
  await s.page.fill("#sf_nachname", "Test");
  await s.page.fill("#sf_auftraggeber", "WEG Musterstrasse 1, vertreten durch Verwaltung Test");
  await s.page.fill("#sf_rechnungsanschrift", "Musterstrasse 1, 10115 Berlin");
  await s.page.check('input[name="sf_agb"]');
  await s.page.check('input[name="widerrufsverzicht"]');
  await s.page.check("#sf_beauftragung");
  await s.page.click("#frequenzumrichter-form button[type=submit]");
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  const info = userInfoOf(s.uploads[0]);
  assert.equal(info.sf_besteller_typ, "verbraucher");
  assert.equal(info.sf_auftraggeber, "WEG Musterstrasse 1, vertreten durch Verwaltung Test");
  assert.equal(info.company, "");
  await s.context.close();
});

test("Vertiefte Angebotsprüfung: kein Anlagenstandort nötig; zurück zu kostenlos macht Name/Firma wieder optional", async () => {
  const s = await session({ consent: "decline" });
  await s.page.selectOption("#sf_service", "angebot-gegenpruefen");
  assert.equal(await s.page.isVisible("#sf_anlagenstandort"), false);
  assert.match(await s.page.textContent("#fu-beauftragung-text"), /249 € netto/);
  await s.page.click('.page-hero [data-fu-service="express-angebot"]');
  assert.equal(await s.page.inputValue("#sf_service"), "express-angebot");
  assert.equal(await s.page.$eval("#sf_firma", (el) => el.required), false);
  assert.equal(await s.page.isVisible("#fu-order-fields"), false);
  await s.context.close();
});

for (const width of [375, 1280]) {
  test(`Layout ${width} px: kein seitliches Scrollen`, async () => {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.route("**/*", (route) => (new URL(route.request().url()).host === new URL(baseUrl).host ? route.continue() : route.abort()));
    const page = await context.newPage();
    await page.goto(baseUrl + PAGE, { waitUntil: "load" });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, `seitlicher Ueberlauf ${overflow}px`);
    await context.close();
  });
}
