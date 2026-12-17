import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

// Verhaltenstest fuer api/upload.js: echter Handler, echter Multipart-Parser, kein Netz.
// @vercel/kv ist lokal nicht installiert und wuerde ohnehin ein Netz brauchen, daher ein
// Stub nur fuer diese Testdatei (node --test startet jede Datei in einem eigenen Prozess).
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@vercel/kv") {
      return {
        url: "data:text/javascript,export const kv = { incr: async () => 1, expire: async () => 1, eval: async () => [] };",
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const { default: handler } = await import("../api/upload.js");

const UPSTREAM_BASE = "https://hub-backend.elevoniq.de/api/v1/landing-page-document"; // beide Routen: -documents und -document-analyses
const REVIEW_BASE = "https://hub-backend.elevoniq.de/api/v1/landing-page-documents/upload/";
const AI_PB_URL = "https://hub-backend.elevoniq.de/api/v1/landing-page-document-analyses/upload/assessment-report";
const TURNSTILE_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const PDF_BYTES = "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n";

// Baut den Request so, wie ein Browser ihn schickt. Wichtig: Ein leer gelassenes
// <input type="file"> erscheint als Teil mit filename="" und leerem Inhalt.
// new FormData() in Node serialisiert so einen Eintrag anders, deshalb Rohformat.
// Dateiinhalt darf ein String (je Zeichen ein Byte, latin1) oder ein Uint8Array (Binaerdaten) sein.
// Formularfelder gehen wie im Browser als UTF-8 raus.
function browserRequest(parts, extraHeaders = {}) {
  const boundary = "----ElevonIQTestBoundary7MA4YWxkTrZu0gW";
  const chunks = [];
  const text = (s) => chunks.push(Buffer.from(s, "utf8"));
  for (const part of parts) {
    if ("filename" in part) {
      text(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\n` +
        `Content-Type: ${part.type || "application/octet-stream"}\r\n\r\n`,
      );
      if (part.content instanceof Uint8Array) chunks.push(part.content);
      else chunks.push(Buffer.from(part.content || "", "latin1"));
      text("\r\n");
    } else {
      text(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${part.name}"\r\n\r\n` +
        `${part.value}\r\n`,
      );
    }
  }
  text(`--${boundary}--\r\n`);
  const body = Buffer.concat(chunks);
  return new Request("https://www.elevoniq.de/api/upload", {
    method: "POST",
    headers: {
      origin: "https://www.elevoniq.de",
      "x-forwarded-for": "203.0.113.10",
      "content-type": `multipart/form-data; boundary=${boundary}`,
      ...extraHeaders,
    },
    body,
  });
}

// Faengt Turnstile- und Hub-Aufrufe ab. Jeder andere Host laesst den Test scheitern.
function withMockedNetwork(run, upstreamResponse) {
  return async () => {
    const originalFetch = globalThis.fetch;
    const originalEnv = { hub: process.env.HUB_API_KEY, ts: process.env.TURNSTILE_SECRET_KEY };
    const upstreamCalls = [];
    process.env.HUB_API_KEY = "dummy-hub-key-for-tests";
    process.env.TURNSTILE_SECRET_KEY = "dummy-turnstile-secret-for-tests";
    globalThis.fetch = async (url, init) => {
      const target = String(url);
      if (target === TURNSTILE_URL) {
        return new Response(JSON.stringify({ success: true, hostname: "elevoniq.de", action: "upload" }), { status: 200 });
      }
      if (target.startsWith(UPSTREAM_BASE)) {
        upstreamCalls.push({ url: target, body: init.body, headers: new Headers(init.headers) });
        return upstreamResponse ? upstreamResponse() : new Response(JSON.stringify({ ok: true }), { status: 201 });
      }
      throw new Error(`Unerwarteter Netzaufruf im Test: ${target}`);
    };
    try {
      await run(upstreamCalls);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalEnv.hub === undefined) delete process.env.HUB_API_KEY;
      else process.env.HUB_API_KEY = originalEnv.hub;
      if (originalEnv.ts === undefined) delete process.env.TURNSTILE_SECRET_KEY;
      else process.env.TURNSTILE_SECRET_KEY = originalEnv.ts;
    }
  };
}

const TURNSTILE_PART = { name: "cf-turnstile-response", value: "dummy-turnstile-token" };

test(
  "Angebotspruefung: leerer optionaler Pruefbericht-Upload wird akzeptiert und nicht weitergeleitet",
  withMockedNetwork(async (upstreamCalls) => {
    const response = await handler(
      browserRequest([
        { name: "sf_angebot_datei", filename: "angebot.pdf", type: "application/pdf", content: PDF_BYTES },
        { name: "sf_pruefbericht_datei", filename: "" },
        { name: "sf_vorname", value: "Max" },
        { name: "sf_nachname", value: "Mustermann" },
        { name: "sf_email", value: "max@example.com" },
        TURNSTILE_PART,
        { name: "queueType", value: "quotation" },
      ]),
    );

    assert.equal(response.status, 201, `Erwartet Weiterleitung an den Hub, erhalten: ${await response.clone().text()}`);
    assert.equal(upstreamCalls.length, 1);
    assert.equal(upstreamCalls[0].url, `${REVIEW_BASE}quotation`);

    const forwarded = upstreamCalls[0].body.getAll("files");
    assert.deepEqual(forwarded.map((f) => f.name), ["angebot.pdf"], "Nur die echte Datei darf an den Hub gehen");

    const userInfo = JSON.parse(upstreamCalls[0].body.get("userInfo"));
    assert.ok(
      !("sf_pruefbericht_dateiname" in userInfo),
      "Ohne Pruefbericht darf kein leerer Dateiname im userInfo landen",
    );
  }),
);

test(
  "Frequenzumrichter: Anfrage ohne optionalen Anhang wird akzeptiert",
  withMockedNetwork(async (upstreamCalls) => {
    const response = await handler(
      browserRequest([
        { name: "sf_service", value: "express-angebot" },
        { name: "files", filename: "" },
        { name: "sf_vorname", value: "Max" },
        { name: "sf_nachname", value: "Mustermann" },
        { name: "sf_firma", value: "Beispiel Hausverwaltung GmbH" },
        { name: "sf_email", value: "max@example.com" },
        TURNSTILE_PART,
        { name: "queueType", value: "other-documents" },
        { name: "userInfo", value: JSON.stringify({ name: "Max Mustermann", email: "max@example.com" }) },
      ]),
    );

    assert.equal(response.status, 201, `Erwartet Weiterleitung an den Hub, erhalten: ${await response.clone().text()}`);
    assert.equal(upstreamCalls.length, 1);
    assert.equal(upstreamCalls[0].url, `${REVIEW_BASE}other-documents`);
    assert.equal(upstreamCalls[0].body.getAll("files").length, 0, "Der leere Eintrag darf nicht als Datei weitergehen");
  }),
);

for (const queueType of ["quotation", "assessment-report"]) {
  test(
    `Pflicht-Upload bleibt Pflicht: ${queueType} nur mit leerem Dateifeld wird abgelehnt`,
    withMockedNetwork(async (upstreamCalls) => {
      const response = await handler(
        browserRequest([
          { name: queueType === "quotation" ? "sf_angebot_datei" : "sf_pruefbericht_datei", filename: "" },
          { name: "sf_email", value: "max@example.com" },
          TURNSTILE_PART,
          { name: "queueType", value: queueType },
        ]),
      );

      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: "Keine Datei übermittelt.", code: "FILE_REQUIRED" });
      assert.equal(upstreamCalls.length, 0);
    }),
  );
}

test(
  "Eine echte 0-Byte-Datei mit Namen wird weiterhin validiert und abgelehnt",
  withMockedNetwork(async (upstreamCalls) => {
    const response = await handler(
      browserRequest([
        { name: "sf_angebot_datei", filename: "leer.pdf", type: "application/pdf" },
        TURNSTILE_PART,
        { name: "queueType", value: "quotation" },
      ]),
    );

    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /kein gültiges PDF, JPEG oder PNG/);
    assert.equal(upstreamCalls.length, 0);
  }),
);

// ---------------------------------------------------------------------------
// PDF-Filter "aktive Inhalte" (Sekur-Review 29.09.2026, Stufe 1)
//
// Regel: Abgelehnt wird nur der PDF-Name /JavaScript (case-sensitiv, grenzzeichen-bewusst,
// #xx-Escapes aufgeloest, gesamter Datei-Puffer). /OpenAction, /AA und /JS allein sind nur
// Ausloeser- bzw. Feldmarker und fuehrten auf echten Dokumenten ausschliesslich zu Fehlalarmen.
//
// Alle Testdateien sind synthetisch und werden hier im Code erzeugt. Keine echten
// Kundendokumente ins Repo: Es liegt auf GitHub, Kundendokumente enthalten personenbezogene Daten.
//
// Bekanntes Restrisiko, bewusst NICHT Teil dieses Fixes: JavaScript in komprimierten
// Objekt-Streams (/ObjStm, z.B. FlateDecode) sieht der Proxy nicht, weil er nicht dekomprimiert.
// Das adressiert erst Sekurs Stufe 2 (Backend-Malware-Scan mit Quarantaene im Hub).
// Ebenfalls bewusst ohne Block: /Launch (wurde auch vorher nicht erkannt, Stufe 2) und
// /EmbeddedFile (legitime ZUGFeRD-/XRechnung-Dokumente muessen durchgehen).
// ---------------------------------------------------------------------------

const ACTIVE_CONTENT_ERROR = 'Datei "dokument.pdf" enthält aktive Inhalte und wurde abgelehnt.';
const JS_PAYLOAD = "(app.alert(1))";

// Minimales, strukturell plausibles PDF. Die Einschuebe landen im Katalog bzw. auf der Seite.
function syntheticPdf({ catalog = "", page = "", objects = "" } = {}) {
  return (
    "%PDF-1.7\n" +
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${catalog}>>\nendobj\n` +
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n" +
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ${page}>>\nendobj\n` +
    objects +
    "trailer\n<< /Root 1 0 R >>\n%%EOF\n"
  );
}

// Deterministische Pseudo-Zufallsbytes (mulberry32), damit der Test reproduzierbar bleibt.
function seededBytes(length, seed) {
  const out = new Uint8Array(length);
  let state = seed >>> 0;
  for (let i = 0; i < length; i++) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out[i] = (t ^ (t >>> 14)) >>> 24;
  }
  return out;
}

function uploadPdf(content) {
  return handler(
    browserRequest([
      { name: "sf_angebot_datei", filename: "dokument.pdf", type: "application/pdf", content },
      TURNSTILE_PART,
      { name: "queueType", value: "quotation" },
      { name: "sf_email", value: "test@example.com" },
    ]),
  );
}

async function assertRejectedAsActiveContent(response, upstreamCalls) {
  assert.equal(response.status, 400, `Erwartet Ablehnung, erhalten: ${await response.clone().text()}`);
  // Fehlermeldung bleibt wortgleich (Frontend zeigt daneben den Mail-Ausweg documents@elevoniq.de).
  assert.deepEqual(await response.json(), { error: ACTIVE_CONTENT_ERROR, code: "PDF_ACTIVE_CONTENT" });
  assert.equal(upstreamCalls.length, 0, "Eine abgelehnte Datei darf nicht an den Hub gehen");
}

async function assertAccepted(response, upstreamCalls) {
  assert.equal(response.status, 201, `Erwartet Weiterleitung an den Hub, erhalten: ${await response.clone().text()}`);
  assert.equal(upstreamCalls.length, 1);
  assert.deepEqual(upstreamCalls[0].body.getAll("files").map((f) => f.name), ["dokument.pdf"]);
}

// --- Muss abgelehnt werden --------------------------------------------------

test(
  "PDF-Filter: naive Angriffsvariante mit Leerzeichen am Dateianfang wird abgelehnt",
  withMockedNetwork(async (upstreamCalls) => {
    const pdf = syntheticPdf({ catalog: `/OpenAction << /S /JavaScript /JS ${JS_PAYLOAD} >> ` });
    assert.ok(pdf.indexOf("/JavaScript") < 200, "Payload liegt direkt am Dateianfang");
    await assertRejectedAsActiveContent(await uploadPdf(pdf), upstreamCalls);
  }),
);

test(
  "PDF-Filter: kompakte gueltige Syntax ohne Leerzeichen wird abgelehnt",
  withMockedNetwork(async (upstreamCalls) => {
    const pdf = syntheticPdf({ catalog: `/OpenAction<</S/JavaScript/JS${JS_PAYLOAD}>>` });
    await assertRejectedAsActiveContent(await uploadPdf(pdf), upstreamCalls);
  }),
);

for (const escapedName of ["/Java#53cript", "/#4a#61#76#61#53#63#72#69#70#74"]) {
  test(
    `PDF-Filter: Hex-Escape im Namen (${escapedName}) wird aufgeloest und abgelehnt`,
    withMockedNetwork(async (upstreamCalls) => {
      const pdf = syntheticPdf({ catalog: `/OpenAction<</S${escapedName}/JS${JS_PAYLOAD}>>` });
      await assertRejectedAsActiveContent(await uploadPdf(pdf), upstreamCalls);
    }),
  );
}

test(
  "PDF-Filter: Payload hinter Byte 65.536 (inkrementelles Update am Dateiende) wird abgelehnt",
  withMockedNetwork(async (upstreamCalls) => {
    const filler = "0 0 m 595 842 l S\n".repeat(4000); // 72.000 Byte Seiteninhalt
    const pdf =
      syntheticPdf({ objects: `4 0 obj\n<< /Length ${filler.length} >>\nstream\n${filler}endstream\nendobj\n` }) +
      // Angehaengtes Update: neuer Katalog mit Ausloeser und JavaScript-Aktion, beides hinter 64 KB.
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R /OpenAction 5 0 R >>\nendobj\n" +
      `5 0 obj\n<< /S /JavaScript /JS ${JS_PAYLOAD} >>\nendobj\n` +
      "trailer\n<< /Root 1 0 R >>\n%%EOF\n";
    assert.ok(pdf.indexOf("/OpenAction") > 65536, "Ausloeser liegt hinter dem alten 64-KB-Fenster");
    assert.ok(pdf.indexOf("/JavaScript") > 65536, "Payload liegt hinter dem alten 64-KB-Fenster");
    await assertRejectedAsActiveContent(await uploadPdf(pdf), upstreamCalls);
  }),
);

test(
  "PDF-Filter: kompakte /AA-Seiten-Trigger-Variante wird abgelehnt",
  withMockedNetwork(async (upstreamCalls) => {
    const pdf = syntheticPdf({ page: `/AA<</O<</S/JavaScript/JS${JS_PAYLOAD}>>>>` });
    await assertRejectedAsActiveContent(await uploadPdf(pdf), upstreamCalls);
  }),
);

test(
  "PDF-Filter: dokumentweites Skript im /Names-Baum wird abgelehnt",
  withMockedNetwork(async (upstreamCalls) => {
    const pdf = syntheticPdf({
      catalog: "/Names<</JavaScript<</Names[(init)6 0 R]>>>>",
      objects: `6 0 obj\n<</S/JavaScript/JS${JS_PAYLOAD}>>\nendobj\n`,
    });
    await assertRejectedAsActiveContent(await uploadPdf(pdf), upstreamCalls);
  }),
);

// Ein PDF-Name endet an PDF-Whitespace, an einem Delimiter oder am Dateiende (ISO 32000-1, 7.2.2).
const NAME_TERMINATORS = [" ", "\n", "\r", "\t", "\f", "\0", "/", "[", "]", "<", ">", "(", ")", "{", "}", "%"];
for (const terminator of NAME_TERMINATORS) {
  test(
    `PDF-Filter: /JavaScript gefolgt von ${JSON.stringify(terminator)} wird abgelehnt`,
    withMockedNetwork(async (upstreamCalls) => {
      const pdf = `%PDF-1.7\n5 0 obj\n<</S/JavaScript${terminator}/JS${JS_PAYLOAD}>>\nendobj\n%%EOF\n`;
      await assertRejectedAsActiveContent(await uploadPdf(pdf), upstreamCalls);
    }),
  );
}

test(
  "PDF-Filter: /JavaScript direkt am Dateiende wird abgelehnt",
  withMockedNetwork(async (upstreamCalls) => {
    await assertRejectedAsActiveContent(await uploadPdf("%PDF-1.7\n5 0 obj\n<</S/JavaScript"), upstreamCalls);
  }),
);

// --- Muss durchgehen ---------------------------------------------------------

test(
  "PDF-Filter: legitimes /OpenAction [3 0 R /XYZ ...] (Word/Scanner-typisch) geht durch",
  withMockedNetwork(async (upstreamCalls) => {
    const pdf = syntheticPdf({ catalog: "/OpenAction [3 0 R /XYZ null null 0] " });
    await assertAccepted(await uploadPdf(pdf), upstreamCalls);
  }),
);

test(
  "PDF-Filter: legitime GoTo-Aktion (per /OpenAction und /AA ausgeloest) geht durch",
  withMockedNetwork(async (upstreamCalls) => {
    const pdf = syntheticPdf({
      catalog: "/OpenAction << /S /GoTo /D [3 0 R /Fit] >> ",
      page: "/AA << /O << /S /GoTo /D [3 0 R /FitH 842] >> >> ",
    });
    await assertAccepted(await uploadPdf(pdf), upstreamCalls);
  }),
);

test(
  "PDF-Filter: zufaellige /JS-, /AA- und /OpenAction-Bytes in Binaerdaten loesen nicht aus",
  withMockedNetwork(async (upstreamCalls) => {
    // Typischer Fehlalarm des alten Filters: Marker-Bytefolgen mitten in Bild- oder Streamdaten.
    const noise = Buffer.from(seededBytes(32 * 1024, 7));
    const markers = Buffer.from("/JS /AA /OpenAction /js\n/aa\t", "latin1");
    const streamData = Buffer.concat([noise.subarray(0, 1024), markers, noise.subarray(1024)]).toString("latin1");
    const pdf = syntheticPdf({
      page: "/Contents 4 0 R ",
      objects: `4 0 obj\n<< /Length ${streamData.length} /Filter /FlateDecode >>\nstream\n${streamData}\nendstream\nendobj\n`,
    });
    await assertAccepted(await uploadPdf(pdf), upstreamCalls);
  }),
);

test(
  "PDF-Filter: knapp 4 MB Zufallsbytes mit %PDF-Header (fester Seed) gehen durch",
  withMockedNetwork(async (upstreamCalls) => {
    const size = 4_000_000; // Backend-Grenze je Datei, genau an der Grenze
    const pdf = seededBytes(size, 20260929);
    pdf.set(Buffer.from("%PDF-1.7\n", "latin1"), 0);
    await assertAccepted(await uploadPdf(pdf), upstreamCalls);
    assert.equal(upstreamCalls[0].body.getAll("files")[0].size, size, "Datei geht unveraendert an den Hub");
  }),
);

test(
  "PDF-Filter: ZUGFeRD-/XRechnung-PDF mit /EmbeddedFile geht durch",
  withMockedNetwork(async (upstreamCalls) => {
    const xml = '<?xml version="1.0" encoding="UTF-8"?><rsm:CrossIndustryInvoice/>';
    const pdf = syntheticPdf({
      catalog: "/Names << /EmbeddedFiles << /Names [(factur-x.xml) 7 0 R] >> >> /AF [7 0 R] ",
      objects:
        "7 0 obj\n<< /Type /Filespec /F (factur-x.xml) /UF (factur-x.xml) /EF << /F 8 0 R >> /AFRelationship /Alternative >>\nendobj\n" +
        `8 0 obj\n<< /Type /EmbeddedFile /Subtype /text#2Fxml /Length ${xml.length} >>\nstream\n${xml}\nendstream\nendobj\n`,
    });
    await assertAccepted(await uploadPdf(pdf), upstreamCalls);
  }),
);

// PDF-Namen sind case-sensitiv (ISO 32000-1, 7.3.5): Diese Namen sind keine JavaScript-Aktion.
for (const otherName of ["/JavaScripts", "/JavaScrip", "/javascript", "/JAVASCRIPT"]) {
  test(
    `PDF-Filter: anderer PDF-Name ${otherName} loest nicht aus`,
    withMockedNetwork(async (upstreamCalls) => {
      const pdf = syntheticPdf({ catalog: `/Metadata << /Label ${otherName} >> ` });
      await assertAccepted(await uploadPdf(pdf), upstreamCalls);
    }),
  );
}


// ---- x-upload-email (hub-backend verlangt den Header, 10.12.2026) ----

const pdfFile = { name: "sf_pruefbericht_datei", filename: "a.pdf", type: "application/pdf", content: PDF_BYTES };
const prParts = (extra) => [TURNSTILE_PART, { name: "queueType", value: "assessment-report" }, pdfFile, ...extra];

test("x-upload-email: E-Mail aus dem Formular geht als Header und in userInfo.email an den Hub", withMockedNetwork(async (calls) => {
  const r = await handler(browserRequest(prParts([{ name: "sf_email", value: "  kunde@example.com " }])));
  assert.equal(r.status, 201, await r.clone().text());
  assert.equal(calls[0].headers.get("x-upload-email"), "kunde@example.com");
  assert.equal(calls[0].headers.get("x-api-key"), "dummy-hub-key-for-tests");
  assert.equal(JSON.parse(calls[0].body.get("userInfo")).email, "kunde@example.com");
}));

test("x-upload-email: Frequenzumrichter mit eigenem userInfo", withMockedNetwork(async (calls) => {
  const r = await handler(browserRequest([TURNSTILE_PART, { name: "queueType", value: "other-documents" },
    { name: "userInfo", value: JSON.stringify({ name: "Test", email: "fu@example.com", company: "X" }) }]));
  assert.equal(r.status, 201, await r.clone().text());
  assert.equal(calls[0].headers.get("x-upload-email"), "fu@example.com");
  assert.equal(JSON.parse(calls[0].body.get("userInfo")).company, "X");
}));

test("x-upload-email: Formularfeld 'email' ueberschreibt die gepruefte Adresse nicht", withMockedNetwork(async (calls) => {
  const r = await handler(browserRequest(prParts([{ name: "email", value: " a@example.com" }])));
  assert.equal(r.status, 201, await r.clone().text());
  assert.equal(JSON.parse(calls[0].body.get("userInfo")).email, "a@example.com");
}));

test("x-upload-email: fehlende oder ungueltige E-Mail wird abgelehnt, ohne Hub-Aufruf", withMockedNetwork(async (calls) => {
  for (const bad of [null, "", "kein-at", "a@b", "a b@example.com", "x@example.com\r\nx-api-key: y", "müller@example.com"]) {
    const parts = bad === null ? prParts([]) : prParts([{ name: "sf_email", value: bad }]);
    const r = await handler(browserRequest(parts));
    assert.equal(r.status, 400, `fuer ${JSON.stringify(bad)}`);
  }
  const r = await handler(browserRequest([TURNSTILE_PART, { name: "queueType", value: "other-documents" }, { name: "userInfo", value: "kein json" }]));
  assert.equal(r.status, 400);
  assert.equal(calls.length, 0);
}));

test("x-upload-email: Client-Header x-upload-email wird ignoriert", withMockedNetwork(async (calls) => {
  const req = browserRequest(prParts([{ name: "sf_email", value: "echt@example.com" }]));
  const h = { ...Object.fromEntries(req.headers), "x-upload-email": "fremd@example.com" };
  const r = await handler(new Request(req.url, { method: "POST", headers: h, body: await req.arrayBuffer() }));
  assert.equal(r.status, 201);
  assert.equal(calls[0].headers.get("x-upload-email"), "echt@example.com");
}));

// ---- Frequenzumrichter (other-documents): nur unverbindliche Anfragen (Hotfix 10.12.2026) ----

test("other-documents: manipulierte Bestellfelder werden entfernt, verbindlicheBeauftragung=false", withMockedNetwork(async (calls) => {
  const manipulated = {
    email: "kunde@example.com", leistung: "vor-ort-check", sf_beauftragung: "ja", Beauftragung: "verbindlich",
    sf_agb: "on", widerrufsverzicht: "on", sf_widerruf: "on", sf_rechnungsanschrift: "X", sf_auftraggeber: "Y",
    sf_anlagenstandort: "Z", bestellung: "ja", verbindlicheBeauftragung: true, sf_hersteller: "Yaskawa",
  };
  const r = await handler(browserRequest([TURNSTILE_PART, { name: "queueType", value: "other-documents" },
    { name: "userInfo", value: JSON.stringify(manipulated) }, { name: "sf_beauftragung", value: "ja" }]));
  assert.equal(r.status, 201, await r.clone().text());
  const info = JSON.parse(calls[0].body.get("userInfo"));
  for (const k of ["sf_beauftragung", "Beauftragung", "sf_agb", "widerrufsverzicht", "sf_widerruf", "sf_rechnungsanschrift", "sf_auftraggeber", "sf_anlagenstandort", "bestellung"]) {
    assert.ok(!(k in info), k);
  }
  assert.equal(info.verbindlicheBeauftragung, false);
  assert.equal(info.anfrageart, "unverbindliche Anfrage");
  assert.equal(info.leistung, "vor-ort-check", "Anliegen bleibt als Anfrage erhalten");
  assert.equal(info.sf_hersteller, "Yaskawa");
  assert.equal(info.email, "kunde@example.com");
}));

test("other-documents ohne userInfo: Formularfelder werden ebenso bereinigt", withMockedNetwork(async (calls) => {
  const r = await handler(browserRequest([TURNSTILE_PART, { name: "queueType", value: "other-documents" },
    { name: "sf_email", value: "kunde@example.com" }, { name: "sf_beauftragung", value: "ja" }, { name: "sf_agb", value: "on" }]));
  assert.equal(r.status, 201, await r.clone().text());
  const info = JSON.parse(calls[0].body.get("userInfo"));
  assert.ok(!("sf_beauftragung" in info) && !("sf_agb" in info));
  assert.equal(info.verbindlicheBeauftragung, false);
}));

test("andere Queues bleiben unverändert (Prüfbericht-Check)", withMockedNetwork(async (calls) => {
  const r = await handler(browserRequest([TURNSTILE_PART, { name: "queueType", value: "assessment-report" },
    { name: "sf_pruefbericht_datei", filename: "a.pdf", type: "application/pdf", content: PDF_BYTES },
    { name: "sf_email", value: "kunde@example.com" }, { name: "sf_agb", value: "on" }, { name: "widerrufsverzicht", value: "on" }]));
  assert.equal(r.status, 201, await r.clone().text());
  const info = JSON.parse(calls[0].body.get("userInfo"));
  assert.equal(info.sf_agb, "on");
  assert.equal(info.widerrufsverzicht, "on");
  assert.ok(!("verbindlicheBeauftragung" in info));
}));

// ---- Bestellschalter FU_ORDERS_ENABLED (Frequenzumrichter) ----

const completeOrder = () => ({
  email: "kunde@example.com", leistung: "vor-ort-check", sf_beauftragung: "ja", sf_agb: "on", widerrufsverzicht: "on",
  sf_vorname: "Erika", sf_nachname: "Test", sf_auftraggeber: "WEG Musterstrasse 1", sf_rechnungsanschrift: "Musterstrasse 1, Berlin",
  sf_anlagenstandort: "Musterstrasse 1, Berlin",
});
async function sendFu(info) {
  return handler(browserRequest([TURNSTILE_PART, { name: "queueType", value: "other-documents" }, { name: "userInfo", value: JSON.stringify(info) }]));
}
async function withOrders(value, run) {
  const prev = process.env.FU_ORDERS_ENABLED;
  if (value === undefined) delete process.env.FU_ORDERS_ENABLED; else process.env.FU_ORDERS_ENABLED = value;
  try { await run(); } finally { if (prev === undefined) delete process.env.FU_ORDERS_ENABLED; else process.env.FU_ORDERS_ENABLED = prev; }
}

test("Bestellschalter aus (Standard): vollständige Bestellung wird trotzdem unverbindlich", withMockedNetwork(async (calls) => {
  for (const v of [undefined, "false", "1", "TRUE"]) {
    await withOrders(v, async () => {
      const r = await sendFu(completeOrder());
      assert.equal(r.status, 201);
    });
  }
  for (const c of calls) {
    const info = JSON.parse(c.body.get("userInfo"));
    assert.equal(info.verbindlicheBeauftragung, false);
    assert.ok(!("sf_beauftragung" in info) && !("sf_rechnungsanschrift" in info));
  }
}));

test("Bestellschalter an: nur vollständige Bestellung wird verbindlich", withMockedNetwork(async (calls) => {
  await withOrders("true", async () => {
    await sendFu(completeOrder());
    const incomplete = completeOrder(); delete incomplete.sf_rechnungsanschrift;
    await sendFu(incomplete);
    const noConsent = completeOrder(); noConsent.sf_beauftragung = "nein";
    await sendFu(noConsent);
    const freeService = completeOrder(); freeService.leistung = "express-angebot";
    await sendFu(freeService);
    const noSite = completeOrder(); delete noSite.sf_anlagenstandort;
    await sendFu(noSite);
    const checkNoSite = completeOrder(); checkNoSite.leistung = "angebot-gegenpruefen"; delete checkNoSite.sf_anlagenstandort;
    await sendFu(checkNoSite);
  });
  const results = calls.map((c) => JSON.parse(c.body.get("userInfo")).verbindlicheBeauftragung);
  assert.deepEqual(results, [true, false, false, false, false, true]);
  const first = JSON.parse(calls[0].body.get("userInfo"));
  assert.equal(first.anfrageart, "verbindliche Beauftragung");
  assert.equal(first.sf_rechnungsanschrift, "Musterstrasse 1, Berlin");
}));

// --- Fehlerbehandlung (Fehlercodes, Backend-Antworten, Bilder) ---------------------------------

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

function pbRequest(file, extraHeaders) {
  return browserRequest([
    { name: "sf_pruefbericht_datei", ...file },
    { name: "sf_email", value: "max@example.com" },
    TURNSTILE_PART,
    { name: "queueType", value: "assessment-report" },
  ], extraHeaders);
}

async function captureConsole(run) {
  const lines = [];
  const orig = { error: console.error, warn: console.warn };
  console.error = (...a) => lines.push(a.join(" "));
  console.warn = (...a) => lines.push(a.join(" "));
  try { await run(); } finally { Object.assign(console, orig); }
  return lines.join("\n");
}

for (const [label, content, filename, type] of [
  ["JPG", JPEG_BYTES, "typenschild.jpg", "image/jpeg"],
  ["PNG", PNG_BYTES, "typenschild.png", "image/png"],
]) {
  test(`Bild (${label}) wird mit PDF_REQUIRED abgelehnt und nicht an das Backend geschickt`, withMockedNetwork(async (calls) => {
    const response = await handler(pbRequest({ filename, type, content }));
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.code, "PDF_REQUIRED");
    assert.match(body.error, /als PDF/);
    assert.equal(calls.length, 0);
  }));
}

test("Erfolg: Browser erhält nur { ok: true }, nicht die Backend-Antwort", withMockedNetwork(async () => {
  const response = await handler(pbRequest({ filename: "bericht.pdf", type: "application/pdf", content: PDF_BYTES }));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true, pendingVerification: false });
}, () => new Response(JSON.stringify({ id: "intern-123", storagePath: "/srv/hub/tenant-7/x.pdf" }), { status: 201 })));

test("Backend PDF_REQUIRED: eigener Code, kein Backend-Text, sicheres Log ohne E-Mail", withMockedNetwork(async () => {
  let response;
  const log = await captureConsole(async () => {
    response = await handler(pbRequest({ filename: "bericht.pdf", type: "application/pdf", content: PDF_BYTES }));
  });
  assert.equal(response.status, 400);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), { error: "Bitte laden Sie Ihre Unterlagen als PDF hoch.", code: "PDF_REQUIRED" });
  assert.doesNotMatch(text, /Documents must be PDF|stack|tenant/i);
  assert.match(log, /PDF_REQUIRED/);
  assert.match(log, /assessment-report/);
  assert.doesNotMatch(log, /max@example\.com|bericht\.pdf|dummy-hub-key/);
}, () => new Response(JSON.stringify({ errorCode: "PDF_REQUIRED", message: "Documents must be PDF files.", stack: "at tenant-7" }), { status: 400 })));

for (const [label, status, body, expectedStatus, expectedCode] of [
  ["unbekannter Code", 400, JSON.stringify({ errorCode: "SOME_INTERNAL_RULE", message: "db constraint x" }), 502, "UPSTREAM_REJECTED"],
  ["Serverfehler", 500, "<html>Internal Server Error at /srv/app.js:12</html>", 502, "UPSTREAM_UNAVAILABLE"],
  ["zu groß ohne Code", 413, "", 413, "FILE_TOO_LARGE"],
  ["Rate-Limit ohne Code", 429, "", 429, "RATE_LIMIT"],
  ["DOCUMENT_TOO_LARGE", 413, JSON.stringify({ errorCode: "DOCUMENT_TOO_LARGE", status: 413, message: "File too large" }), 413, "FILE_TOO_LARGE"],
  ["UPLOAD_LIMIT_EXCEEDED", 400, JSON.stringify({ errorCode: "UPLOAD_LIMIT_EXCEEDED", status: 400 }), 400, "TOO_MANY_FILES"],
  ["UPLOAD_RATE_LIMIT_EXCEEDED", 429, JSON.stringify({ errorCode: "UPLOAD_RATE_LIMIT_EXCEEDED", status: 429 }), 429, "RATE_LIMIT"],
  ["DAILY_ANALYSIS_LIMIT", 429, JSON.stringify({ errorCode: "DAILY_ANALYSIS_LIMIT", status: 429 }), 429, "RATE_LIMIT_DAY"],
  ["PENDING_CONFIRMATION_LIMIT", 429, JSON.stringify({ errorCode: "PENDING_CONFIRMATION_LIMIT", status: 429 }), 429, "PENDING_CONFIRMATION_LIMIT"],
  ["UPLOAD_BLOCKED", 429, JSON.stringify({ errorCode: "UPLOAD_BLOCKED", status: 429, errorData: { supportEmail: "x@y.z" } }), 429, "UPLOAD_BLOCKED"],
  ["UPLOAD_INFECTED", 422, JSON.stringify({ errorCode: "UPLOAD_INFECTED", status: 422, errorData: { fileName: "bericht.pdf" } }), 422, "UPLOAD_INFECTED"],
  ["VIRUS_SCAN_UNAVAILABLE", 503, JSON.stringify({ errorCode: "VIRUS_SCAN_UNAVAILABLE", status: 503 }), 503, "VIRUS_SCAN_UNAVAILABLE"],
  ["IDEMPOTENCY_CONFLICT", 400, JSON.stringify({ errorCode: "IDEMPOTENCY_CONFLICT", status: 400 }), 409, "IDEMPOTENCY_CONFLICT"],
  ["CLIENT_IP_REQUIRED (unser Fehler)", 400, JSON.stringify({ errorCode: "CLIENT_IP_REQUIRED", status: 400 }), 500, "SERVER_CONFIG"],
  ["UPLOAD_IN_PROGRESS", 400, JSON.stringify({ errorCode: "UPLOAD_IN_PROGRESS", status: 400 }), 409, "UPLOAD_IN_PROGRESS"],
  ["CUSTOMER_EMAIL_REQUIRED", 400, JSON.stringify({ errorCode: "CUSTOMER_EMAIL_REQUIRED", status: 400 }), 400, "EMAIL_INVALID"],
  ["UPLOAD_IDENTITY_MISMATCH (unser Fehler)", 403, JSON.stringify({ errorCode: "UPLOAD_IDENTITY_MISMATCH", status: 403, errorClass: "Forbidden" }), 500, "SERVER_CONFIG"],
  ["Code \"?\" mit 422", 422, JSON.stringify({ errorCode: "?", status: 422, message: "Unknown upload type" }), 502, "UPSTREAM_REJECTED"],
  ["401 falscher Schlüssel", 401, JSON.stringify({ errorCode: "?", status: 401, message: "Invalid upload service credential" }), 500, "SERVER_CONFIG"],
  ["Code mit Sonderzeichen", 400, JSON.stringify({ errorCode: "<script>x</script>" }), 502, "UPSTREAM_REJECTED"],
]) {
  test(`Backend-Fehler (${label}) wird auf ${expectedCode} abgebildet, ohne Backend-Text`, withMockedNetwork(async () => {
    let response;
    await captureConsole(async () => {
      response = await handler(pbRequest({ filename: "bericht.pdf", type: "application/pdf", content: PDF_BYTES }));
    });
    assert.equal(response.status, expectedStatus);
    const text = await response.text();
    const parsed = JSON.parse(text);
    assert.equal(parsed.code, expectedCode);
    assert.deepEqual(Object.keys(parsed).sort(), ["code", "error"]);
    assert.doesNotMatch(text, /SOME_INTERNAL_RULE|db constraint|srv|script|credential|Forbidden|Unknown upload/);
  }, () => new Response(body, { status })));
}

test("Alle Fehlerantworten tragen einen Code", withMockedNetwork(async () => {
  const response = await handler(browserRequest([
    { name: "sf_email", value: "kein-email" },
    { name: "sf_pruefbericht_datei", filename: "bericht.pdf", type: "application/pdf", content: PDF_BYTES },
    TURNSTILE_PART,
    { name: "queueType", value: "assessment-report" },
  ]));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "EMAIL_INVALID");
}));

test("Backend 401: Alarm im Log, ohne Schlüssel und ohne E-Mail", withMockedNetwork(async () => {
  const log = await captureConsole(async () => {
    await handler(pbRequest({ filename: "bericht.pdf", type: "application/pdf", content: PDF_BYTES }));
  });
  assert.match(log, /ALARM: HUB_API_KEY/);
  assert.doesNotMatch(log, /dummy-hub-key|max@example\.com/);
}, () => new Response(JSON.stringify({ errorCode: "?", status: 401, message: "Invalid upload service credential" }), { status: 401 })));

test("Datei über 4.000.000 Byte wird vor dem Backend abgelehnt", withMockedNetwork(async (calls) => {
  const big = new Uint8Array(4_000_001);
  big.set(PDF_BYTES);
  const response = await handler(pbRequest({ filename: "gross.pdf", type: "application/pdf", content: big }));
  assert.equal(response.status, 413);
  assert.equal((await response.json()).code, "FILE_TOO_LARGE");
  assert.equal(calls.length, 0);
}));

test("Herkunft: Referer elevoniq.de.example.com ohne gültigen Origin wird abgelehnt", withMockedNetwork(async (calls) => {
  const res = await handler(new Request("https://elevoniq.de/api/upload", {
    method: "POST",
    headers: { origin: "https://elevoniq.de.example.com", referer: "https://elevoniq.de.example.com/einzelleistungen/", "x-forwarded-for": "203.0.113.66" },
    body: "x",
  }));
  assert.equal(res.status, 403);
  assert.equal(calls.length, 0);
}));

test("Herkunft: www.elevoniq.de wird angenommen", withMockedNetwork(async () => {
  const req = browserRequest([
    { name: "sf_pruefbericht_datei", filename: "bericht.pdf", type: "application/pdf", content: PDF_BYTES },
    { name: "sf_email", value: "max@example.com" },
    TURNSTILE_PART,
    { name: "queueType", value: "assessment-report" },
  ]);
  const www = new Request(req, { headers: new Headers([...req.headers].map(([k, v]) => [k, k === "origin" ? "https://www.elevoniq.de" : v])) });
  assert.equal((await handler(www)).status, 201);
}));

// ---- Prüfbericht-Check: kostenpflichtige Anliegen vorübergehend unverbindlich (PB_ORDERS_ENABLED) ----

const pbOrder = (extra = {}) => [TURNSTILE_PART, { name: "queueType", value: "assessment-report" },
  { name: "sf_pruefbericht_datei", filename: "a.pdf", type: "application/pdf", content: PDF_BYTES },
  { name: "sf_email", value: "kunde@example.com" }, { name: "sf_besteller_typ", value: "unternehmer" },
  { name: "sf_agb", value: "on" }, { name: "widerrufsverzicht", value: "on" },
  ...Object.entries(extra).map(([name, value]) => ({ name, value })),
  // "Angebot prüfen" braucht seit 17.12.2026 zusätzlich das Reparaturangebot (quotation-coverage)
  ...(extra.sf_anliegen === "angebot_pruefen" ? [{ name: "sf_angebot_datei", filename: "angebot.pdf", type: "application/pdf", content: PDF_BYTES }] : [])];
async function withPbOrders(value, run) {
  const prev = process.env.PB_ORDERS_ENABLED;
  if (value === undefined) delete process.env.PB_ORDERS_ENABLED; else process.env.PB_ORDERS_ENABLED = value;
  try { await run(); } finally { if (prev === undefined) delete process.env.PB_ORDERS_ENABLED; else process.env.PB_ORDERS_ENABLED = prev; }
}

test("Prüfbericht-Check, Schalter aus: 148-€- und 249-€-Anliegen werden unverbindlich, Bestellfelder entfernt", withMockedNetwork(async (calls) => {
  for (const v of [undefined, "false", "1"]) {
    await withPbOrders(v, async () => {
      for (const anliegen of ["angebot_pruefen", "angebote_einholen"]) {
        const r = await handler(browserRequest(pbOrder({ sf_anliegen: anliegen })));
        assert.equal(r.status, 201, await r.clone().text());
      }
    });
  }
  for (const c of calls) {
    const info = JSON.parse(c.body.get("userInfo"));
    assert.equal(info.verbindlicheBeauftragung, false);
    assert.equal(info.anfrageart, "unverbindliche Anfrage");
    assert.ok(!("sf_agb" in info) && !("widerrufsverzicht" in info));
    assert.ok(["angebot_pruefen", "angebote_einholen"].includes(info.sf_anliegen));
  }
}));

test("Prüfbericht-Check, Schalter an: nur vollständige Beauftragung wird verbindlich; kostenlose Auswertung unverändert", withMockedNetwork(async (calls) => {
  await withPbOrders("true", async () => {
    await handler(browserRequest(pbOrder({ sf_anliegen: "angebot_pruefen" })));
    const incomplete = pbOrder({ sf_anliegen: "angebote_einholen" }).filter((p) => p.name !== "widerrufsverzicht");
    await handler(browserRequest(incomplete));
    const consumer = pbOrder({ sf_anliegen: "angebot_pruefen" }).map((p) => p.name === "sf_besteller_typ" ? { ...p, value: "verbraucher" } : p);
    await handler(browserRequest(consumer));
    await handler(browserRequest(pbOrder({ sf_anliegen: "einordnen" })));
  });
  const infos = calls.map((c) => JSON.parse(c.body.get("userInfo")));
  assert.deepEqual(infos.slice(0, 3).map((i) => i.verbindlicheBeauftragung), [true, false, false]);
  assert.equal(infos[0].anfrageart, "verbindliche Beauftragung");
  assert.ok(!("verbindlicheBeauftragung" in infos[3]));
  assert.equal(infos[3].sf_agb, "on");
}));


// ── Backend-Handoff 17.12.2026: IP, Idempotency-Key, Antwortauswertung ──────
const PB_FILE = { filename: "bericht.pdf", type: "application/pdf", content: PDF_BYTES };

test("Handoff: x-upload-client-ip, x-upload-email und Idempotency-Key gehen ans Backend, Schlüssel nicht in der Antwort", withMockedNetwork(async (calls) => {
  const response = await handler(pbRequest(PB_FILE, { "idempotency-key": "6f1c2a7e-9b3d-4c55-8a10-1f2e3d4c5b6a" }));
  assert.equal(response.status, 201);
  assert.equal(calls.length, 1);
  const h = calls[0].headers;
  assert.equal(h.get("x-upload-client-ip"), "203.0.113.10");
  assert.equal(h.get("x-upload-email"), "max@example.com");
  assert.equal(h.get("idempotency-key"), "6f1c2a7e-9b3d-4c55-8a10-1f2e3d4c5b6a");
  assert.equal(h.get("x-api-key"), "dummy-hub-key-for-tests");
  assert.doesNotMatch(await response.text(), /dummy-hub-key|203\.0\.113/);
}));

test("Handoff: ohne oder mit ungültigem Idempotency-Key wird der Upload trotzdem weitergeleitet, aber ohne Header", withMockedNetwork(async (calls) => {
  for (const key of [undefined, "kurz", "a".repeat(201), "abc def ghi", "x\u00e4\u00f6\u00fc12345"]) {
    await captureConsole(async () => {
      const res = await handler(pbRequest(PB_FILE, key === undefined ? {} : { "idempotency-key": key }));
      assert.equal(res.status, 201, String(key));
    });
  }
  assert.equal(calls.length, 5);
  for (const c of calls) assert.equal(c.headers.get("idempotency-key"), null);
}));

test("Handoff: unplausible IP aus x-forwarded-for wird abgelehnt, kein Backend-Aufruf", withMockedNetwork(async (calls) => {
  for (const ip of ["", "unknown", "203.0.113.999", "<script>", "1.2.3"]) {
    const req = pbRequest(PB_FILE, { "x-forwarded-for": ip });
    const res = await handler(req);
    assert.equal(res.status, 400, ip);
  }
  assert.equal(calls.length, 0);
}));

test("Handoff: IPv6 und mehrere x-forwarded-for-Einträge (erster zählt)", withMockedNetwork(async (calls) => {
  await handler(pbRequest(PB_FILE, { "x-forwarded-for": "2001:db8::1" }));
  await handler(pbRequest(PB_FILE, { "x-forwarded-for": "198.51.100.7, 10.0.0.1" }));
  assert.equal(calls[0].headers.get("x-upload-client-ip"), "2001:db8::1");
  assert.equal(calls[1].headers.get("x-upload-client-ip"), "198.51.100.7");
}));

test("Handoff: pending_verification wird an den Browser gemeldet, ohne Backend-Daten", withMockedNetwork(async () => {
  const response = await handler(pbRequest(PB_FILE));
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), { ok: true, pendingVerification: true });
  assert.doesNotMatch(text, /azure|gs:\/\/|landingPageDocId|bericht\.pdf/);
}, () => new Response(JSON.stringify({ message: "accepted", status: "pending_verification", files: [{ originalName: "bericht.pdf", status: "pending_verification", azureBlobPath: "x" }] }), { status: 200 })));

test("Handoff: pending_verification nur auf Dateiebene wird ebenfalls erkannt", withMockedNetwork(async () => {
  const response = await handler(pbRequest(PB_FILE));
  assert.deepEqual(await response.json(), { ok: true, pendingVerification: true });
}, () => new Response(JSON.stringify({ documents: [{ originalName: "bericht.pdf", status: "pending_verification" }] }), { status: 200 })));

test("Handoff: Teilfehler in HTTP 200 wird nicht als Erfolg gemeldet (UPLOAD_PARTIAL)", withMockedNetwork(async () => {
  let response;
  const log = await captureConsole(async () => { response = await handler(pbRequest(PB_FILE)); });
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.equal(body.code, "UPLOAD_PARTIAL");
  assert.match(log, /accepted":1,"failed":1/);
  assert.doesNotMatch(log, /max@example|bericht\.pdf|second\.pdf/);
}, () => new Response(JSON.stringify({ documents: [
  { originalName: "bericht.pdf", landingPageDocId: "u1", status: "pending" },
  { originalName: "second.pdf", status: "failed", error: "Upload could not be recorded; retry with the same Idempotency-Key." },
] }), { status: 200 })));

test("Handoff: alle Dateien fehlgeschlagen in HTTP 200 → UPSTREAM_REJECTED", withMockedNetwork(async () => {
  let response;
  await captureConsole(async () => { response = await handler(pbRequest(PB_FILE)); });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, "UPSTREAM_REJECTED");
}, () => new Response(JSON.stringify({ documents: [{ originalName: "bericht.pdf", status: "failed" }] }), { status: 200 })));

test("Handoff: 503 VIRUS_SCAN_UNAVAILABLE und 429 UPLOAD_BLOCKED geben Retry-After weiter", withMockedNetwork(async () => {
  let response;
  await captureConsole(async () => { response = await handler(pbRequest(PB_FILE)); });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Retry-After"), "120");
  assert.equal((await response.json()).code, "VIRUS_SCAN_UNAVAILABLE");
}, () => new Response(JSON.stringify({ errorCode: "VIRUS_SCAN_UNAVAILABLE" }), { status: 503, headers: { "Retry-After": "120" } })));

test("Handoff: Alarm im Log bei CLIENT_IP_REQUIRED, ohne IP und E-Mail", withMockedNetwork(async () => {
  let response;
  const log = await captureConsole(async () => { response = await handler(pbRequest(PB_FILE)); });
  assert.equal((await response.json()).code, "SERVER_CONFIG");
  assert.match(log, /ALARM: Backend-Vertrag verletzt/);
  assert.doesNotMatch(log, /203\.0\.113|max@example/);
}, () => new Response(JSON.stringify({ errorCode: "CLIENT_IP_REQUIRED", status: 400 }), { status: 400 })));

// ── upload-security-remediation (17.12.2026) ────────────────────────────────
test("Remediation: exakte pending_verification-Antwort aus der Backend-Doku wird erkannt", withMockedNetwork(async () => {
  const response = await handler(pbRequest(PB_FILE));
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), { ok: true, pendingVerification: true });
  assert.doesNotMatch(text, /pendingUploadId|expiresAt|Vertrag\.pdf|0b7e/);
}, () => new Response(JSON.stringify({
  status: "pending_verification",
  pendingUploadId: "0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b",
  expiresAt: "2026-12-18T12:00:00.000Z",
  reused: false,
  documents: [{ originalName: "Vertrag.pdf", status: "pending_verification" }],
}), { status: 200 })));

test("Remediation: UPLOAD_CONFIRMATION_EMAIL_FAILED → vorübergehend nicht erreichbar, Alarm im Log", withMockedNetwork(async () => {
  let response;
  const log = await captureConsole(async () => { response = await handler(pbRequest(PB_FILE)); });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, "UPSTREAM_UNAVAILABLE");
  assert.match(log, /ALARM: Backend-Vertrag verletzt.*UPLOAD_CONFIRMATION_EMAIL_FAILED/);
}, () => new Response(JSON.stringify({ errorCode: "UPLOAD_CONFIRMATION_EMAIL_FAILED", status: 500 }), { status: 500 })));

test("Remediation: userInfo über 16 KiB wird vor dem Backend abgelehnt", withMockedNetwork(async (calls) => {
  const res = await handler(browserRequest([
    { name: "sf_pruefbericht_datei", ...PB_FILE },
    { name: "sf_email", value: "max@example.com" },
    { name: "sf_nachricht", value: "x".repeat(17 * 1024) },
    TURNSTILE_PART,
    { name: "queueType", value: "assessment-report" },
  ]));
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
}));

test("Remediation: Backend-Aufruf hat ein Zeitlimit, Turnstile-Token geht nicht ins Backend", withMockedNetwork(async (calls) => {
  await handler(pbRequest(PB_FILE));
  assert.ok(calls.length === 1);
  const userInfo = JSON.parse(calls[0].body.get("userInfo"));
  assert.equal(userInfo["cf-turnstile-response"], undefined);
  assert.match(readFileSync(new URL("../api/upload.js", import.meta.url), "utf8"), /signal: upstreamTimeoutSignal\(\)/);
}));

// ── Prüfbericht-Check kostenlos → KI-Analyse (Entscheidung Ludwig, 17.12.2026) ──
function pbWithAnliegen(anliegen) {
  const parts = [
    { name: "sf_pruefbericht_datei", ...PB_FILE },
    { name: "sf_email", value: "max@example.com" },
    { name: "sf_vorname", value: "Max" },
    { name: "sf_nachname", value: "Muster" },
    TURNSTILE_PART,
    { name: "queueType", value: "assessment-report" },
  ];
  if (anliegen !== undefined) parts.push({ name: "sf_anliegen", value: anliegen });
  return browserRequest(parts);
}

test("PB kostenlos (einordnen) geht an die KI-Analyse-Route mit fullName und language", withMockedNetwork(async (calls) => {
  const res = await handler(pbWithAnliegen("einordnen"));
  assert.equal(res.status, 201);
  assert.equal(calls[0].url, AI_PB_URL);
  const info = JSON.parse(calls[0].body.get("userInfo"));
  assert.equal(info.email, "max@example.com");
  assert.equal(info.fullName, "Max Muster");
  assert.equal(info.language, "de");
  assert.equal(calls[0].body.get("schemaVersion"), null, "Standard-Schema des Backends");
  assert.equal(calls[0].headers.get("x-upload-client-ip"), "203.0.113.10");
}));

test("PB ohne Anliegen-Feld gilt als kostenlos → KI-Analyse-Route", withMockedNetwork(async (calls) => {
  await handler(pbWithAnliegen(undefined));
  assert.equal(calls[0].url, AI_PB_URL);
}));

test("PB Angebote einholen (249 €) bleibt im E-Mail-Review-Workflow", withMockedNetwork(async (calls) => {
  await handler(pbWithAnliegen("angebote_einholen"));
  assert.equal(calls[0].url, `${REVIEW_BASE}assessment-report`);
  assert.equal(calls[0].body.getAll("files").length, 1);
  assert.equal(JSON.parse(calls[0].body.get("userInfo")).language, undefined);
}));

test("Unbekanntes Anliegen fällt nicht auf die KI-Route", withMockedNetwork(async (calls) => {
  await handler(pbWithAnliegen("irgendwas"));
  assert.equal(calls[0].url, `${REVIEW_BASE}assessment-report`);
}));

test("KI-Route: Antwort documents[] mit pending_verification wird erkannt", withMockedNetwork(async () => {
  const res = await handler(pbWithAnliegen("einordnen"));
  assert.deepEqual(await res.json(), { ok: true, pendingVerification: true });
}, () => new Response(JSON.stringify({ message: "Upload received.", status: "pending_verification", pendingUploadId: "x", reused: false, documents: [{ originalName: "bericht.pdf", status: "pending_verification" }] }), { status: 200 })));

// ── Angebot prüfen (148 €) → KI-Abgleich quotation-coverage (Backend 17.12.2026) ──
const COVERAGE_URL = "https://hub-backend.elevoniq.de/api/v1/landing-page-document-analyses/upload/quotation-coverage";
function coverageRequest({ reports = 1, quotations = 1 } = {}) {
  const parts = [TURNSTILE_PART, { name: "queueType", value: "assessment-report" }];
  for (let i = 0; i < reports; i++) parts.push({ name: "sf_pruefbericht_datei", filename: `bericht${i}.pdf`, type: "application/pdf", content: PDF_BYTES });
  for (let i = 0; i < quotations; i++) parts.push({ name: "sf_angebot_datei", filename: `angebot${i}.pdf`, type: "application/pdf", content: PDF_BYTES });
  parts.push({ name: "sf_email", value: "max@example.com" }, { name: "sf_vorname", value: "Max" }, { name: "sf_anliegen", value: "angebot_pruefen" });
  return browserRequest(parts);
}

test("Angebot prüfen: genau ein Prüfbericht als assessmentReport und ein Angebot als quotation an quotation-coverage", withMockedNetwork(async (calls) => {
  const res = await handler(coverageRequest());
  assert.equal(res.status, 201, await res.clone().text());
  assert.equal(calls[0].url, COVERAGE_URL);
  const report = calls[0].body.getAll("assessmentReport");
  const quotation = calls[0].body.getAll("quotation");
  assert.equal(report.length, 1);
  assert.equal(quotation.length, 1);
  assert.equal(report[0].name, "bericht0.pdf");
  assert.equal(quotation[0].name, "angebot0.pdf");
  assert.equal(calls[0].body.getAll("files").length, 0, "kein files-Feld auf dieser Route");
  const info = JSON.parse(calls[0].body.get("userInfo"));
  assert.equal(info.email, "max@example.com");
  assert.equal(info.language, "de");
  assert.equal(info.sf_angebot_dateiname, "angebot0.pdf");
  assert.equal(calls[0].headers.get("x-upload-email"), "max@example.com");
}));

for (const [label, counts] of [["ohne Angebot", { quotations: 0 }], ["zwei Angebote", { quotations: 2 }], ["zwei Prüfberichte", { reports: 2 }], ["ohne Prüfbericht", { reports: 0 }]]) {
  test(`Angebot prüfen ${label}: COVERAGE_FILES, nichts geht an den Hub`, withMockedNetwork(async (calls) => {
    const res = await handler(coverageRequest(counts));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, "COVERAGE_FILES");
    assert.equal(calls.length, 0);
  }));
}

test("Prüfbericht-Queue: Angebotsdatei bei anderem Anliegen wird abgelehnt", withMockedNetwork(async (calls) => {
  const parts = [TURNSTILE_PART, { name: "queueType", value: "assessment-report" },
    { name: "sf_pruefbericht_datei", filename: "b.pdf", type: "application/pdf", content: PDF_BYTES },
    { name: "sf_angebot_datei", filename: "a.pdf", type: "application/pdf", content: PDF_BYTES },
    { name: "sf_email", value: "max@example.com" }, { name: "sf_anliegen", value: "einordnen" }];
  const res = await handler(browserRequest(parts));
  assert.equal((await res.json()).code, "FORM_INVALID");
  assert.equal(calls.length, 0);
}));
