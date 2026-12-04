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
