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

async function session({ consent = "accept", apiStatus = 201, apiBody } = {}) {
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
  assert.match(await s.page.textContent("#danke-subline"), /im ELEVATOR HUB® bereit/);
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
  await s.page.check('input[name="sf_besteller_typ"][value="unternehmer"]');
  await s.page.check('input[name="sf_agb"]');
  await s.page.check('input[name="widerrufsverzicht"]');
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
