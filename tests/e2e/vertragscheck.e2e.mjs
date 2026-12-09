// Browser-Test fuer den kostenlosen Wartungsvertragscheck (/einzelleistungen/vertragscheck/).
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
const PAGE = "/einzelleistungen/vertragscheck/";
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
    await s.page.fill("#vc-name", "Erika Testfall");
    await s.page.fill("#vc-unternehmen", "Testverwaltung GmbH");
    await s.page.fill("#vc-email", "test@example.com");
    await s.page.fill("#vc-nachricht", "Synthetische Testanfrage");
  };
  s.events = async () => JSON.parse((await s.page.evaluate(() => sessionStorage.getItem("__ev"))) || "[]")
    .filter((e) => e.name === "form_submit_kontakt");
  return s;
}

test("Erfolg: Mehrfachupload per Auswahl und Drag-and-drop, genau ein Event ohne PII, dann /danke/", async () => {
  const s = await session();
  await s.fill();
  await s.page.setInputFiles("#vc-file-input", [pdf("vertrag.pdf"), pdf("leistungsverzeichnis.pdf")]);
  // Drag-and-drop einer dritten Datei
  await s.page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["%PDF-1.4\n%%EOF\n"], "rechnung.pdf", { type: "application/pdf" }));
    document.getElementById("vc-dropzone").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  assert.equal(await s.page.locator("#vc-file-list li").count(), 3);
  assert.match(await s.page.textContent("#vc-file-status"), /3 Dateien ausgewählt/);
  const btn = s.page.locator("#vertragscheck-form button[type=submit]");
  await btn.click();
  await btn.click({ force: true }).catch(() => {});
  await s.page.waitForURL(/\/danke\/\?produkt=vertragscheck$/, { timeout: 5000 });
  assert.equal(s.uploads.length, 1, "genau eine Uebermittlung");
  const body = s.uploads[0];
  assert.match(body, /name="queueType"\r\n\r\nother-documents/);
  assert.match(body, /name="produkt"\r\n\r\nvertragscheck/);
  assert.equal((body.match(/name="vertrag_dateien"; filename="/g) || []).length, 3);
  const ev = await s.events();
  assert.equal(ev.length, 1, JSON.stringify(ev));
  assert.deepEqual(Object.keys(ev[0].params).sort(), ["event_callback", "event_timeout", "produkt"]);
  assert.equal(ev[0].params.produkt, "vertragscheck");
  assert.doesNotMatch(JSON.stringify(ev), /Erika|example\.com|Testverwaltung|\.pdf/);
  await s.page.waitForTimeout(100);
  assert.match(await s.page.textContent("#danke-subline"), /zwei Arbeitstagen/);
  await s.context.close();
});

test("Fehler vom Server: kein Event, keine Weiterleitung, Eingaben und Dateien bleiben erhalten", async () => {
  const s = await session({ apiStatus: 502, apiBody: { error: "Die Unterlagen konnten gerade nicht übermittelt werden." } });
  await s.fill();
  await s.page.setInputFiles("#vc-file-input", [pdf("vertrag.pdf")]);
  await s.page.click("#vertragscheck-form button[type=submit]");
  await s.page.waitForSelector("#vc-error", { state: "visible" });
  assert.match(await s.page.textContent("#vc-error"), /nicht übermittelt/);
  assert.ok(await s.page.locator("#vc-error a[href='/kontakt/']").count());
  assert.equal(new URL(s.page.url()).pathname, PAGE);
  assert.equal((await s.events()).length, 0);
  assert.equal(await s.page.inputValue("#vc-name"), "Erika Testfall");
  assert.equal(await s.page.locator("#vc-file-list li").count(), 1);
  assert.equal(await s.page.locator("#vertragscheck-form button[type=submit]").isDisabled(), false);
  // Erneutes Absenden: dieselbe Anfrage-ID (Duplikatschutz serverseitig), vollstaendige Dateianzahl
  await s.page.click("#vertragscheck-form button[type=submit]");
  await s.page.waitForTimeout(400);
  assert.equal(s.uploads.length, 2);
  const id = (b) => (b.match(/name="anfrage_id"\r\n\r\n([^\r]+)/) || [])[1];
  assert.ok(id(s.uploads[0]) && id(s.uploads[0]) === id(s.uploads[1]), "gleiche Anfrage-ID bei Wiederholung");
  assert.match(s.uploads[1], /name="dateien_anzahl"\r\n\r\n1\r\n/);
  assert.equal((await s.events()).length, 0);
  await s.context.close();
});

test("Server meldet 409 (Uebertragung laeuft bereits): Hinweis, kein Event, keine Weiterleitung", async () => {
  const s = await session({ apiStatus: 409, apiBody: { error: "Ihre Unterlagen werden bereits übermittelt." } });
  await s.fill();
  await s.page.setInputFiles("#vc-file-input", [pdf("vertrag.pdf")]);
  await s.page.click("#vertragscheck-form button[type=submit]");
  await s.page.waitForSelector("#vc-error", { state: "visible" });
  assert.match(await s.page.textContent("#vc-error"), /bereits übermittelt/);
  assert.equal(new URL(s.page.url()).pathname, PAGE);
  assert.equal((await s.events()).length, 0);
  await s.context.close();
});

test("Validierung im Browser: ohne Datei, falscher Typ, zu gross, Pflichtfelder - keine Uebermittlung", async () => {
  const s = await session();
  const submit = () => s.page.click("#vertragscheck-form button[type=submit]");
  await submit();
  assert.match(await s.page.textContent("#vc-error"), /mindestens den Wartungsvertrag/);
  await s.page.setInputFiles("#vc-file-input", [{ name: "foto.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50]) }]);
  await submit();
  assert.match(await s.page.textContent("#vc-error"), /nur PDF/);
  await s.page.click("#vc-file-list button");
  await s.page.setInputFiles("#vc-file-input", [pdf("gross.pdf", 4_000_010)]);
  await submit();
  assert.match(await s.page.textContent("#vc-error"), /erlaubt sind höchstens 4 MB/);
  await s.page.click("#vc-file-list button");
  await s.page.setInputFiles("#vc-file-input", [pdf("vertrag.pdf")]);
  await submit();
  assert.match(await s.page.textContent("#vc-error"), /Pflichtfelder aus: Name, Unternehmen \/ Verwaltung, E-Mail-Adresse/);
  assert.equal(await s.page.getAttribute("#vc-name", "aria-invalid"), "true");
  assert.equal(s.uploads.length, 0);
  await s.context.close();
});

test("ohne Einwilligung: Upload und Weiterleitung, aber kein Event und keine Anfrage an Google", async () => {
  const s = await session({ consent: "decline" });
  await s.fill();
  await s.page.setInputFiles("#vc-file-input", [pdf("vertrag.pdf")]);
  await s.page.click("#vertragscheck-form button[type=submit]");
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  assert.equal((await s.events()).length, 0);
  assert.equal(s.foreign.filter((u) => /google/.test(u)).length, 0);
  await s.context.close();
});

test("mobil (375 px): kein seitliches Scrollen, Upload-Feld per Tastatur erreichbar", async () => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  await context.route("**/*", (route) => (new URL(route.request().url()).host === new URL(baseUrl).host ? route.continue() : route.abort()));
  const page = await context.newPage();
  await page.goto(baseUrl + PAGE, { waitUntil: "load" });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `seitlicher Ueberlauf ${overflow}px`);
  await page.focus("#vc-file-input");
  assert.equal(await page.evaluate(() => document.activeElement.id), "vc-file-input");
  if (process.env.SCREENSHOT_DIR) {
    await page.locator("#formular").screenshot({ path: path.join(process.env.SCREENSHOT_DIR, "vertragscheck-formular-mobil.png") });
  }
  await context.close();
});
