import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Verhaltenstest fuer api/contact.js (Pflichtfelder). Echter Handler, kein Netz:
// Turnstile und Mail-Versand werden ueber globalThis.fetch simuliert, @vercel/kv gestubbt.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@vercel/kv") {
      return {
        url: "data:text/javascript,export const kv = { incr: async () => 1, expire: async () => 1 };",
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

process.env.EMAIL_SEND_API_KEY = "dummy-mail-key-for-tests";
process.env.TURNSTILE_SECRET_KEY = "dummy-turnstile-secret-for-tests";
delete process.env.CONTACT_AUTOREPLY;

const { default: handler } = await import("../api/contact.js");

const COMPLETE = {
  produkt: "gefaehrdungsbeurteilung",
  name: "Test Person",
  email: "test@example.com",
  anzahl_aufzuege: "2",
  standort: "Teststr. 1, 10115 Berlin",
  leistungsempfaenger: "WEG Teststraße",
  "cf-turnstile-response": "token",
};

function req(fields) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return new Request("https://elevoniq.de/api/contact", {
    method: "POST",
    headers: { origin: "https://elevoniq.de", "x-forwarded-for": "203.0.113.20" },
    body: fd,
  });
}

async function run(fields) {
  const mails = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: true }));
    if (String(url).includes("/emails/send")) {
      mails.push(JSON.parse(init.body));
      return new Response("{}", { status: 200 });
    }
    throw new Error("unerwarteter Netzaufruf: " + url);
  };
  try {
    const res = await handler(req(fields));
    return { status: res.status, body: await res.json(), mails };
  } finally {
    globalThis.fetch = orig;
  }
}

test("vollstaendige Anfrage wird angenommen und per Mail weitergeleitet", async () => {
  const r = await run(COMPLETE);
  assert.equal(r.status, 200);
  assert.equal(r.mails.length, 1);
  assert.match(r.mails[0].body.text, /Standort: Teststr\. 1/);
});

for (const [field, label] of [
  ["anzahl_aufzuege", "Anzahl Aufzüge"],
  ["standort", "Standort der Anlage\\(n\\)"],
  ["leistungsempfaenger", "Leistungsempfänger"],
]) {
  test(`fehlendes Pflichtfeld ${field}: 400, keine Mail`, async () => {
    const r = await run({ ...COMPLETE, [field]: "   " });
    assert.equal(r.status, 400);
    assert.match(r.body.error, new RegExp(label));
    assert.equal(r.mails.length, 0);
  });
}

test("alle drei fehlen: eine Meldung mit allen Feldern", async () => {
  const { anzahl_aufzuege, standort, leistungsempfaenger, ...rest } = COMPLETE;
  const r = await run(rest);
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Anzahl Aufzüge, Standort der Anlage\(n\), Leistungsempfänger/);
});

test("Name und E-Mail weiterhin Pflicht", async () => {
  assert.equal((await run({ ...COMPLETE, name: "" })).status, 400);
  assert.equal((await run({ ...COMPLETE, email: "keine-mail" })).status, 400);
});

test("Produkt 'sonstiges' braucht die Anlagen-Felder nicht", async () => {
  const { anzahl_aufzuege, standort, leistungsempfaenger, ...rest } = COMPLETE;
  const r = await run({ ...rest, produkt: "sonstiges" });
  assert.equal(r.status, 200);
});

test("Laengenlimit fuer Standort", async () => {
  const r = await run({ ...COMPLETE, standort: "x".repeat(501) });
  assert.equal(r.status, 400);
  assert.equal(r.mails.length, 0);
});

test("Baujahr (Modernisierung) und Vertragsende (Wartungsvertrag) stehen in der Anfrage-Mail", async () => {
  let r = await run({ ...COMPLETE, produkt: "modernisierung", baujahr: "1998" });
  assert.equal(r.status, 200);
  assert.match(r.mails[0].body.text, /^Baujahr Aufzug\(e\): 1998$/m);
  r = await run({ ...COMPLETE, produkt: "wartungsvertrag-ausschreiben", vertragsende: "31.12.2027" });
  assert.equal(r.status, 200);
  assert.match(r.mails[0].body.text, /^Aktuelles Vertragsende: 31\.12\.2027$/m);
  // leer → keine Zeile
  r = await run(COMPLETE);
  assert.doesNotMatch(r.mails[0].body.text, /Baujahr|Vertragsende/);
});

test("alle Felder der Anfrageformulare werden vom Server übernommen", async () => {
  const { readFileSync, readdirSync, statSync } = await import("node:fs");
  const path = await import("node:path");
  const root = new URL("../", import.meta.url).pathname;
  const api = readFileSync(new URL("../api/contact.js", import.meta.url), "utf8");
  const walk = (d) => readdirSync(d).flatMap((n) => {
    if (["node_modules", "tests", ".git"].includes(n)) return [];
    const f = path.join(d, n);
    return statSync(f).isDirectory() ? walk(f) : f.endsWith("index.html") ? [f] : [];
  });
  for (const f of walk(root)) {
    const html = readFileSync(f, "utf8");
    if (!html.includes("assets/js/contact-form.js")) continue;
    const form = html.slice(html.indexOf('class="js-contact-form"'), html.indexOf("</form>", html.indexOf('class="js-contact-form"')));
    for (const [, name] of form.matchAll(/<(?:input|textarea|select)[^>]*name="([^"]+)"/g)) {
      if (name === "website") continue; // Honeypot
      assert.match(api, new RegExp(`formData\\.get\\('${name}'\\)`), `${path.relative(root, f)}: Feld "${name}" wird nicht übernommen`);
    }
  }
});

test("Mail-Texte von Kontakt und Vertragscheck nutzen echte Zeilenumbrüche", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["kontakt/index.html", "einzelleistungen/vertragscheck/index.html"]) {
    const s = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    const seps = [...s.matchAll(/\.join\(('[^']*')\)/g)].map((m) => m[1]);
    assert.ok(seps.length > 0, f);
    for (const lit of seps) assert.equal(lit, "'\\n'", `${f}: ${lit}`);
  }
});

test("SMART FLAP: Beratungsanfrage braucht nur Name und E-Mail", async () => {
  const r = await run({ produkt: "smart-flap", name: "Test Person", email: "test@example.com", "cf-turnstile-response": "token" });
  assert.equal(r.status, 200);
  assert.equal(r.mails.length, 1);
});

test("SMART FLAP: Quick-Check-Angaben stehen in der Anfrage-Mail, Betreff markiert", async () => {
  const qc = "Quelle: SMART FLAP Quick Check (Konfiguration test)\nGebäudetyp: Wohnen\nAufzüge: 2";
  const r = await run({ produkt: "smart-flap", name: "Test Person", email: "test@example.com", quick_check: qc, "cf-turnstile-response": "token" });
  assert.equal(r.status, 200);
  assert.match(r.mails[0].body.text, /Angaben aus dem SMART FLAP Quick Check[^\n]*\nQuelle: SMART FLAP Quick Check \(Konfiguration test\)\nGebäudetyp: Wohnen\nAufzüge: 2/);
  assert.match(r.mails[0].subject, /smart-flap \(Quick Check\)/);
});

test("SMART FLAP: Quick-Check-Feld mit Längenlimit und ohne Steuerzeichen", async () => {
  let r = await run({ produkt: "smart-flap", name: "Test Person", email: "test@example.com", quick_check: "x".repeat(4001), "cf-turnstile-response": "token" });
  assert.equal(r.status, 400);
  assert.equal(r.mails.length, 0);
  r = await run({ produkt: "smart-flap", name: "Test Person", email: "test@example.com", quick_check: "A\u0007B\tC\nD", "cf-turnstile-response": "token" });
  assert.equal(r.status, 200);
  assert.match(r.mails[0].body.text, /A B C\nD/);
});

test("ohne Quick Check keine Quick-Check-Zeilen in der Mail", async () => {
  const r = await run(COMPLETE);
  assert.doesNotMatch(r.mails[0].body.text, /Quick Check/);
  assert.doesNotMatch(r.mails[0].subject, /Quick Check/);
});

test("SMART FLAP: optionales Feld Unternehmen steht in der Mail, mit Längenlimit", async () => {
  let r = await run({ produkt: "smart-flap", name: "Test Person", email: "test@example.com", unternehmen: "Muster Verwaltung GmbH", "cf-turnstile-response": "token" });
  assert.equal(r.status, 200);
  assert.match(r.mails[0].body.text, /^Unternehmen: Muster Verwaltung GmbH$/m);
  r = await run({ produkt: "smart-flap", name: "Test Person", email: "test@example.com", unternehmen: "x".repeat(301), "cf-turnstile-response": "token" });
  assert.equal(r.status, 400);
});

test("Leistungsmodell (Betriebskontrolle) steht in der Anfrage-Mail, unbekannte Werte werden ignoriert", async () => {
  const base = { ...COMPLETE, produkt: "betriebskontrolle" };
  let r = await run({ ...base, leistungsmodell: "full-service" });
  assert.equal(r.status, 200);
  assert.match(r.mails[0].body.text, /^Leistungsmodell: Aufzugswärter Full-Service$/m);
  r = await run({ ...base, leistungsmodell: "app" });
  assert.match(r.mails[0].body.text, /^Leistungsmodell: ElevonIQ To Go App$/m);
  r = await run({ ...base, leistungsmodell: "<script>" });
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.mails[0].body.text, /Leistungsmodell/);
  r = await run(base);
  assert.doesNotMatch(r.mails[0].body.text, /Leistungsmodell/);
});
