// Browser-Test fuer das GA4-Event form_submit_kontakt des gemeinsamen Anfrageformulars
// (assets/js/contact-form.js). Ausfuehren: `npm run test:e2e`.
//
// - eigener statischer Server, System-Chrome (wie consent.e2e.mjs)
// - /api/contact wird im Browser simuliert (es wird KEINE Anfrage verschickt)
// - jede Anfrage an fremde Hosts (Google, Cloudflare) wird abgebrochen und nur gezaehlt
// - window.dataLayer wird in sessionStorage gespiegelt, damit Events die
//   Weiterleitung auf /danke/ ueberstehen
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// Alle Seiten mit dem gemeinsamen Anfrageformular – automatisch ermittelt
// (jede index.html, die assets/js/contact-form.js einbindet).
function findFormPages(dir = root, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "tests") continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) findFormPages(full, out);
    else if (e.name === "index.html" && fs.readFileSync(full, "utf8").includes("assets/js/contact-form.js")) {
      out.push("/" + path.relative(root, path.dirname(full)).split(path.sep).join("/") + "/");
    }
  }
  return out.sort();
}
const FORM_PAGES = findFormPages();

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

// dataLayer-Eintraege in sessionStorage mitschreiben (nur Events)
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

// Lokaler Stellvertreter fuer gtag.js: arbeitet window.dataLayer ab und ruft
// event_callback auf (wie das echte gtag.js nach Uebergabe des Events).
const FAKE_GTAG = `(function(){var dl=window.dataLayer=window.dataLayer||[];
function h(a){if(a&&a[0]==='event'&&a[2]&&typeof a[2].event_callback==='function'){setTimeout(a[2].event_callback,20);}}
for(var i=0;i<dl.length;i++)h(dl[i]);var p=dl.push;dl.push=function(){for(var j=0;j<arguments.length;j++)h(arguments[j]);return p.apply(this,arguments);};})();`;

async function session({ consent, apiStatus = 200, gtag = "fake" }) {
  const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
  const local = new URL(baseUrl).host;
  const s = { apiCalls: 0, foreign: [] };
  await context.addInitScript(MIRROR);
  await context.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.host === local && u.pathname === "/api/contact") {
      s.apiCalls++;
      await new Promise((r) => setTimeout(r, 150));
      return route.fulfill({
        status: apiStatus, contentType: "application/json",
        body: JSON.stringify(apiStatus === 200 ? { ok: true } : { error: "Testfehler" }),
      });
    }
    if (u.host === local || u.protocol === "data:") return route.continue();
    s.foreign.push(u.href);
    if (gtag === "fake" && u.hostname === "www.googletagmanager.com" && u.pathname === "/gtag/js") {
      return route.fulfill({ status: 200, contentType: "text/javascript", body: FAKE_GTAG });
    }
    return route.abort();
  });
  s.page = await context.newPage();
  s.context = context;
  s.open = async (p) => {
    await s.page.goto(baseUrl + p, { waitUntil: "domcontentloaded" });
    await s.page.waitForTimeout(150);
    if (consent === "accept") await s.page.click("#cookie-accept");
    if (consent === "decline") await s.page.click("#cookie-decline");
    await s.page.waitForTimeout(200);
  };
  s.fill = async () => {
    const f = s.page.locator(".js-contact-form").first();
    for (const [name, val] of [["name", "Test Person"], ["email", "test@example.com"],
      ["telefon", "+49 30 123"], ["anzahl_aufzuege", "2"], ["standort", "Teststr. 1, 10115 Berlin"],
      ["leistungsempfaenger", "Test GmbH"], ["leistungsempfaenger_anschrift", "Teststraße 5, 10115 Berlin"]]) {
      const i = f.locator(`[name="${name}"]`);
      if (await i.count()) await i.fill(val);
    }
  };
  s.events = async () => JSON.parse((await s.page.evaluate(() => sessionStorage.getItem("__ev"))) || "[]")
    .filter((e) => e.name === "form_submit_kontakt");
  return s;
}

// Seiten parallel pruefen (jede in eigenem Browser-Kontext), damit die Datei unter dem
// 30-s-Limit von test:e2e bleibt.
describe("alle Seiten mit gemeinsamem Anfrageformular", { concurrency: true }, () => {
for (const p of FORM_PAGES) {
  test(`${p}: mit Einwilligung genau ein form_submit_kontakt, ohne personenbezogene Daten, dann /danke/`, async () => {
    const s = await session({ consent: "accept" });
    await s.open(p);
    await s.fill();
    const produkt = await s.page.locator('.js-contact-form [name="produkt"]').first().inputValue();
    const btn = s.page.locator(".js-contact-submit").first();
    await btn.click();
    await btn.click({ force: true }).catch(() => {}); // Doppelklick-Versuch
    await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
    assert.match(s.page.url(), new RegExp(`/danke/\\?produkt=${produkt}$`));
    const ev = await s.events();
    assert.equal(ev.length, 1, JSON.stringify(ev));
    assert.deepEqual(Object.keys(ev[0].params).sort(), ["event_callback", "event_timeout", "produkt"]);
    assert.equal(ev[0].params.produkt, produkt);
    assert.doesNotMatch(JSON.stringify(ev), /Test Person|test@example\.com|\+49|Teststr|Test GmbH/);
    assert.equal(s.apiCalls, 1);
    await s.context.close();
  });
}
});

test("ohne Einwilligung: kein Event, keine Anfrage an Google, sofortige Weiterleitung", async () => {
  const s = await session({ consent: "decline" });
  await s.open(FORM_PAGES[0]);
  await s.fill();
  // Zeit im Browser messen: Absenden → Seitenwechsel (simulierte API: 150 ms)
  await s.page.evaluate(() => {
    document.querySelector(".js-contact-form").addEventListener("submit", () => {
      sessionStorage.setItem("__t0", String(performance.timeOrigin + performance.now()));
    }, true);
    window.addEventListener("pagehide", () => {
      sessionStorage.setItem("__t1", String(performance.timeOrigin + performance.now()));
    });
  });
  await s.page.locator(".js-contact-submit").first().click();
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  const dt = await s.page.evaluate(() => Number(sessionStorage.getItem("__t1")) - Number(sessionStorage.getItem("__t0")));
  assert.ok(dt > 0 && dt < 800, `Weiterleitung ohne Wartezeit (gemessen: ${Math.round(dt)} ms)`);
  assert.equal((await s.events()).length, 0);
  assert.equal(s.foreign.filter((u) => /google/.test(u)).length, 0);
  await s.context.close();
});

test("gtag.js blockiert (z. B. Werbeblocker): Weiterleitung spaetestens nach ca. 2 s, Event nur einmal", async () => {
  const s = await session({ consent: "accept", gtag: "blocked" });
  await s.open(FORM_PAGES[0]);
  await s.fill();
  // Im Browser messen: Absenden → Seitenwechsel (ohne Ladezeit der Danke-Seite)
  await s.page.evaluate(() => {
    document.querySelector(".js-contact-form").addEventListener("submit", () => {
      sessionStorage.setItem("__t0", String(performance.timeOrigin + performance.now()));
    }, true);
    window.addEventListener("pagehide", () => {
      sessionStorage.setItem("__t1", String(performance.timeOrigin + performance.now()));
    });
  });
  await s.page.locator(".js-contact-submit").first().click();
  await s.page.waitForURL(/\/danke\//, { timeout: 8000 });
  const dt = await s.page.evaluate(() => Number(sessionStorage.getItem("__t1")) - Number(sessionStorage.getItem("__t0")));
  assert.ok(dt >= 1900 && dt < 3000, `Weiterleitung nach ca. 2 s erwartet (gemessen: ${Math.round(dt)} ms)`);
  assert.equal((await s.events()).length, 1);
  await s.context.close();
});

test("ohne Banner-Entscheidung: kein Event", async () => {
  const s = await session({ consent: null });
  await s.open(FORM_PAGES[0]);
  await s.fill();
  await s.page.locator(".js-contact-submit").first().click();
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  assert.equal((await s.events()).length, 0);
  await s.context.close();
});

test("fehlgeschlagene Uebermittlung: kein Event, keine Weiterleitung", async () => {
  const s = await session({ consent: "accept", apiStatus: 500 });
  await s.open(FORM_PAGES[0]);
  await s.fill();
  await s.page.locator(".js-contact-submit").first().click();
  await s.page.waitForSelector(".js-contact-status:not([hidden])");
  await s.page.waitForTimeout(500);
  assert.doesNotMatch(s.page.url(), /\/danke\//);
  assert.equal((await s.events()).length, 0);
  await s.context.close();
});
