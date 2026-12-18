// Browser-Test: Pflichtfeld-Pruefung im gemeinsamen Anfrageformular (assets/js/contact-form.js).
// Ausfuehren: `npm run test:e2e`. /api/contact wird simuliert, fremde Hosts werden blockiert.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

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

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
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

describe("Pflichtfelder auf allen Seiten mit gemeinsamem Anfrageformular", { concurrency: true }, () => {
  for (const p of FORM_PAGES) {
    test(`${p}: leeres Formular wird nicht gesendet, Felder markiert, nach Ausfuellen gesendet`, async () => {
      const context = await browser.newContext({ reducedMotion: "reduce" });
      let apiCalls = 0;
      const local = new URL(baseUrl).host;
      await context.route("**/*", (route) => {
        const u = new URL(route.request().url());
        if (u.host === local && u.pathname === "/api/contact") {
          apiCalls++;
          return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
        }
        if (u.host === local) return route.continue();
        return route.abort();
      });
      const page = await context.newPage();
      await page.goto(baseUrl + p, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(150);
      await page.click("#cookie-decline");
      const form = page.locator(".js-contact-form").first();
      const submit = form.locator(".js-contact-submit");

      await submit.click();
      await page.waitForTimeout(150);
      assert.equal(apiCalls, 0, "leeres Formular darf nicht gesendet werden");
      const msg = await form.locator(".js-contact-status").textContent();
      // SMART FLAP ist eine Beratungsanfrage: nur Name und E-Mail sind Pflicht
      const contactOnly = p === "/laufende-betreuung/smart-flap/";
      if (contactOnly) {
        assert.match(msg, /Bitte füllen Sie alle Pflichtfelder aus: Name, E-Mail\./);
        assert.equal(await form.locator('[aria-invalid="true"]').count(), 2);
      } else {
        assert.match(msg, /Bitte füllen Sie alle Pflichtfelder aus: Name, E-Mail, Anzahl Aufzüge, Standort der Anlage\(n\), Leistungsempfänger( \(Name \/ Firma\))?\./);
        assert.equal(await form.locator('[aria-invalid="true"]').count(), 5);
        // Anschrift Leistungsempfänger ist optional und wird leer nicht markiert
        assert.equal(await form.locator('[name="leistungsempfaenger_anschrift"][aria-invalid]').count(), 0);
      }
      assert.equal(await page.evaluate(() => document.activeElement.name), "name");
      // Optionale Felder werden nie markiert
      assert.equal(await form.locator('[name="telefon"][aria-invalid]').count(), 0);

      // Falsche E-Mail
      for (const [n, v] of [["name", "Test"], ["email", "keine-mail"], ["anzahl_aufzuege", "1"], ["standort", "Teststr. 1"], ["leistungsempfaenger", "Test GmbH"], ["leistungsempfaenger_anschrift", "Teststraße 5, Berlin"]]) {
        const f = form.locator(`[name="${n}"]`);
        if (await f.count()) await f.fill(v);
      }
      // Unvollständige Anschrift ohne PLZ blockiert nicht (optional, keine Formatprüfung)
      const hasAnschrift = (await form.locator('[name="leistungsempfaenger_anschrift"]').count()) > 0;
      if (hasAnschrift) assert.equal(await form.locator('[name="leistungsempfaenger_anschrift"]').getAttribute("maxlength"), "500");
      assert.equal(await form.locator('[aria-invalid="true"]').count(), 1, "Markierung verschwindet beim Ausfuellen");
      await submit.click();
      await page.waitForTimeout(150);
      assert.equal(apiCalls, 0);
      const status = await form.locator(".js-contact-status").textContent();
      assert.match(status, /gültige E-Mail-Adresse/);
      assert.doesNotMatch(status, /PLZ/);
      assert.equal(await form.locator('[name="leistungsempfaenger_anschrift"][aria-invalid]').count(), 0);

      await form.locator('[name="email"]').fill("test@example.com");
      await submit.click();
      await page.waitForURL(/\/danke\//, { timeout: 5000 });
      assert.equal(apiCalls, 1);
      await context.close();
    });
  }
});
