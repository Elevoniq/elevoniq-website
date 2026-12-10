// Browser-Test: Frequenzumrichter-Formular sendet alle Angaben an /api/upload.
// Hintergrund: Sobald das Formular ein eigenes "userInfo" setzt, übernimmt /api/upload
// keine weiteren Felder – Hersteller, Besteller-Typ und Einwilligungen gingen verloren.
// /api/upload wird simuliert, fremde Hosts werden blockiert.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
let server, baseUrl, browser;

before(async () => {
  server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(root)) return res.writeHead(403).end();
    try {
      if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
      res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
      res.end(fs.readFileSync(file));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = await import("playwright-core");
  const opts = { headless: true };
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH; else opts.channel = "chrome";
  browser = await chromium.launch(opts);
});
after(async () => {
  await browser?.close();
  await new Promise((r) => (server ? server.close(r) : r()));
});

test("Frequenzumrichter: userInfo enthält alle Formularangaben, bisherige Schlüssel unverändert", async () => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const local = new URL(baseUrl).host;
  let body = null;
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.host === local && u.pathname === "/api/upload") {
      body = route.request().postDataBuffer().toString("utf8");
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    }
    if (u.host === local) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto(baseUrl + "/einzelleistungen/frequenzumrichter/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(200);
  await page.evaluate(() => document.getElementById("cookie-decline")?.click());
  await page.selectOption("#sf_service", "express-angebot");
  await page.fill("#sf_vorname", "Max");
  await page.fill("#sf_nachname", "Test");
  await page.fill("#sf_firma", "Test GmbH");
  await page.fill("#sf_email", "max@example.com");
  await page.fill("#sf_typennummer", "CIMR-G7A");
  await page.fill("#sf_hersteller", "Yaskawa");
  await page.check('input[name="sf_besteller_typ"][value="unternehmer"]');
  await page.check('input[name="sf_agb"]');
  await page.check('input[name="widerrufsverzicht"]');
  await page.locator('#frequenzumrichter-form button[type="submit"]').click();
  await page.waitForURL(/\/danke\//, { timeout: 5000 });

  assert.ok(body, "keine Anfrage an /api/upload");
  const m = body.match(/name="userInfo"\r\n\r\n(\{.*?\})\r\n/s);
  assert.ok(m, "userInfo fehlt");
  const info = JSON.parse(m[1]);
  // bisherige Schlüssel (vom Hub genutzt) unverändert
  assert.equal(info.name, "Max Test");
  assert.equal(info.email, "max@example.com");
  assert.equal(info.company, "Test GmbH");
  assert.equal(info.typennummer, "CIMR-G7A");
  assert.ok(info.leistung);
  // bisher verlorene Angaben
  assert.equal(info.sf_hersteller, "Yaskawa");
  assert.equal(info.sf_besteller_typ, "unternehmer");
  assert.equal(info.sf_agb, "on");
  assert.equal(info.widerrufsverzicht, "on");
  assert.ok(!("queueType" in info));
  await context.close();
});
