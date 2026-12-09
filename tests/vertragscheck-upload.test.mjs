import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Verhaltenstest fuer den Wartungsvertragscheck in api/upload.js (Phase 1, Queue other-documents,
// Kennzeichnung produkt=vertragscheck). Echter Handler, kein Netz, nur synthetische Testdateien.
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

const { default: handler } = await import("../api/upload.js");

const UPSTREAM_BASE = "https://hub-backend.elevoniq.de/api/v1/landing-page-documents/upload/";
const TURNSTILE_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const PDF = "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n";
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

function browserRequest(parts) {
  const boundary = "----ElevonIQVertragscheckBoundary";
  const chunks = [];
  const text = (s) => chunks.push(Buffer.from(s, "utf8"));
  for (const part of parts) {
    if ("filename" in part) {
      text(`--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\nContent-Type: ${part.type || "application/pdf"}\r\n\r\n`);
      chunks.push(part.content instanceof Uint8Array ? part.content : Buffer.from(part.content || "", "latin1"));
      text("\r\n");
    } else {
      text(`--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value}\r\n`);
    }
  }
  text(`--${boundary}--\r\n`);
  return new Request("https://www.elevoniq.de/api/upload", {
    method: "POST",
    headers: {
      origin: "https://www.elevoniq.de",
      "x-forwarded-for": "203.0.113.20",
      "content-type": `multipart/form-data; boundary=${boundary}`,
    },
    body: Buffer.concat(chunks),
  });
}

// upstream: Antwort von hub-backend (Standard 201) oder Funktion, die wirft
function withMockedNetwork(run, upstream = () => new Response(JSON.stringify({ ok: true }), { status: 201 })) {
  return async () => {
    const originalFetch = globalThis.fetch;
    const originalError = console.error;
    const env = { hub: process.env.HUB_API_KEY, ts: process.env.TURNSTILE_SECRET_KEY };
    const calls = [];
    const logs = [];
    process.env.HUB_API_KEY = "dummy-hub-key-for-tests";
    process.env.TURNSTILE_SECRET_KEY = "dummy-turnstile-secret-for-tests";
    console.error = (...args) => logs.push(args.join(" "));
    globalThis.fetch = async (url, init) => {
      const target = String(url);
      if (target === TURNSTILE_URL) return new Response(JSON.stringify({ success: true }), { status: 200 });
      if (target.startsWith(UPSTREAM_BASE)) {
        calls.push({ url: target, body: init.body });
        return upstream();
      }
      throw new Error(`Unerwarteter Netzaufruf im Test: ${target}`);
    };
    try {
      await run(calls, logs);
    } finally {
      globalThis.fetch = originalFetch;
      console.error = originalError;
      if (env.hub === undefined) delete process.env.HUB_API_KEY; else process.env.HUB_API_KEY = env.hub;
      if (env.ts === undefined) delete process.env.TURNSTILE_SECRET_KEY; else process.env.TURNSTILE_SECRET_KEY = env.ts;
    }
  };
}

const FIELDS = {
  name: "Erika Testfall",
  unternehmen: "Testverwaltung GmbH",
  email: "test@example.com",
  telefon: "",
  anzahl_aufzuege: "3",
  nachricht: "Synthetische Testanfrage",
};

function vcRequest({ files = [{ filename: "vertrag.pdf", content: PDF }], fields = {}, queueType = "other-documents", produkt = "vertragscheck" } = {}) {
  const parts = [
    { name: "queueType", value: queueType },
    { name: "produkt", value: produkt },
    ...Object.entries({ ...FIELDS, ...fields }).map(([name, value]) => ({ name, value })),
    { name: "cf-turnstile-response", value: "dummy-turnstile-token" },
    ...files.map((f) => ({ name: "vertrag_dateien", ...f })),
  ];
  return browserRequest(parts);
}

test(
  "Vertragscheck: gueltige Anfrage mit mehreren PDFs geht gekennzeichnet an other-documents",
  withMockedNetwork(async (calls) => {
    const files = [1, 2, 3].map((i) => ({ filename: `teil-${i}.pdf`, content: PDF }));
    const res = await handler(vcRequest({ files }));
    assert.equal(res.status, 201, await res.clone().text());
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `${UPSTREAM_BASE}other-documents`);
    assert.deepEqual(calls[0].body.getAll("files").map((f) => f.name), ["teil-1.pdf", "teil-2.pdf", "teil-3.pdf"]);
    const info = JSON.parse(calls[0].body.get("userInfo"));
    assert.equal(info.produkt, "vertragscheck");
    assert.match(info.anfrage, /Wartungsvertragscheck/);
    assert.equal(info.name, FIELDS.name);
    assert.equal(info.company, FIELDS.unternehmen);
    assert.equal(info.email, FIELDS.email);
    assert.equal(info.dateien_anzahl, 3);
    assert.ok(!("cf-turnstile-response" in info), "Turnstile-Token gehoert nicht in userInfo");
  }),
);

test(
  "Vertragscheck: userInfo aus dem Browser wird ignoriert (feste Feldstruktur)",
  withMockedNetwork(async (calls) => {
    const parts = [
      { name: "queueType", value: "other-documents" },
      { name: "produkt", value: "vertragscheck" },
      ...Object.entries(FIELDS).map(([name, value]) => ({ name, value })),
      { name: "userInfo", value: JSON.stringify({ produkt: "manipuliert", email: "x@y.z" }) },
      { name: "cf-turnstile-response", value: "t" },
      { name: "vertrag_dateien", filename: "vertrag.pdf", content: PDF },
    ];
    const res = await handler(browserRequest(parts));
    assert.equal(res.status, 201);
    const info = JSON.parse(calls[0].body.get("userInfo"));
    assert.equal(info.produkt, "vertragscheck");
    assert.equal(info.email, FIELDS.email);
  }),
);

test(
  "Vertragscheck: ohne Datei abgelehnt, kein Upload an den Hub",
  withMockedNetwork(async (calls) => {
    const res = await handler(vcRequest({ files: [{ filename: "", content: "" }] }));
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /Wartungsvertrag als PDF/);
    assert.equal(calls.length, 0);
  }),
);

test(
  "Vertragscheck: nur PDF, PNG wird abgelehnt (bei anderen Formularen weiter erlaubt)",
  withMockedNetwork(async (calls) => {
    const res = await handler(vcRequest({ files: [{ filename: "foto.png", type: "image/png", content: PNG }] }));
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /kein PDF/);
    assert.equal(calls.length, 0);
  }),
);

test(
  "Vertragscheck: als PDF benannte Datei ohne PDF-Signatur wird abgelehnt",
  withMockedNetwork(async (calls) => {
    const res = await handler(vcRequest({ files: [{ filename: "vertrag.pdf", content: "kein pdf" }] }));
    assert.equal(res.status, 400);
    assert.equal(calls.length, 0);
  }),
);

test(
  "Vertragscheck: hoechstens 5 Dateien",
  withMockedNetwork(async (calls) => {
    const files = [1, 2, 3, 4, 5, 6].map((i) => ({ filename: `d${i}.pdf`, content: PDF }));
    const res = await handler(vcRequest({ files }));
    assert.equal(res.status, 400);
    assert.equal(calls.length, 0);
  }),
);

for (const [field, label] of [["name", "Name"], ["unternehmen", "Unternehmen"], ["email", "E-Mail"]]) {
  test(
    `Vertragscheck: Pflichtfeld ${label} fehlt`,
    withMockedNetwork(async (calls) => {
      const res = await handler(vcRequest({ fields: { [field]: "" } }));
      assert.equal(res.status, 400);
      assert.match((await res.json()).error, /Pflichtfelder/);
      assert.equal(calls.length, 0);
    }),
  );
}

test(
  "Vertragscheck: ungueltige E-Mail-Adresse und zu lange Felder",
  withMockedNetwork(async (calls) => {
    let res = await handler(vcRequest({ fields: { email: "keine-adresse" } }));
    assert.equal(res.status, 400);
    res = await handler(vcRequest({ fields: { nachricht: "x".repeat(5001) } }));
    assert.equal(res.status, 400);
    assert.equal(calls.length, 0);
  }),
);

test(
  "Vertragscheck: nur ueber die Queue other-documents",
  withMockedNetwork(async (calls) => {
    const res = await handler(vcRequest({ queueType: "quotation" }));
    assert.equal(res.status, 400);
    assert.equal(calls.length, 0);
  }),
);

test(
  "Hub lehnt ab: neutrale Meldung (502), keine internen Details, Diagnose ohne PII im Log",
  withMockedNetwork(
    async (calls, logs) => {
      const res = await handler(vcRequest());
      assert.equal(res.status, 502);
      const text = await res.text();
      assert.ok(!text.includes("/app/src"), "Stacktrace darf nicht an den Browser gehen");
      assert.equal(calls.length, 1);
      const line = logs.find((l) => l.includes("[upload] Upload abgelehnt"));
      assert.ok(line, "Diagnose-Logzeile fehlt");
      assert.match(line, /"status":500/);
      assert.match(line, /"errorClass":"InternalError"/);
      assert.match(line, /"produkt":"vertragscheck"/);
      for (const pii of [FIELDS.name, FIELDS.email, FIELDS.unternehmen, "vertrag.pdf", "dummy-hub-key"]) {
        assert.ok(!line.includes(pii), `Log enthaelt ${pii}`);
      }
    },
    () => new Response(JSON.stringify({ errorClass: "InternalError", message: "x at fn (/app/src/x.ts)", stack: "/app/src" }), { status: 500 }),
  ),
);

test(
  "Hub antwortet 413: bleibt 413 (Browser zeigt Groessenhinweis)",
  withMockedNetwork(
    async () => {
      const res = await handler(vcRequest());
      assert.equal(res.status, 413);
    },
    () => new Response("too large", { status: 413 }),
  ),
);

test(
  "Hub nicht erreichbar: 502 und Fehlertyp im Log",
  withMockedNetwork(
    async (calls, logs) => {
      const res = await handler(vcRequest());
      assert.equal(res.status, 502);
      assert.ok(logs.some((l) => l.includes("[upload] Dokumenten-Service nicht erreichbar") && l.includes("TypeError")));
    },
    () => { throw new TypeError("fetch failed"); },
  ),
);
