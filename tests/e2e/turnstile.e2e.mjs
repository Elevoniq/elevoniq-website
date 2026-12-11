// Browser-Test fuer die zentrale Turnstile-Einbindung (assets/js/turnstile.js).
// Ausfuehren: `npm run test:e2e`.
//
// - Cloudflare wird NICHT aufgerufen: api.js wird durch einen Stub ersetzt, der die echten
//   Callbacks (callback, error-callback, expired-callback, timeout-callback) ausloest.
// - /api/upload und /api/contact sind gemockt; nur synthetische Testdaten.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PB = "/einzelleistungen/pruefbericht-check/";
const SF = "/laufende-betreuung/smart-flap/";
const PROD_KEY = "0x4AAAAAAFwxF5EupU6dixDO";
const TEST_KEY = "1x00000000000000000000AA";
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon",
};

function serveFile(pathname) {
  let file = path.join(root, decodeURIComponent(pathname));
  if (!file.startsWith(root)) return null;
  try {
    if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    return { type: MIME[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) };
  } catch { return null; }
}

function startServer() {
  const server = http.createServer((req, res) => {
    const f = serveFile(new URL(req.url, "http://x").pathname);
    if (!f) return res.writeHead(404).end("not found");
    res.writeHead(200, { "content-type": f.type }).end(f.body);
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

// Turnstile-Stub: verhaelt sich wie api.js mit explizitem Rendern.
// window.__tsMode: 'success' | 'error' | 'timeout' | 'expire' | 'hold' (kein Ergebnis)
const STUB = `(function(){
  var ws=[];var n=0;
  function run(w){setTimeout(function(){
    var m=window.__tsMode||'success';
    if(m==='success'){n++;w.input.value='stub-token-'+n;w.opts.callback&&w.opts.callback(w.input.value);}
    else if(m==='error'){w.input.value='';w.opts['error-callback']&&w.opts['error-callback']('300010');}
    else if(m==='timeout'){w.opts['timeout-callback']&&w.opts['timeout-callback']();}
    else if(m==='expire'){n++;w.input.value='stub-token-'+n;w.opts.callback&&w.opts.callback(w.input.value);
      setTimeout(function(){w.input.value='';w.opts['expired-callback']&&w.opts['expired-callback']();},60);}
  },40);}
  window.turnstile={
    render:function(el,opts){var i=document.createElement('input');i.type='hidden';i.name='cf-turnstile-response';el.appendChild(i);
      var w={el:el,opts:opts,input:i,id:'w'+ws.length};ws.push(w);window.__tsSitekey=opts.sitekey;run(w);return w.id;},
    reset:function(id){window.__tsResets=(window.__tsResets||0)+1;var w=id?ws.filter(function(x){return x.id===id;})[0]:ws[0];if(!w)return;w.input.value='';run(w);},
    getResponse:function(){return ws[0]&&ws[0].input.value;}
  };
  var cb=new URL(document.currentScript.src).searchParams.get('onload');if(cb&&window[cb])window[cb]();
})();`;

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

async function session({ mode = "success", apiStatus = 201, origin = baseUrl } = {}) {
  const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
  const s = { posts: [], status: apiStatus };
  await context.addInitScript((m) => { window.__tsMode = m; }, mode);
  await context.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === "challenges.cloudflare.com" && u.pathname === "/turnstile/v0/api.js") {
      return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    }
    if (u.pathname === "/api/upload" || u.pathname === "/api/contact") {
      s.posts.push({ path: u.pathname, body: route.request().postDataBuffer()?.toString("latin1") || "" });
      return route.fulfill({ status: s.status, contentType: "application/json",
        body: JSON.stringify(s.status < 300 ? { ok: true } : { error: "Sicherheitsverifikation fehlgeschlagen. Bitte Seite neu laden und erneut versuchen." }) });
    }
    if (u.origin === new URL(origin).origin) {
      const f = serveFile(u.pathname);
      return f ? route.fulfill({ status: 200, contentType: f.type, body: f.body }) : route.fulfill({ status: 404, body: "" });
    }
    return route.abort();
  });
  s.context = context;
  s.page = await context.newPage();
  s.state = () => s.page.getAttribute("[data-eiq-turnstile]", "data-eiq-turnstile-state");
  s.waitState = (st) => s.page.waitForSelector(`[data-eiq-turnstile][data-eiq-turnstile-state="${st}"]`, { state: "attached", timeout: 5000 });
  return s;
}

async function openPb(s, origin = baseUrl) {
  await s.page.goto(origin + PB, { waitUntil: "domcontentloaded" });
  const decline = s.page.locator("#cookie-decline");
  if (await decline.isVisible().catch(() => false)) await decline.click();
  await s.page.fill('input[name="sf_email"]', "test@example.com");
  await s.page.fill('input[name="sf_vorname"]', "Erika");
  if (await s.page.isVisible('input[name="sf_besteller_typ"][value="unternehmer"]')) await s.page.check('input[name="sf_besteller_typ"][value="unternehmer"]'); // Bestellblock nur bei data-pb-orders="on"
  if (await s.page.isVisible('input[name="sf_agb"]')) await s.page.check('input[name="sf_agb"]'); // Bestellblock nur bei data-pb-orders="on"
  if (await s.page.isVisible('input[name="widerrufsverzicht"]')) await s.page.check('input[name="widerrufsverzicht"]'); // Bestellblock nur bei data-pb-orders="on"
  await s.page.setInputFiles("#pb-file-input", [{ name: "test.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% Test\n%%EOF\n") }]);
}

const submitPb = (s) => s.page.click("#pruefbericht-form button[type=submit]");
const tokenIn = (body) => (body.match(/name="cf-turnstile-response"\r\n\r\n([^\r]*)/) || [])[1];

test("Test-Hosts nutzen den Cloudflare-Test-Sitekey; Upload enthaelt das Token", async () => {
  const s = await session();
  await openPb(s);
  await s.waitState("ok");
  assert.equal(await s.page.evaluate(() => window.__tsSitekey), TEST_KEY);
  await submitPb(s);
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  assert.equal(s.posts.length, 1);
  assert.equal(tokenIn(s.posts[0].body), "stub-token-1");
  await s.context.close();
});

test("Produktions-Host elevoniq.de nutzt den gemeinsamen Produktions-Sitekey", async () => {
  const s = await session({ origin: "https://elevoniq.de" });
  await s.page.goto("https://elevoniq.de" + PB, { waitUntil: "domcontentloaded" });
  await s.waitState("ok");
  assert.equal(await s.page.evaluate(() => window.__tsSitekey), PROD_KEY);
  await s.context.close();
});

test("Fehler 300010: Hinweis mit Code, Absenden angehalten, Eingaben bleiben, Wiederholen klappt", async () => {
  const s = await session({ mode: "error" });
  await openPb(s);
  await s.waitState("error");
  const msg = s.page.locator(".eiq-ts-msg");
  assert.match(await msg.textContent(), /Code 300010/);
  await submitPb(s);
  await s.page.waitForTimeout(200);
  assert.equal(s.posts.length, 0, "ohne gueltigen Nachweis kein Serveraufruf");
  assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
  assert.equal(await s.page.inputValue('input[name="sf_vorname"]'), "Erika");
  await s.page.evaluate(() => { window.__tsMode = "success"; });
  await s.page.click(".eiq-ts-msg__retry");
  await s.waitState("ok");
  assert.equal(await msg.isVisible(), false);
  await submitPb(s);
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  assert.equal(s.posts.length, 1);
  assert.ok(tokenIn(s.posts[0].body));
  await s.context.close();
});

test("Zeitueberschreitung: Hinweis mit Wiederholen, kein Serveraufruf", async () => {
  const s = await session({ mode: "timeout" });
  await openPb(s);
  await s.waitState("timeout");
  assert.match(await s.page.locator(".eiq-ts-msg").textContent(), /nicht rechtzeitig/);
  await submitPb(s);
  await s.page.waitForTimeout(200);
  assert.equal(s.posts.length, 0);
  await s.context.close();
});

test("Abgelaufenes Token: Hinweis, Absenden angehalten", async () => {
  const s = await session({ mode: "expire" });
  await openPb(s);
  await s.waitState("expired");
  assert.match(await s.page.locator(".eiq-ts-msg").textContent(), /abgelaufen/);
  await submitPb(s);
  await s.page.waitForTimeout(200);
  assert.equal(s.posts.length, 0);
  await s.context.close();
});

test("Pruefung laeuft noch: Absenden wird mit Hinweis angehalten", async () => {
  const s = await session({ mode: "hold" });
  await openPb(s);
  await s.waitState("pending");
  await submitPb(s);
  await s.page.waitForTimeout(200);
  assert.equal(s.posts.length, 0);
  assert.match(await s.page.locator(".eiq-ts-msg").textContent(), /einen Moment/);
  await s.context.close();
});

test("Upload: nach Serverfehler wird ein neues Token angefordert, der naechste Versuch nutzt es", async () => {
  const s = await session({ apiStatus: 403 });
  await openPb(s);
  await s.waitState("ok");
  await submitPb(s);
  await s.page.waitForSelector("#pb-error", { state: "visible" });
  await s.waitState("ok");
  assert.equal(await s.page.evaluate(() => window.__tsResets), 1);
  assert.equal(await s.page.inputValue('input[name="sf_email"]'), "test@example.com");
  s.status = 201;
  await submitPb(s);
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  assert.equal(s.posts.length, 2);
  assert.notEqual(tokenIn(s.posts[0].body), tokenIn(s.posts[1].body), "kein wiederverwendetes Token");
  await s.context.close();
});

test("Kontaktformular: nach Serverfehler neues Token, Eingaben bleiben, zweiter Versuch mit neuem Token", async () => {
  const s = await session({ apiStatus: 403 });
  await s.page.goto(baseUrl + SF, { waitUntil: "domcontentloaded" });
  const decline = s.page.locator("#cookie-decline");
  if (await decline.isVisible().catch(() => false)) await decline.click();
  const form = s.page.locator(".js-contact-form").first();
  await form.locator('[name="name"]').fill("Erika Test");
  await form.locator('[name="email"]').fill("erika@example.com");
  await s.waitState("ok");
  await form.locator(".js-contact-submit").click();
  await s.page.waitForFunction(() => (window.__tsResets || 0) >= 1, null, { timeout: 5000 });
  await s.waitState("ok");
  assert.equal(await form.locator('[name="email"]').inputValue(), "erika@example.com");
  s.status = 200;
  await form.locator(".js-contact-submit").click();
  await s.page.waitForURL(/\/danke\//, { timeout: 5000 });
  const contact = s.posts.filter((p) => p.path === "/api/contact");
  assert.equal(contact.length, 2);
  assert.notEqual(tokenIn(contact[0].body), tokenIn(contact[1].body));
  await s.context.close();
});

test("Turnstile nicht ladbar (z. B. Werbeblocker): Formular sendet, der Server entscheidet", async () => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const posts = [];
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/api/upload") { posts.push(1); return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Sicherheitsverifikation fehlt. Bitte Seite neu laden und erneut versuchen.", code: "TURNSTILE_MISSING" }) }); }
    if (u.host === new URL(baseUrl).host) return route.continue();
    return route.abort();
  });
  const s = { page: await context.newPage() };
  await openPb(s);
  await submitPb(s);
  await s.page.waitForSelector("#pb-error", { state: "visible" });
  assert.equal(posts.length, 1);
  assert.match(await s.page.textContent("#pb-error"), /Sicherheitsprüfung ist noch nicht abgeschlossen[\s\S]*Angaben bleiben erhalten/);
  await context.close();
});
