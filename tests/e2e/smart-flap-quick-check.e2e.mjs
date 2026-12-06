// Browser-Test: SMART FLAP Quick Check V1 und Lead-Tracking (/laufende-betreuung/smart-flap/).
// Ausfuehren: `npm run test:e2e`. Eigener statischer Server, System-Chrome, /api/contact simuliert,
// fremde Hosts blockiert (gtag.js durch lokalen Stellvertreter ersetzt). Es wird nichts verschickt.
// Mit SCREENSHOT_DIR=/pfad werden Screenshots (mobil/desktop) abgelegt.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAGE = "/laufende-betreuung/smart-flap/";
const SHOTS = process.env.SCREENSHOT_DIR;
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2",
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
      res.writeHead(404).end();
    }
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

let server, baseUrl, prodUrl, browser;
before(async () => {
  server = await startServer();
  baseUrl = `http://127.0.0.1:${server.address().port}`;   // wie Preview: Modell aktiv
  prodUrl = `http://elevoniq.de:${server.address().port}`;  // Produktions-Hostname, lokal aufgelöst: Modell aus
  const { chromium } = await import("playwright-core");
  const opts = { headless: true, args: ['--host-resolver-rules=MAP elevoniq.de 127.0.0.1'] };
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH;
  else opts.channel = "chrome";
  browser = await chromium.launch(opts);
});
after(async () => {
  await browser?.close();
  await new Promise((r) => (server ? server.close(r) : r()));
});

// dataLayer-Events in sessionStorage spiegeln (überstehen die Weiterleitung auf /danke/)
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

async function session({ consent, apiStatus = 200, viewport = { width: 1280, height: 900 }, preview = false, blockClimate = false }) {
  const origin = preview ? baseUrl : prodUrl;
  const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce", viewport });
  const local = new URL(origin).host;
  const s = { apiCalls: 0, bodies: [], google: 0, errors: [], climate: [] };
  await context.addInitScript(MIRROR);
  await context.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.host === local && u.pathname === "/api/contact") {
      s.apiCalls++;
      s.bodies.push(route.request().postData() || "");
      return route.fulfill({ status: apiStatus, contentType: "application/json", body: JSON.stringify(apiStatus === 200 ? { ok: true } : { error: "Testfehler" }) });
    }
    if (u.host === local && /\/climate-dwd(-de)?\.js$/.test(u.pathname)) {
      s.climate.push(u.pathname);
      if (blockClimate) return route.abort();
    }
    if (u.host === local || u.protocol === "data:") return route.continue();
    if (/google/.test(u.hostname)) s.google++;
    if (u.hostname === "www.googletagmanager.com" && u.pathname === "/gtag/js") {
      return route.fulfill({ status: 200, contentType: "text/javascript", body: FAKE_GTAG });
    }
    return route.abort();
  });
  s.page = await context.newPage();
  s.page.on("pageerror", (e) => s.errors.push(e.message));
  s.open = async () => {
    await s.page.goto(origin + PAGE, { waitUntil: "domcontentloaded" });
    await s.page.waitForTimeout(150);
    if (consent === "accept") await s.page.click("#cookie-accept");
    if (consent === "decline") await s.page.click("#cookie-decline");
    await s.page.waitForTimeout(150);
  };
  s.events = async () => JSON.parse((await s.page.evaluate(() => sessionStorage.getItem("__ev"))) || "[]");
  s.close = () => context.close();
  return s;
}

async function runCheck(page, { optional = true } = {}) {
  await page.click('.cta-row a[href="#quick-check"] >> nth=0');
  await page.click(".js-sf-check-start");
  await page.click('.sf-check__option[data-value="buero"]');
  await page.fill(".sf-check__input", "8");
  await page.click(".sf-check__next");
  await page.fill(".sf-check__input", "1");
  await page.click(".sf-check__next");
  await page.fill(".sf-check__input", "80331");
  await page.click(".sf-check__next");
  await page.click('.sf-check__option[data-value="gemischt"]');
  if (optional) {
    await page.locator(".sf-check__optional .sf-check__input").nth(0).fill("60.000");
    await page.selectOption(".sf-check__optional select >> nth=0", "erdgas");
    await page.selectOption('.sf-check__optional select[name="capacity"]', "1000");
    await page.selectOption('.sf-check__optional select[name="ventilation"]', "nein");
    await page.selectOption('.sf-check__optional select[name="access"]', "beheizt");
    await page.click('.sf-check__optional button[type="submit"]');
  } else {
    await page.click("text=Ohne weitere Angaben zum Ergebnis");
  }
  await page.waitForSelector(".sf-check__step--result");
}

describe("SMART FLAP Quick Check", { concurrency: true }, () => {
  test("Produktion (elevoniq.de): keine objektbezogene Prognose, bisherige Ansicht", async () => {
    const s = await session({ consent: "decline" });
    await s.open();
    assert.equal(await s.page.evaluate(() => location.hostname), "elevoniq.de");
    await runCheck(s.page);
    assert.equal(await s.page.locator(".sf-check__tiles").count(), 0);
    assert.match(await s.page.locator(".sf-check__step--result").innerText(), /Ab welcher Ersparnis rechnet sich die Investition/);
    assert.deepEqual(s.climate, [], "keine Klimadateien in Produktion");
    await s.close();
  });

  test("Preview: Energiemodell V2 mit Immobilie, Spanne, Euro, Amortisation, Investition, CTA; Details eingeklappt", async () => {
    const s = await session({ consent: "accept", preview: true });
    await s.open();
    assert.deepEqual(s.climate, [], "regionale Klimadaten nicht beim Seitenaufruf");
    await runCheck(s.page); // Büro, 8 Geschosse, 1 Aufzug, 80331, gemischt, Erdgas, 1.000 kg, keine Klappe, beheizte Lobby
    assert.deepEqual(s.climate, ["/assets/js/smart-flap/climate-dwd-de.js"], "einmal nachgeladen");
    const res = s.page.locator(".sf-check__step--result");
    const t = await res.innerText();
    assert.match(t, /Das rechnerische Einsparpotenzial Ihrer Immobilie/);
    assert.match(t, /Ihre Immobilie[\s\S]*Büro[\s\S]*Haltestellen\s+8 \(aus Geschossen abgeleitet\)[\s\S]*1\.000 kg/i);
    assert.match(t, /Klimadaten\s+München-Stadt \(DWD 03379\), Mittel 2015–2025/i);
    assert.match(t, /Zugänge zu den Aufzügen\s+Beheizte Flure und Lobby/i);
    assert.match(t, /modellbasierte Orientierung aus unterschiedlichen Modellannahmen, kein statistisches Konfidenzintervall/);
    assert.doesNotMatch(t.split("Berechnungsgrundlagen und Details")[0], /Durchflussbeiwert/);
    const tiles = await s.page.locator(".sf-check__tile").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), text: e.innerText }; }));
    assert.equal(tiles.length, 4);
    assert.ok(tiles.every((x) => x.w === tiles[0].w && x.h === tiles[0].h), "Kacheln gleich groß");
    assert.match(tiles[0].text, /ENERGIEEINSPARPOTENZIAL[\s\S]*\d[\d.]* kWh – \d[\d.]* kWh/i);
    assert.match(tiles[1].text, /\d[\d.]* € – \d[\d.]* €/);
    assert.match(tiles[2].text, /ab 6\.490 €/);
    assert.match(tiles[3].text, /ca\. \d+,\d – \d+,\d Jahre/);
    assert.ok(await s.page.locator(".sf-check__cta").isVisible());
    // Details eingeklappt, enthalten Modellparameter und die bisherigen Tabellen
    const det = s.page.locator(".sf-check__assumptions");
    assert.equal(await det.getAttribute("open"), null);
    assert.doesNotMatch(t, /Ab welcher Ersparnis rechnet sich die Investition/);
    await det.locator("summary").click();
    const dt = await det.innerText();
    assert.match(dt, /Gebäudebezogene Modellrechnung/);
    assert.match(dt, /A2 = 0,106 m²[\s\S]*A1 = 0,232 m²[\s\S]*H = 28,0 m/);
    assert.match(dt, /Konservativ 0,61, Mittel 0,80, ifeu-Referenz 1,00/);
    assert.match(dt, /ifeu-Referenz \(Cd 1,00, 18 °C\)/);
    assert.match(dt, /Station 3,8 km entfernt/);
    assert.match(dt, /Kundenspanne \(modellbasierte Orientierung, kein Konfidenzintervall\): untere Grenze Cd 0,61/);
    assert.match(dt, /Lufthansa Technik Hamburg 2011/);
    assert.match(dt, /Ab welcher Ersparnis rechnet sich die Investition/);
    // Energiepreis ändern aktualisiert die Kacheln
    const before = tiles[1].text;
    await s.page.fill(".sf-check__input--price", "0,30");
    await s.page.locator(".sf-check__input--price").press("Tab");
    await s.page.waitForTimeout(150);
    assert.notEqual(await s.page.locator(".sf-check__tile").nth(1).innerText(), before);
    // Übergabe mit Modellergebnis
    await s.page.click(".sf-check__cta");
    await s.page.waitForTimeout(400);
    assert.match(await s.page.inputValue('[name="quick_check"]'), /\[C\] MODELLERGEBNIS/);
    // Tracking unverändert: je ein Ereignis
    const ev = await s.events();
    assert.equal(ev.filter((e) => e.name === "smart_flap_check_complete").length, 1);
    assert.deepEqual(s.errors, []);
    if (SHOTS) await res.screenshot({ path: path.join(SHOTS, "smart-flap-v2-ergebnis.png") });
    await s.close();
  });

  test("Preview: regionale Klimadaten nicht ladbar → gekennzeichneter EU-Ersatz, Check funktioniert", async () => {
    const s = await session({ consent: "decline", preview: true, blockClimate: true });
    await s.open();
    await runCheck(s.page, { optional: false });
    const t = await s.page.locator(".sf-check__step--result").innerText();
    assert.match(t, /Europäische Referenz \(keine regionalen Daten\)/);
    assert.match(t, /da die regionalen Klimadaten nicht geladen werden konnten/);
    assert.match(t, /Mit einer Angabe zur Lage der Aufzugszugänge wird die Spanne enger/);
    assert.equal(await s.page.locator(".sf-check__tile").count(), 4);
    assert.deepEqual(s.errors, []);
    await s.close();
  });

  test("Preview: mehrere Aufzüge – Ergebnis pro repräsentativem Aufzug, Hochrechnung nur bei Baugleichheit, Hinweis und CTA", async () => {
    // ohne Angabe zur Baugleichheit: nur pro Aufzug
    const s = await session({ consent: "decline", preview: true });
    await s.open();
    await s.page.click('.cta-row a[href="#quick-check"] >> nth=0');
    await s.page.click(".js-sf-check-start");
    await s.page.click('.sf-check__option[data-value="wohnen"]');
    await s.page.fill(".sf-check__input", "6"); await s.page.click(".sf-check__next");
    await s.page.fill(".sf-check__input", "3"); await s.page.click(".sf-check__next");
    await s.page.fill(".sf-check__input", "12685"); await s.page.click(".sf-check__next");
    await s.page.click('.sf-check__option[data-value="vermietung"]');
    assert.equal(await s.page.locator('.sf-check__optional select[name="identical"]').count(), 1, "Baugleichheitsfrage bei mehreren Aufzügen");
    await s.page.click("text=Ohne weitere Angaben zum Ergebnis");
    await s.page.waitForSelector(".sf-check__step--result");
    const tiles = await s.page.locator(".sf-check__tile").allInnerTexts();
    assert.match(await s.page.locator(".sf-dash__basis").innerText(), /pro Aufzug – für einen repräsentativen Ihrer 3 Aufzüge/i);
    assert.match(tiles[0], /Gebäudetypisch: ca\. \d[\d.]* kWh[\s\S]*Endenergie pro Jahr und Aufzug/);
    assert.match(tiles[1], /pro Jahr und Aufzug/);
    assert.match(tiles[2], /ab 6\.490 €[\s\S]*netto pro Aufzug/);
    assert.doesNotMatch(tiles.join(" "), /19\.470|alle 3 Anlagen/);
    assert.match(tiles[3], /pro Aufzug, inkl\. 399 € Betreuung/);
    assert.equal(await s.page.locator(".sf-dash__projection").count(), 0);
    const titles = await s.page.locator(".sf-dash__card-title").allInnerTexts();
    assert.deepEqual(titles.slice(0, 3), ["Energieeinsparpotenzial pro Aufzug", "Jährliche Wirtschaftlichkeit pro Aufzug", "Amortisation pro Aufzug"]);
    assert.equal(await s.page.locator(".sf-dash__multi").innerText(), "Ihre weiteren Aufzüge können zusätzliches Einsparpotenzial bieten. Gemeinsam ermitteln wir die Wirtschaftlichkeit für die gesamte Immobilie.");
    assert.equal(await s.page.locator(".sf-dash__cta").innerText(), "Jetzt Gesamtpotenzial kostenlos besprechen");
    assert.equal(await s.page.locator(".sf-check__cta").innerText(), "Jetzt Gesamtpotenzial kostenlos besprechen");
    const t = await s.page.locator(".sf-check__step--result").innerText();
    assert.match(t, /Ohne Angabe zur Baugleichheit zeigen wir nur das Ergebnis pro Aufzug/);
    assert.deepEqual(s.errors, []);
    await s.close();
  });

  test("Preview: baugleiche Aufzüge – gekennzeichnete energetische Hochrechnung ohne Gesamtinvestition, Haltestellen korrigierbar", async () => {
    const s = await session({ consent: "decline", preview: true });
    await s.open();
    await s.page.click('.cta-row a[href="#quick-check"] >> nth=0');
    await s.page.click(".js-sf-check-start");
    await s.page.click('.sf-check__option[data-value="wohnen"]');
    await s.page.fill(".sf-check__input", "6"); await s.page.click(".sf-check__next");
    await s.page.fill(".sf-check__input", "3"); await s.page.click(".sf-check__next");
    await s.page.fill(".sf-check__input", "12685"); await s.page.click(".sf-check__next");
    await s.page.click('.sf-check__option[data-value="vermietung"]');
    await s.page.selectOption('.sf-check__optional select[name="identical"]', "ja");
    await s.page.getByLabel("Haltestellen des Aufzugs", { exact: true }).fill("7");
    await s.page.click('.sf-check__optional button[type="submit"]');
    await s.page.waitForSelector(".sf-dash__projection");
    const pj = await s.page.locator(".sf-dash__projection").innerText();
    assert.match(pj, /Hochrechnung gesamte Immobilie · 3 Aufzüge/i);
    assert.match(pj, /Endenergie pro Jahr[\s\S]*kWh – [\d.]+ kWh[\s\S]*Heizkosten pro Jahr[\s\S]*€ – [\d.]+ €/);
    assert.match(pj, /getrennten Schächten\. Keine Gesamtinvestition und keine Gesamtamortisation\./);
    assert.match(await s.page.locator(".sf-dash__summary").innerText(), /Haltestellen\s+7 \(Ihre Angabe\)[\s\S]*Aufzüge baugleich\s+Ja, weitgehend identisch/i);
    await s.page.click(".sf-dash__cta");
    const qc = await s.page.inputValue('[name="quick_check"]');
    assert.match(qc, /Aufzüge: 3/);
    assert.match(qc, /Haltestellen \(repräsentativer Aufzug\): 7 \(Kundenangabe\)/);
    assert.match(qc, /Energetische Hochrechnung gesamte Immobilie/);
    assert.deepEqual(s.errors, []);
    if (SHOTS) await s.page.locator(".sf-check__step--result").screenshot({ path: path.join(SHOTS, "smart-flap-mehrere-aufzuege.png") });
    await s.close();
  });

  for (const width of [1000, 1280]) {
    test(`Hero bei ${width} px: kein horizontaler Überstand`, async () => {
      const s = await session({ consent: "decline", viewport: { width, height: 900 } });
      await s.open();
      const w = await s.page.evaluate(() => document.documentElement.scrollWidth);
      assert.equal(w, width);
      await s.close();
    });
  }

  async function dashCheck(s, { type = "wohnen", floors = "6", el = "1", plz = "12685", carrier, price, ventilation } = {}) {
    await s.page.click('.cta-row a[href="#quick-check"] >> nth=0');
    await s.page.click(".js-sf-check-start");
    await s.page.click(`.sf-check__option[data-value="${type}"]`);
    await s.page.fill(".sf-check__input", floors); await s.page.click(".sf-check__next");
    await s.page.fill(".sf-check__input", el); await s.page.click(".sf-check__next");
    await s.page.fill(".sf-check__input", plz); await s.page.click(".sf-check__next");
    await s.page.click('.sf-check__option[data-value="vermietung"]');
    if (carrier || price || ventilation) {
      if (carrier) await s.page.selectOption('.sf-check__optional select[name="carrier"]', carrier);
      if (ventilation) await s.page.selectOption('.sf-check__optional select[name="ventilation"]', ventilation);
      if (price) await s.page.getByLabel("Energiepreis (€/kWh)", { exact: true }).fill(price);
      await s.page.click('.sf-check__optional button[type="submit"]');
    } else await s.page.click("text=Ohne weitere Angaben zum Ergebnis");
    await s.page.waitForSelector(".sf-check__step--result");
  }

  test("Dashboard: Kennzahlen, CTA nach den Kennzahlen, Diagramme reagieren auf Szenario, Zeitraum und Energiepreis", async () => {
    const s = await session({ consent: "decline", preview: true });
    await s.open();
    await dashCheck(s, { carrier: "erdgas" });
    const order = await s.page.locator(".sf-check__tile-label").allInnerTexts();
    assert.deepEqual(order.map((x) => x.toLowerCase()), ["energieeinsparpotenzial", "heizkostenersparnis", "investitionsannahme", "orientierende amortisation"]);
    assert.equal(await s.page.locator(".sf-dash__cta").innerText(), "Jetzt kostenlos Potenzial besprechen");
    assert.equal(await s.page.locator(".sf-check__cta").innerText(), "Jetzt kostenlos Potenzial besprechen", "CTA am Ende bleibt");
    const titles = await s.page.locator(".sf-dash__card-title").allInnerTexts();
    assert.deepEqual(titles, ["Energieeinsparpotenzial", "Jährliche Wirtschaftlichkeit", "Amortisation", "CO₂-Einsparpotenzial", "Zusätzliche Vorteile"]);
    // Bandbreite mit gebäudetypischem Punkt, keine statistische Aussage
    const range = await s.page.locator(".sf-range").innerText();
    assert.match(range, /gebäudetypisch [\d.]+ kWh[\s\S]*Unteres Szenario[\s\S]*Oberes Szenario[\s\S]*Keine statistische Wahrscheinlichkeit/);
    // Szenario-Umschaltung
    const econ = () => s.page.locator(".sf-econ__row").allInnerTexts();
    const typ = await econ();
    await s.page.click('.sf-dash__seg-btn:has-text("Oben")');
    const high = await econ();
    assert.notDeepEqual(high, typ);
    assert.match(high[1], /−399 €/); assert.match(high[2], /Nettoeinsparung[\s\S]*\+[\d.]+ €/);
    // Zeitraum-Umschaltung: SVG mit Titel, Nulllinie, Amortisationspunkten
    await s.page.click('.sf-dash__seg-btn[aria-label="20 Jahre"]');
    assert.match(await s.page.locator(".sf-chart__svg title").textContent(), /über 20 Jahre/);
    assert.match(await s.page.locator(".sf-pay__summary").innerText(), /Nach 20 Jahren/);
    assert.ok(await s.page.locator(".sf-chart__svg circle[fill='#fff']").count() >= 1, "Amortisationspunkt markiert");
    assert.match(await s.page.locator(".sf-chart__svg desc").textContent(), /Anfangsinvestition 6\.490 € im Jahr 0/);
    // CO₂ numerisch nur mit nachvollziehbarem Faktor
    assert.match(await s.page.locator(".sf-dash__pair").innerText(), /\d+,\d t – \d+,\d t[\s\S]*Erdgas, Emissionsfaktor 240 g CO₂\/kWh Endenergie \(GEG, Anlage 9/);
    // Vorteile ohne Beträge
    const ben = await s.page.locator(".sf-dash-benefits").innerText();
    assert.match(ben, /Bedarfsorientierte Instandhaltung[\s\S]*Digitale Anlagenüberwachung[\s\S]*Immobilienwirtschaftlicher Nutzen[\s\S]*ESG-Potenzial/);
    assert.doesNotMatch(ben, /€|kWh|%/);
    // Energiepreis ändern → Diagramme aktualisieren
    const svgBefore = await s.page.locator(".sf-chart__svg desc").textContent();
    await s.page.click(".sf-check__assumptions summary");
    await s.page.fill(".sf-check__input--price", "0,30");
    await s.page.locator(".sf-check__input--price").press("Tab");
    await s.page.waitForFunction((b) => document.querySelector(".sf-chart__svg desc").textContent !== b, svgBefore);
    assert.match(await s.page.locator(".sf-dash__caption >> nth=1").innerText(), /0,30 €\/kWh/);
    assert.match(await s.page.locator(".sf-pay__summary").innerText(), /Nach 20 Jahren/, "Zeitraum bleibt erhalten");
    // Tabellen und Parameter nur in den Details
    assert.equal(await s.page.locator(".sf-dash table").count(), 0);
    assert.ok(await s.page.locator(".sf-check__assumptions table").count() >= 1);
    // CTA nach den Kennzahlen übergibt alle Ergebnisse
    await s.page.click(".sf-dash__cta");
    const msg = await s.page.inputValue('[name="quick_check"]');
    assert.match(msg, /\[C\] MODELLERGEBNIS[\s\S]*Nettoeinsparung nach Betreuung je Aufzug[\s\S]*CO₂-Einsparpotenzial: [\d,]+ – [\d,]+ t\/Jahr \(Erdgas, 240 g\/kWh/);
    assert.deepEqual(s.errors, []);
    if (SHOTS) await s.page.locator(".sf-dash").screenshot({ path: path.join(SHOTS, "smart-flap-dashboard.png") });
    await s.close();
  });

  test("Dashboard: unwirtschaftlicher Fall auf 360 px – Fehlbetrag, kein Amortisationspunkt", async () => {
    const s = await session({ consent: "decline", preview: true, viewport: { width: 360, height: 800 } });
    await s.open();
    await dashCheck(s, { floors: "2", price: "0,06" });
    const pay = await s.page.locator(".sf-pay__summary").innerText();
    assert.match(pay, /Fehlbetrag [\d.]+ € bis [\d.]+ €/);
    assert.match(pay, /keine Amortisation/);
    assert.equal(await s.page.locator(".sf-chart__svg circle[fill='#fff']").count(), 0, "kein Amortisationspunkt");
    assert.match(await s.page.locator(".sf-check__tile >> nth=3").innerText(), /nicht wirtschaftlich|mehr als/);
    assert.doesNotMatch(await s.page.locator(".sf-check__tile >> nth=3").innerText(), /−\s?\d|-\d/);
    assert.match((await s.page.locator(".sf-econ__row").allInnerTexts())[2], /Verbleibender Fehlbetrag[\s\S]*−[\d.]+ €/);
    assert.equal(await s.page.evaluate(() => document.documentElement.scrollWidth), 360);
    await s.close();
  });

  test("Dashboard: Fernwärme ohne Emissionsfaktor – keine Kostendiagramme, keine CO₂-Zahl", async () => {
    const s = await session({ consent: "decline", preview: true });
    await s.open();
    await dashCheck(s, { carrier: "fernwaerme" });
    assert.equal(await s.page.locator(".sf-chart__svg").count(), 0);
    const fw = await s.page.locator(".sf-dash").innerText();
    assert.match(fw, /Bei Fernwärme hängt der Emissionsfaktor vom Netz ab/);
    assert.doesNotMatch(fw, /\d+,\d t – /);
    await s.close();
  });

  test("Dashboard: vorhandene Klappe – kein Dashboard", async () => {
    const s = await session({ consent: "decline", preview: true });
    await s.open();
    await dashCheck(s, { ventilation: "ja" });
    assert.equal(await s.page.locator(".sf-dash").count(), 0, "keine erneute vollständige Einsparung bei vorhandener Klappe");
    await s.close();
  });

  test("Schnellstart unter dem Hero: Auswahl übernommen, weiter mit Frage 2, einmal scrollen, Herkunft bis zum Lead", async () => {
    const s = await session({ consent: "accept" });
    await s.open();
    const p = s.page;
    const y0 = await p.evaluate(() => scrollY);
    await p.click('.js-sf-entry[data-value="hotel"]');
    // warten, bis die (ggf. weiche) Scrollbewegung zum Rechner abgeschlossen ist
    let y1 = -1;
    for (let i = 0; i < 40; i++) {
      await p.waitForTimeout(100);
      const y = await p.evaluate(() => scrollY);
      if (y === y1) break;
      y1 = y;
    }
    assert.ok(y1 > y0 + 500, "einmal zum Rechner gescrollt");
    assert.match(await p.locator(".sf-check__progress-text").innerText(), /Frage 2 von 5/);
    assert.ok(await p.locator(".sf-check__card").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; }), "Rechner sichtbar");
    // danach kein Springen zwischen den Fragen
    for (const v of ["6", "1", "10115"]) {
      await p.fill(".sf-check__input", v);
      await p.keyboard.press("Enter");
      await p.waitForTimeout(250);
      assert.equal(await p.evaluate(() => scrollY), y1, "Scrollposition bleibt");
    }
    await p.locator('.sf-check__option[data-value="vermietung"]').evaluate((b) => b.click());
    await p.waitForTimeout(250);
    assert.equal(await p.evaluate(() => scrollY), y1);
    // Zurück bis Frage 2 möglich, Gebäudetyp bleibt (keine doppelte Eingabe)
    await p.evaluate(() => document.querySelector(".sf-check__skip").click()); // ohne weitere Angaben
    await p.waitForSelector(".sf-check__step--result");
    await p.click(".sf-check__cta");
    await p.waitForTimeout(500);
    assert.match(await p.inputValue('[name="quick_check"]'), /Gebäudetyp: Hotel[\s\S]*/);
    assert.match(await p.inputValue('[name="quick_check"]'), /Einstieg: Schnellstart unter dem Hero/);
    // erneuter Klick im Hero-Einstieg erzeugt keinen zweiten Start
    await p.fill('.js-contact-form [name="name"]', "Test Person");
    await p.fill('.js-contact-form [name="email"]', "test@example.com");
    await p.click(".js-contact-submit");
    await p.waitForURL(/\/danke\//, { timeout: 5000 });
    const ev = await s.events();
    const by = (n) => ev.filter((e) => e.name === n);
    assert.equal(by("smart_flap_check_start").length, 1);
    assert.deepEqual(by("smart_flap_check_start")[0].params, { entry_point: "hero" });
    assert.equal(by("smart_flap_check_complete").length, 1);
    assert.equal(by("smart_flap_check_complete")[0].params.entry_point, "hero");
    assert.equal(by("smart_flap_check_complete")[0].params.gebaeudetyp, "hotel");
    assert.equal(by("smart_flap_result_cta_click").length, 1);
    assert.equal(by("smart_flap_lead_submit").length, 1);
    assert.deepEqual(by("smart_flap_lead_submit")[0].params, { quelle: "quick_check", entry_point: "hero" });
    assert.equal(by("form_submit_kontakt").length, 1);
    await s.close();
  });

  test("Schnellstart mehrfach geklickt: ein Start-Ereignis, Rechner bleibt eine Instanz", async () => {
    const s = await session({ consent: "accept" });
    await s.open();
    await s.page.click('.js-sf-entry[data-value="wohnen"]');
    await s.page.waitForTimeout(300);
    await s.page.evaluate(() => document.querySelector('.js-sf-entry[data-value="buero"]').click());
    await s.page.click(".sf-check__back");
    assert.equal(await s.page.locator('.sf-check__option.is-selected').getAttribute("data-value"), "buero");
    assert.equal(await s.page.locator(".js-sf-check-panel").count(), 1);
    assert.equal((await s.events()).filter((e) => e.name === "smart_flap_check_start").length, 1);
    await s.close();
  });

  test("Mobil: Schnellstart mit drei Optionen je Zeile", async () => {
    const s = await session({ consent: "decline", viewport: { width: 390, height: 780 } });
    await s.open();
    const tops = await s.page.locator(".js-sf-entry").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    assert.equal(new Set(tops).size, 2, "zwei Zeilen");
    assert.equal(tops.filter((t) => t === tops[0]).length, 3);
    const h = await s.page.locator(".sf-entry").evaluate((e) => e.getBoundingClientRect().height);
    assert.ok(h < 250, `Höhe ${h}px`);
    if (SHOTS) await s.page.screenshot({ path: path.join(SHOTS, "smart-flap-mobil-schnellstart.png") });
    await s.close();
  });

  test("Desktop: Illustration nebeneinander, oberhalb des Rechners", async () => {
    const s = await session({ consent: "decline" });
    await s.open();
    const boxes = await s.page.locator(".sf-illu__panel").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, left: r.left }; }));
    assert.equal(boxes.length, 2);
    assert.ok(Math.abs(boxes[0].top - boxes[1].top) < 2 && boxes[1].left > boxes[0].left, "nebeneinander");
    const figTop = await s.page.locator(".sf-illu").evaluate((e) => e.getBoundingClientRect().top + scrollY);
    const cardTop = await s.page.locator(".sf-check__card").evaluate((e) => e.getBoundingClientRect().top + scrollY);
    assert.ok(figTop < cardTop);
    await s.close();
  });

  test("mit Einwilligung: Events in Reihenfolge, ohne PLZ/PII, Lead erst nach Server-Erfolg, genau einmal", async () => {
    const s = await session({ consent: "accept" });
    await s.open();
    await runCheck(s.page);
    const resultText = await s.page.locator(".sf-check__step--result").innerText();
    assert.match(resultText, /Rechenbeispiel – keine Prognose/);
    assert.match(resultText, /Ab welcher Ersparnis rechnet sich die Investition/);
    assert.match(resultText, /3 Jahren · Zielszenario/);
    assert.match(resultText, /wirtschaftliches Zielszenario, keine Garantie/);
    assert.match(resultText, /25\.000 kWh/);
    assert.match(resultText, /Anteil Ihrer Energiekosten/);
    assert.match(resultText, /vorläufige Rechenannahmen/i);
    assert.match(resultText, /CO₂ pro Jahr/);
    assert.doesNotMatch(resultText, /garantiert|NaN|undefined/);

    await s.page.click(".sf-check__cta");
    await s.page.waitForTimeout(500);
    const qc = await s.page.inputValue('[name="quick_check"]');
    assert.match(qc, /Gebäudetyp: Büro/);
    assert.match(qc, /PLZ: 80331/);
    assert.match(qc, /\[A\] KUNDENANGABEN[\s\S]*Tragfähigkeit: 1\.000 kg[\s\S]*\[B\] MODELLANNAHMEN[\s\S]*Freier Mindestöffnungsquerschnitt je Schacht: 0,106 m²/);
    assert.equal(await s.page.inputValue('[name="anzahl_aufzuege"]'), "1");
    assert.equal(await s.page.inputValue('[name="standort"]'), "80331");
    assert.ok(await s.page.locator("#sf-check-uebernahme").isVisible());

    // vor dem Absenden: kein Lead-Event
    assert.ok(!(await s.events()).some((e) => e.name === "smart_flap_lead_submit"));

    await s.page.fill('.js-contact-form [name="name"]', "Test Person");
    await s.page.fill('.js-contact-form [name="email"]', "test@example.com");
    await s.page.fill('.js-contact-form [name="unternehmen"]', "Muster GmbH");
    const btn = s.page.locator(".js-contact-submit");
    await btn.click();
    await btn.click({ force: true }).catch(() => {});
    await s.page.waitForURL(/\/danke\/\?produkt=smart-flap$/, { timeout: 5000 });
    assert.equal(s.apiCalls, 1);
    assert.match(s.bodies[0], /name="quick_check"[\s\S]*PLZ: 80331/);
    assert.match(s.bodies[0], /name="quick_check"[\s\S]*Vorläufige Rechenannahmen/);
    assert.match(s.bodies[0], /name="unternehmen"\r?\n\r?\nMuster GmbH/);

    const ev = await s.events();
    const names = ev.map((e) => e.name);
    assert.deepEqual(names.filter((n) => n.startsWith("smart_flap_")),
      ["smart_flap_check_start", "smart_flap_check_complete", "smart_flap_result_cta_click", "smart_flap_lead_submit"]);
    assert.equal(names.filter((n) => n === "form_submit_kontakt").length, 1);
    assert.equal(ev.find((e) => e.name === "smart_flap_lead_submit").params.quelle, "quick_check");
    assert.deepEqual(ev.find((e) => e.name === "smart_flap_check_complete").params, { gebaeudetyp: "buero", nutzung: "gemischt", aufzuege: "1", entry_point: "calculator" });
    assert.deepEqual(ev.find((e) => e.name === "smart_flap_check_start").params, { entry_point: "calculator" });
    assert.equal(ev.find((e) => e.name === "smart_flap_lead_submit").params.entry_point, "calculator");
    assert.doesNotMatch(JSON.stringify(ev), /80331|Test Person|test@example\.com|60\.000|60000|Muster GmbH/);
    assert.deepEqual(s.errors, []);
    await s.close();
  });

  test("ohne Einwilligung: Check funktioniert, keine Events, keine Anfrage an Google", async () => {
    const s = await session({ consent: "decline" });
    await s.open();
    await runCheck(s.page, { optional: false });
    await s.page.click(".sf-check__cta");
    assert.deepEqual(await s.events(), []);
    assert.equal(s.google, 0);
    await s.close();
  });

  test("fehlgeschlagene Übermittlung: kein Lead-Event, keine Weiterleitung", async () => {
    const s = await session({ consent: "accept", apiStatus: 500 });
    await s.open();
    await s.page.fill('.js-contact-form [name="name"]', "Test Person");
    await s.page.fill('.js-contact-form [name="email"]', "test@example.com");
    await s.page.click(".js-contact-submit");
    await s.page.waitForTimeout(600);
    assert.match(s.page.url(), /smart-flap\/$/);
    const ev = await s.events();
    assert.ok(!ev.some((e) => e.name === "smart_flap_lead_submit" || e.name === "form_submit_kontakt"));
    await s.close();
  });

  test("Direktanfrage ohne Quick Check: nur Name und E-Mail nötig, Lead mit quelle=formular", async () => {
    const s = await session({ consent: "accept" });
    await s.open();
    await s.page.fill('.js-contact-form [name="name"]', "Test Person");
    await s.page.fill('.js-contact-form [name="email"]', "test@example.com");
    await s.page.click(".js-contact-submit");
    await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
    const lead = (await s.events()).filter((e) => e.name === "smart_flap_lead_submit");
    assert.equal(lead.length, 1);
    assert.equal(lead[0].params.quelle, "formular");
    await s.close();
  });

  test("Tastatur, Überspringen, Fehlermeldung, Zurück mit erhaltenen Angaben", async () => {
    const s = await session({ consent: "decline" });
    await s.open();
    const p = s.page;
    await p.focus(".js-sf-check-start");
    await p.keyboard.press("Enter");
    // Fokus liegt auf der Frage; per Tab zur ersten Option und Enter
    await p.keyboard.press("Tab");
    await p.keyboard.press("Enter");
    assert.match(await p.locator(".sf-check__progress-text").innerText(), /Frage 2 von 5/);
    assert.equal(await p.evaluate(() => document.activeElement.className), "sf-check__input");
    // Geschosse überspringen
    await p.click("text=Weiß ich nicht, überspringen");
    // Aufzüge: ungültig → Meldung, Fokus bleibt
    await p.fill(".sf-check__input", "0");
    await p.keyboard.press("Enter");
    const err = p.locator(".sf-check__error");
    assert.ok(await err.isVisible());
    assert.match(await err.innerText(), /zwischen 1 und 200/);
    await p.fill(".sf-check__input", "3");
    await p.keyboard.press("Enter");
    // Zurück: Wert 3 bleibt erhalten
    await p.click(".sf-check__back");
    assert.equal(await p.inputValue(".sf-check__input"), "3");
    await p.keyboard.press("Enter");
    await p.click("text=Überspringen");
    await p.click('.sf-check__option[data-value="eigen"]');
    await p.click("text=Ohne weitere Angaben zum Ergebnis");
    const t = await p.locator(".sf-check__step--result").innerText();
    assert.match(t, /Werte je Anlage/);
    assert.match(t, /nicht pauschal/);
    // Neustart
    await p.click("text=Check neu starten");
    assert.match(await p.locator(".sf-check__progress-text").innerText(), /Frage 1 von 5/);
    await s.close();
  });

  test("Mobil (360 px): kein horizontales Scrollen, Energiepreis änderbar", async () => {
    const s = await session({ consent: "decline", viewport: { width: 360, height: 780 } });
    await s.open();
    // Illustration: untereinander, ohne Überlauf
    const panels = await s.page.locator(".sf-illu__panel").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    assert.equal(panels.length, 2);
    assert.ok(panels[1] > panels[0] + 200, "Panels untereinander");
    if (SHOTS) await s.page.locator(".sf-illu").screenshot({ path: path.join(SHOTS, "smart-flap-mobil-illustration.png") });
    if (SHOTS) await s.page.screenshot({ path: path.join(SHOTS, "smart-flap-mobil-hero.png") });
    await runCheck(s.page);
    const overflow = await s.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `horizontaler Überlauf ${overflow}px`);
    const before = await s.page.locator(".sf-check__calc").innerText();
    await s.page.click(".sf-check__assumptions summary");
    await s.page.fill(".sf-check__input--price", "0,30");
    await s.page.locator(".sf-check__input--price").press("Tab");
    await s.page.waitForTimeout(100);
    const after = await s.page.locator(".sf-check__calc").innerText();
    assert.notEqual(before, after);
    assert.match(await s.page.locator(".sf-check__assumptions").innerText(), /0,30 €\/kWh \(Ihre Angabe\)/);
    // CTA ist ohne Aufklappen sichtbar erreichbar
    assert.ok(await s.page.locator(".sf-check__cta").isVisible());
    if (SHOTS) await s.page.locator(".sf-check__card").screenshot({ path: path.join(SHOTS, "smart-flap-mobil-ergebnis.png") });
    await s.close();
  });
});
