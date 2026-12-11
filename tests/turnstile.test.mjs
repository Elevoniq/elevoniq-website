import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { execSync } from "node:child_process";
import { verifyTurnstile, TURNSTILE_VERIFY_URL } from "../api/_turnstile.js";

// Zentrale Turnstile-Einbindung (assets/js/turnstile.js, api/_turnstile.js)
const root = new URL("../", import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), "utf8");
const PROD_KEY = "0x4AAAAAAFwxF5EupU6dixDO";
const OLD_KEY = "0x4AAAAAADixn7Q7EKPg70t5";
const TEST_KEY = "1x00000000000000000000AA";
const src = read("assets/js/turnstile.js");

function load() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx.window.ElevonIQTurnstile;
}

test("Sitekey zentral: Produktion nutzt das Widget elevoniq.de, alle anderen Hosts den Test-Sitekey", () => {
  const t = load();
  assert.equal(t.sitekeyFor("elevoniq.de"), PROD_KEY);
  assert.equal(t.sitekeyFor("www.elevoniq.de"), PROD_KEY);
  assert.equal(t.sitekeyFor("WWW.ELEVONIQ.DE"), PROD_KEY);
  for (const h of ["elevoniq-website-abc.vercel.app", "localhost", "127.0.0.1", "elevoniq.de.evil.example", ""]) {
    assert.equal(t.sitekeyFor(h), TEST_KEY, h);
  }
});

test("Alter Sitekey kommt im ausgelieferten Code nicht mehr vor", () => {
  const files = execSync("git ls-files", { cwd: root, encoding: "utf8" }).split("\n")
    .filter((f) => f && !f.startsWith("docs/") && !f.startsWith("tests/"));
  const hits = files.filter((f) => fs.existsSync(new URL(f, root)) && read(f).includes(OLD_KEY));
  assert.deepEqual(hits, []);
});

test("Alle Formularseiten: kein Sitekey und kein api.js im HTML, zentrale Einbindung vorhanden", () => {
  const pages = execSync("git ls-files '*.html'", { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean)
    .filter((f) => !f.startsWith("docs/") && read(f).includes("cf-turnstile"));
  assert.ok(pages.length >= 10, `nur ${pages.length} Seiten gefunden`);
  for (const f of pages) {
    const html = read(f);
    assert.ok(!/data-sitekey=/.test(html), `${f}: data-sitekey`);
    assert.ok(!html.includes("turnstile/v0/api.js"), `${f}: api.js direkt eingebunden`);
    assert.match(html, /class="cf-turnstile"[^>]*data-eiq-turnstile|data-eiq-turnstile[^>]*class="cf-turnstile"|class="cf-turnstile"\s+data-eiq-turnstile/, f);
    assert.match(html, /<script src="(\.\.\/)+assets\/js\/turnstile\.js" defer><\/script>/, f);
  }
});

test("Client: Callbacks fuer Erfolg, Fehler, Ablauf und Zeitueberschreitung; explizites Rendern", () => {
  for (const cb of ["callback:", "'error-callback'", "'expired-callback'", "'timeout-callback'"]) assert.ok(src.includes(cb), cb);
  assert.ok(src.includes("render=explicit&onload=__eiqTurnstileOnload"));
  assert.ok(!/form\.reset\(\)/.test(src), "Formular wird nie geleert");
});

test("Kontaktformular setzt Turnstile nach einem Serverfehler zurueck", () => {
  const cf = read("assets/js/contact-form.js");
  assert.equal((cf.match(/resetTurnstile\(\);/g) || []).length, 2);
});

test("CSP erlaubt Skript und Frame von challenges.cloudflare.com", () => {
  const csp = JSON.stringify(JSON.parse(read("vercel.json")));
  assert.match(csp, /script-src[^;]*https:\/\/challenges\.cloudflare\.com/);
  assert.match(csp, /frame-src[^;]*https:\/\/challenges\.cloudflare\.com/);
});

// ---- Server: api/_turnstile.js ----

async function withFetch(reply, run) {
  const orig = globalThis.fetch;
  const origWarn = console.warn, origErr = console.error;
  const logs = [];
  const sent = [];
  console.warn = (...a) => logs.push(a.join(" "));
  console.error = (...a) => logs.push(a.join(" "));
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), TURNSTILE_VERIFY_URL);
    sent.push(JSON.parse(init.body));
    if (reply instanceof Error) throw reply;
    return new Response(typeof reply === "string" ? reply : JSON.stringify(reply), { status: 200 });
  };
  try { return await run(logs, sent); } finally {
    globalThis.fetch = orig; console.warn = origWarn; console.error = origErr;
  }
}

const ARGS = { secret: "geheimes-secret-123", token: "token-abc-456", context: "upload" };

test("siteverify: Erfolg ohne Log", () => withFetch({ success: true, hostname: "elevoniq.de" }, async (logs, sent) => {
  assert.deepEqual(await verifyTurnstile(ARGS), { ok: true, reachable: true });
  assert.equal(logs.length, 0);
  assert.equal(sent[0].secret, ARGS.secret);
  assert.equal(sent[0].response, ARGS.token);
}));

test("siteverify: Ablehnung wird mit Fehlercodes geloggt, ohne Token und Secret", () =>
  withFetch({ success: false, "error-codes": ["invalid-input-response"], hostname: "www.elevoniq.de" }, async (logs) => {
    assert.deepEqual(await verifyTurnstile(ARGS), { ok: false, reachable: true, reason: "rejected" });
    assert.equal(logs.length, 1);
    assert.match(logs[0], /\[turnstile\] Token abgelehnt/);
    assert.match(logs[0], /invalid-input-response/);
    assert.match(logs[0], /"context":"upload"/);
    assert.match(logs[0], /www\.elevoniq\.de/);
    assert.doesNotMatch(logs[0], /geheimes|token-abc/);
  }));

test("siteverify: wiederverwendetes Token (timeout-or-duplicate) wird abgelehnt", () =>
  withFetch({ success: false, "error-codes": ["timeout-or-duplicate"] }, async (logs) => {
    assert.equal((await verifyTurnstile(ARGS)).ok, false);
    assert.match(logs[0], /timeout-or-duplicate/);
  }));

test("siteverify: nicht erreichbar oder keine JSON-Antwort → reachable=false", async () => {
  await withFetch(new TypeError("fetch failed"), async (logs) => {
    assert.deepEqual(await verifyTurnstile(ARGS), { ok: false, reachable: false });
    assert.match(logs[0], /nicht erreichbar/);
  });
  await withFetch("<html>kein json</html>", async () => {
    assert.deepEqual(await verifyTurnstile(ARGS), { ok: false, reachable: false });
  });
});

test("siteverify: Logwerte werden bereinigt (keine Steuerzeichen, begrenzte Laenge)", () =>
  withFetch({ success: false, "error-codes": ["bad\ncode<script>"], action: "x".repeat(500) }, async (logs) => {
    await verifyTurnstile(ARGS);
    assert.doesNotMatch(logs[0], /<script>|\\n/);
    assert.ok(logs[0].length < 400);
  }));

// --- Hostname und action (Abschlussprüfung 11.12.2026) ---------------------------------------

const PROD = { ...ARGS, expectedAction: "upload", now: Date.parse("2026-12-20T00:00:00Z") };

for (const host of ["elevoniq.de", "www.elevoniq.de"]) {
  test(`siteverify: Hostname ${host} mit passender action wird angenommen`, () =>
    withFetch({ success: true, hostname: host, action: "upload" }, async (logs) => {
      assert.deepEqual(await verifyTurnstile(PROD), { ok: true, reachable: true });
      assert.equal(logs.length, 0);
    }));
}

for (const host of ["localhost", "127.0.0.1", "elevoniq-website.vercel.app", "elevoniq.de.example.com", ""]) {
  test(`siteverify: fremder Hostname „${host || "leer"}“ wird abgelehnt`, () =>
    withFetch({ success: true, hostname: host, action: "upload" }, async (logs) => {
      assert.deepEqual(await verifyTurnstile(PROD), { ok: false, reachable: true, reason: "hostname" });
      assert.match(logs[0], /Hostname nicht erlaubt/);
    }));
}

test("siteverify: falsche action (Kontakt-Token am Upload) wird abgelehnt", () =>
  withFetch({ success: true, hostname: "elevoniq.de", action: "contact" }, async (logs) => {
    assert.deepEqual(await verifyTurnstile(PROD), { ok: false, reachable: true, reason: "action" });
    assert.match(logs[0], /action passt nicht/);
  }));

test("siteverify: fehlende action nur in der Übergangsfrist bis 18.12.2026 erlaubt", async () => {
  await withFetch({ success: true, hostname: "elevoniq.de" }, async (logs) => {
    assert.equal((await verifyTurnstile({ ...PROD, now: Date.parse("2026-12-12T00:00:00Z") })).ok, true);
    assert.match(logs[0], /action fehlt/);
  });
  await withFetch({ success: true, hostname: "elevoniq.de" }, async () => {
    assert.equal((await verifyTurnstile(PROD)).ok, false);
  });
});

test("siteverify: Cloudflare-Test-Secret prüft nur success (Preview, Entwicklung)", () =>
  withFetch({ success: true, hostname: "example.com" }, async () => {
    assert.equal((await verifyTurnstile({ ...PROD, secret: "1x0000000000000000000000000000000AA" })).ok, true);
  }));

test("siteverify: IP des Clients wird mitgeschickt", () =>
  withFetch({ success: true, hostname: "elevoniq.de", action: "upload" }, async (logs, sent) => {
    await verifyTurnstile({ ...PROD, remoteip: "203.0.113.5" });
    assert.equal(sent[0].remoteip, "203.0.113.5");
  }));

test("Client: action je Formular passt zur API (upload bzw. contact)", () => {
  assert.match(src, /action: actionFor\(el\)/);
  const pages = execSync("git ls-files '*.html'", { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean)
    .filter((f) => !f.startsWith("docs/") && read(f).includes("data-eiq-turnstile"));
  for (const f of pages) {
    const html = read(f);
    const usesUpload = /EIQUpload\.submit|window\.EIQUpload/.test(html);
    const contactForm = /<form[^>]*class="[^"]*js-contact-form/.test(html);
    assert.ok(usesUpload !== contactForm, `${f}: genau eine API erwartet`);
  }
  // actionFor: Formular mit js-contact-form -> contact, sonst upload
  const t = load();
  const fake = (cls) => ({ getAttribute: () => null, closest: () => ({ classList: { contains: (c) => c === cls } }) });
  assert.equal(t.actionFor(fake("js-contact-form")), "contact");
  assert.equal(t.actionFor(fake("andere")), "upload");
});

test("Server: Referer-Prüfung vergleicht die exakte Herkunft", () => {
  for (const f of ["api/upload.js", "api/contact.js"]) {
    const s = read(f);
    assert.doesNotMatch(s, /referer\.startsWith/, f);
    assert.match(s, /new URL\(referer\)\.origin/, f);
    assert.match(s, /expectedAction: '(upload|contact)'/, f);
    assert.match(s, /remoteip: clientIp/, f);
  }
});
