// Browser-Test: gemeinsame Upload-Fehlerbehandlung (assets/js/upload-form.js) auf allen
// Upload-Formularen und die Danke-Seite je Leistung. Ausfuehren: `npm run test:e2e`.
// - /api/upload wird im Browser simuliert: KEINE Anfrage an hub-backend
// - nur synthetische Testdateien; fremde Hosts werden abgebrochen
// - Screenshots fuer die Desktop-/Mobile-Vorschau: EIQ_SHOTS=<Ordner> setzen
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pngFile, pdfFile } from "./helpers/testbilder.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOTS = process.env.EIQ_SHOTS || "";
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

// dataLayer in sessionStorage spiegeln, damit Ereignisse die Weiterleitung ueberstehen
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
          if (a[2] && typeof a[2].event_callback === "function") setTimeout(a[2].event_callback, 20);
        }
      } catch {}
    }
    return origPush.apply(this, arguments);
  };
  window.dataLayer = dl;
};

const FORMS = {
  pb: {
    page: "/einzelleistungen/pruefbericht-check/", form: "#pruefbericht-form", file: "#pb-file-input",
    summary: "#pb-error", produkt: "pruefbericht-check",
    fill: async (p) => {
      await p.fill('input[name="sf_email"]', "test@example.com");
      await p.fill('input[name="sf_vorname"]', "Erika");
      if (await p.isVisible('input[name="sf_besteller_typ"][value="unternehmer"]')) await p.check('input[name="sf_besteller_typ"][value="unternehmer"]'); // Bestellblock nur bei data-pb-orders="on"
      if (await p.isVisible('input[name="sf_agb"]')) await p.check('input[name="sf_agb"]'); // Bestellblock nur bei data-pb-orders="on"
      if (await p.isVisible('input[name="widerrufsverzicht"]')) await p.check('input[name="widerrufsverzicht"]'); // Bestellblock nur bei data-pb-orders="on"
    },
  },
  ap: {
    page: "/einzelleistungen/angebotspruefung/", form: "#angebotspruefung-form", file: "#ap-file-input",
    summary: "#ap-error", produkt: "angebotspruefung",
    fill: async (p) => {
      await p.fill('input[name="sf_email"]', "test@example.com");
      await p.fill('input[name="sf_vorname"]', "Erika");
      await p.fill('input[name="sf_nachname"]', "Muster");
      if (await p.isVisible('input[name="sf_besteller_typ"][value="unternehmer"]')) await p.check('input[name="sf_besteller_typ"][value="unternehmer"]'); // Bestellblock nur bei data-pb-orders="on"
      if (await p.isVisible('input[name="sf_agb"]')) await p.check('input[name="sf_agb"]'); // Bestellblock nur bei data-pb-orders="on"
      if (await p.isVisible('input[name="widerrufsverzicht"]')) await p.check('input[name="widerrufsverzicht"]'); // Bestellblock nur bei data-pb-orders="on"
    },
  },
  fu: {
    page: "/einzelleistungen/frequenzumrichter/", form: "#frequenzumrichter-form", file: "#files",
    summary: "#fu-error", produkt: "frequenzumrichter",
    fill: async (p) => {
      await p.fill('input[name="sf_email"]', "test@example.com");
      await p.fill('input[name="sf_vorname"]', "Erika");
    },
  },
};

async function session(key, { api, viewport } = {}) {
  const cfg = FORMS[key];
  const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce", viewport: viewport || { width: 1280, height: 900 } });
  const local = new URL(baseUrl).host;
  const s = { uploads: [], keys: [], cfg };
  const queue = Array.isArray(api) ? api.slice() : null;
  await context.addInitScript(MIRROR);
  await context.addInitScript(() => {
    try { localStorage.setItem("elevoniq_consent", "all"); } catch {}
  });
  await context.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.host === local && u.pathname === "/api/upload") {
      s.uploads.push(route.request().postDataBuffer()?.toString("latin1") || "");
      s.keys.push(route.request().headers()["idempotency-key"] || "");
      if (api === "abort") return route.abort("failed");
      const r = (queue ? queue.shift() : api) || { status: 201, body: { ok: true } };
      return route.fulfill({ status: r.status, contentType: "application/json", headers: r.headers || {}, body: JSON.stringify(r.body) });
    }
    if (u.host === local || u.protocol === "data:") return route.continue();
    return route.abort();
  });
  s.context = context;
  s.page = await context.newPage();
  await s.page.goto(baseUrl + cfg.page, { waitUntil: "domcontentloaded" });
  await s.page.waitForTimeout(150);
  const accept = s.page.locator("#cookie-accept");
  if (await accept.isVisible().catch(() => false)) await accept.click();
  s.submit = () => s.page.click(`${cfg.form} button[type=submit]`);
  s.events = async () => JSON.parse((await s.page.evaluate(() => sessionStorage.getItem("__ev"))) || "[]");
  s.fieldError = () => s.page.locator(`${cfg.file.replace("#", "#")}-eiq-error`);
  return s;
}

async function shot(s, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const box = s.page.locator(s.cfg.form);
  await box.scrollIntoViewIfNeeded();
  await s.page.waitForTimeout(200);
  await box.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

for (const key of Object.keys(FORMS)) {
  const label = FORMS[key].produkt;

  test(`${label}: Formate stehen vor dem Upload sichtbar am Feld`, async () => {
    const s = await session(key);
    const fieldText = await s.page.locator(s.cfg.file).evaluate((el) => (el.closest(".ev-field-upload, .form-group") || el.parentElement).textContent);
    assert.match(fieldText, /PDF, JPG oder PNG/);
    assert.match(fieldText, /automatisch in ein PDF um/);
    await s.context.close();
  });

  test(`${label}: Word-Datei wird schon bei der Auswahl erkannt, am Feld erklärt und nicht gesendet`, async () => {
    const s = await session(key, { viewport: { width: 375, height: 812 } });
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [{ name: "Angebot.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: Buffer.from("PK\x03\x04 synthetisch", "latin1") }]);
    await s.fieldError().waitFor({ state: "visible" });
    const text = await s.fieldError().textContent();
    assert.match(text, /Word- und Excel-Dateien[\s\S]*„Angebot\.docx“[\s\S]*als PDF/);
    assert.equal(await s.page.getAttribute(s.cfg.file, "aria-invalid"), "true");
    await shot(s, `${key}-mobil-word-datei`);
    await s.submit();
    await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
    assert.equal(s.uploads.length, 0, "nichts an den Server");
    const ev = await s.events();
    assert.equal(ev.filter((e) => e.name === "form_submit_kontakt").length, 0);
    const fehler = ev.find((e) => e.name === "form_upload_fehler");
    assert.deepEqual({ produkt: fehler.params.produkt, code: fehler.params.fehler_code, phase: fehler.params.phase }, { produkt: label, code: "FILE_TYPE_OFFICE", phase: "client" });
    assert.doesNotMatch(JSON.stringify(ev), /example\.com|Erika|Angebot\.docx/);
    assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
    await s.context.close();
  });

  test(`${label}: Foto (PNG) wird als PDF gesendet, danach eine Conversion und Danke-Seite`, async () => {
    const s = await session(key);
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [pngFile("typenschild.png", 1600, 1200)]);
    await s.page.waitForTimeout(150);
    await s.submit();
    await s.page.waitForURL(new RegExp(`/danke/\\?produkt=${label}$`), { timeout: 10000 });
    assert.equal(s.uploads.length, 1);
    assert.match(s.uploads[0], /filename="typenschild\.pdf"\r\nContent-Type: application\/pdf\r\n\r\n%PDF-1\.4/);
    assert.doesNotMatch(s.uploads[0], /\x89PNG/);
    // Erzeugtes PDF haelt die Backend-Grenze ein und enthaelt keine aktiven Inhalte
    const pdfPart = s.uploads[0].split(/filename="typenschild\.pdf"\r\nContent-Type: application\/pdf\r\n\r\n/)[1].split("\r\n------")[0];
    assert.ok(pdfPart.length > 1000 && pdfPart.length <= 4000000, `PDF-Größe ${pdfPart.length}`);
    assert.doesNotMatch(pdfPart, /\/JavaScript|\/JS\b|\/OpenAction|\/Launch/);
    const ev = await s.events();
    assert.equal(ev.filter((e) => e.name === "form_submit_kontakt").length, 1);
    assert.equal(ev.filter((e) => e.name === "form_upload_fehler").length, 0);
    await s.page.waitForTimeout(100);
    assert.equal(await s.page.locator("#danke-steps").isVisible(), true);
    const cards = await s.page.locator(".danke-card-link").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    assert.ok(!cards.some((h) => h.includes(label)), "keine Empfehlung der gerade genutzten Leistung");
    await s.context.close();
  });

  test(`${label}: E-Mail-Bestätigung ausstehend → Danke-Seite fordert zur Bestätigung auf, Idempotency-Key gesendet`, async () => {
    const s = await session(key, { api: { status: 200, body: { ok: true, pendingVerification: true } } });
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [pdfFile("bericht.pdf")]);
    await s.submit();
    await s.page.waitForURL(new RegExp(`/danke/\\?produkt=${label}&bestaetigung=1$`), { timeout: 10000 });
    assert.match(s.keys[0], /^[0-9a-f-]{32,36}$/);
    await s.page.waitForTimeout(100);
    assert.equal(await s.page.textContent("#danke-title"), "Fast geschafft.");
    assert.match(await s.page.textContent("#danke-subline"), /Bitte bestätigen Sie jetzt noch Ihre E-Mail-Adresse/);
    const first = await s.page.locator("#danke-steps li").first().textContent();
    assert.match(first, /Bestätigungslink[\s\S]*Erst nach Ihrer Bestätigung/);
    assert.doesNotMatch(await s.page.textContent("#danke-steps"), /Eingangsbestätigung/);
    const ev = await s.events();
    assert.equal(ev.filter((e) => e.name === "form_submit_kontakt").length, 1);
    await s.context.close();
  });

  test(`${label}: Teilfehler → Hinweis, Wiederholung mit demselben Idempotency-Key, nach Änderung neuer Key`, async () => {
    const s = await session(key, { api: [
      { status: 502, body: { error: "Ein Teil der Dateien konnte nicht gespeichert werden.", code: "UPLOAD_PARTIAL" } },
      { status: 502, body: { error: "Ein Teil der Dateien konnte nicht gespeichert werden.", code: "UPLOAD_PARTIAL" } },
      { status: 201, body: { ok: true, pendingVerification: false } },
    ] });
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [pdfFile("bericht.pdf")]);
    await s.submit();
    await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
    assert.match(await s.page.textContent(s.cfg.summary), /Teil Ihrer Dateien[\s\S]*unverändert erneut/);
    await s.submit();
    await s.page.waitForFunction(() => true);
    await s.page.waitForTimeout(400);
    assert.equal(s.keys.length, 2);
    assert.equal(s.keys[0], s.keys[1], "Wiederholung nutzt denselben Schlüssel");
    await s.page.fill('input[name="sf_email"]', "test2@example.com");
    await s.submit();
    await s.page.waitForURL(new RegExp(`/danke/\\?produkt=${label}$`), { timeout: 10000 });
    assert.notEqual(s.keys[2], s.keys[1], "geänderte Anfrage bekommt neuen Schlüssel");
    await s.context.close();
  });

  test(`${label}: Virenfund wird verständlich erklärt, keine Conversion`, async () => {
    const s = await session(key, { api: { status: 422, body: { error: "x", code: "UPLOAD_INFECTED" } } });
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [pdfFile("bericht.pdf")]);
    await s.submit();
    await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
    assert.match(await s.page.textContent(s.cfg.summary), /Schadsoftware[\s\S]*nicht erneut/);
    const ev = await s.events();
    assert.equal(ev.filter((e) => e.name === "form_submit_kontakt").length, 0);
    await s.context.close();
  });

  test(`${label}: Backend PDF_REQUIRED wird verständlich am Feld und am Button erklärt, Eingaben bleiben`, async () => {
    const s = await session(key, { api: { status: 400, body: { error: "Bitte laden Sie Ihre Unterlagen als PDF hoch.", code: "PDF_REQUIRED" } } });
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [pdfFile("bericht.pdf")]);
    await s.submit();
    await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
    await s.fieldError().waitFor({ state: "visible" });
    assert.match(await s.fieldError().textContent(), /nur als PDF annehmen[\s\S]*Fotos \(JPG, PNG\) wandeln wir dabei automatisch/);
    assert.match(await s.page.textContent(s.cfg.summary), /nur als PDF annehmen/);
    assert.doesNotMatch(await s.page.textContent(s.cfg.summary), /Documents must be PDF|PDF_REQUIRED|undefined/);
    assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
    assert.equal(await s.page.inputValue('input[name="sf_vorname"]'), "Erika");
    assert.equal(await s.page.locator(s.cfg.file).evaluate((el) => el.files.length), 1, "Dateiauswahl bleibt");
    assert.equal(await s.page.locator(`${s.cfg.form} button[type=submit]`).isDisabled(), false);
    const ev = await s.events();
    assert.equal(ev.filter((e) => e.name === "form_submit_kontakt").length, 0, "keine Conversion bei Fehler");
    assert.equal(ev.find((e) => e.name === "form_upload_fehler").params.fehler_code, "PDF_REQUIRED");
    assert.equal(new URL(s.page.url()).pathname, s.cfg.page);
    await shot(s, `${key}-desktop-pdf-required`);
    await s.context.close();
  });

  test(`${label}: zu großes PDF wird vor dem Senden mit Größe und Ausweg gemeldet`, async () => {
    const s = await session(key);
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [pdfFile("scan.pdf", 5 * 1024 * 1024)]);
    await s.fieldError().waitFor({ state: "visible" });
    const text = await s.fieldError().textContent();
    assert.match(text, /größer als 4 MB: „scan\.pdf“ hat 5,0 MB[\s\S]*nötigen Seiten[\s\S]*documents@elevoniq\.de/);
    await s.submit();
    await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
    assert.equal(s.uploads.length, 0);
    await s.context.close();
  });

  test(`${label}: Verbindungsabbruch zeigt Ausweg, Eingaben bleiben, keine Conversion`, async () => {
    const s = await session(key, { api: "abort" });
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [pdfFile("bericht.pdf")]);
    await s.submit();
    await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
    assert.match(await s.page.textContent(s.cfg.summary), /Verbindung ist abgebrochen[\s\S]*Angaben bleiben erhalten/);
    assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
    assert.equal((await s.events()).filter((e) => e.name === "form_submit_kontakt").length, 0);
    await s.context.close();
  });
}

test("Mobil (375 px): Fehlermeldungen erzeugen kein seitliches Scrollen", async () => {
  for (const key of Object.keys(FORMS)) {
    const s = await session(key, { viewport: { width: 375, height: 812 }, api: { status: 400, body: { error: "x", code: "PDF_REQUIRED" } } });
    await s.cfg.fill(s.page);
    await s.page.setInputFiles(s.cfg.file, [pdfFile("bericht.pdf")]);
    await s.submit();
    await s.fieldError().waitFor({ state: "visible" });
    const overflow = await s.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${key}: ${overflow}px seitlicher Überlauf`);
    await shot(s, `${key}-mobil-pdf-required`);
    await s.context.close();
  }
});

test("Limit erreicht: Wartezeit aus Retry-After, Tipp für mehrere Dateien, Eingaben bleiben", async () => {
  const s = await session("pb", { api: { status: 429, headers: { "Retry-After": "1200" }, body: { error: "x", code: "RATE_LIMIT", retryAfter: 1200 } } });
  await s.cfg.fill(s.page);
  await s.page.setInputFiles(s.cfg.file, [pdfFile("bericht.pdf")]);
  await s.submit();
  await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
  const text = await s.page.textContent(s.cfg.summary);
  assert.match(text, /in etwa 20 Minuten erneut[\s\S]*bis zu 5 Dateien gleichzeitig/);
  assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
  assert.equal((await s.events()).filter((e) => e.name === "form_submit_kontakt").length, 0);
  await s.context.close();
});

test("Tageslimit: verständliche Meldung ohne Wartezeit-Rechnerei", async () => {
  const s = await session("fu", { api: { status: 429, headers: { "Retry-After": "30000" }, body: { error: "x", code: "RATE_LIMIT_DAY", retryAfter: 30000 } } });
  await s.cfg.fill(s.page);
  await s.submit();
  await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
  assert.match(await s.page.textContent(s.cfg.summary), /Für heute sind keine weiteren Uploads möglich[\s\S]*Morgen geht es wieder/);
  await s.context.close();
});

test("Limit-Speicher nicht erreichbar: klare Meldung mit E-Mail-Ausweg, Eingaben bleiben", async () => {
  const s = await session("ap", { api: { status: 503, headers: { "Retry-After": "60" }, body: { error: "x", code: "RATE_LIMIT_UNAVAILABLE", retryAfter: 60 } } });
  await s.cfg.fill(s.page);
  await s.page.setInputFiles(s.cfg.file, [pdfFile("angebot.pdf")]);
  await s.submit();
  await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
  assert.match(await s.page.textContent(s.cfg.summary), /vorübergehend nicht möglich[\s\S]*documents@elevoniq\.de/);
  assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
  assert.equal((await s.events()).filter((e) => e.name === "form_submit_kontakt").length, 0);
  await s.context.close();
});

test("Anfrage über 4.500.000 Byte inkl. Multipart-Overhead wird vor dem Senden gestoppt", async () => {
  const s = await session("fu");
  await s.cfg.fill(s.page);
  // 4 MiB Dateien (erlaubt) + 400 KB Text im Formular -> Anfrage > 4,5 MB
  await s.page.setInputFiles(s.cfg.file, [pdfFile("a.pdf", 2_097_000), pdfFile("b.pdf", 2_097_000)]);
  await s.page.evaluate(() => {
    const f = document.querySelector("#frequenzumrichter-form");
    const extra = document.createElement("input");
    extra.type = "hidden"; extra.name = "sf_notiz"; extra.value = "x".repeat(400_000);
    f.appendChild(extra);
  });
  await s.submit();
  await s.page.waitForSelector(s.cfg.summary, { state: "visible" });
  assert.match(await s.page.textContent(s.cfg.summary), /zusammen zu groß/);
  assert.equal(s.uploads.length, 0);
  await s.context.close();
});
