import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { registerHooks } from "node:module";

// Unit-Tests fuer assets/js/upload-form.js (gemeinsame Upload-Fehlerbehandlung) und das
// Zusammenspiel mit api/upload.js. Kein Browser, kein Netz.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@vercel/kv") {
      return { url: "data:text/javascript,export const kv = { incr: async () => 1, expire: async () => 1, eval: async () => [] };", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const source = fs.readFileSync(new URL("../assets/js/upload-form.js", import.meta.url), "utf8");
const sandbox = {};
vm.runInNewContext(source, { window: sandbox, globalThis: sandbox });
const U = sandbox.EIQUpload;
const { UPLOAD_ERRORS } = await import("../api/_upload-errors.js");
const { default: handler } = await import("../api/upload.js");

const bytes = (...b) => new Uint8Array([...b, ...new Array(16).fill(0)]);

test("Dateiart wird an den ersten Bytes erkannt, nicht nur an der Endung", () => {
  assert.equal(U.sniff(bytes(0x25, 0x50, 0x44, 0x46), "x.jpg", "image/jpeg"), "pdf");
  assert.equal(U.sniff(bytes(0xff, 0xd8, 0xff, 0xe0), "typenschild.pdf", ""), "jpeg");
  assert.equal(U.sniff(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), "a.png", "image/png"), "png");
  const ftyp = (brand) => bytes(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, ...[...brand].map((c) => c.charCodeAt(0)));
  assert.equal(U.sniff(ftyp("heic"), "IMG_1.HEIC", "image/heic"), "heic");
  assert.equal(U.sniff(ftyp("isom"), "video.mp4", "video/mp4"), "unknown", "Videos sind keine Fotos");
  assert.equal(U.sniff(bytes(0x50, 0x4b, 0x03, 0x04), "vertrag.docx", ""), "office");
  assert.equal(U.sniff(bytes(0xd0, 0xcf, 0x11, 0xe0), "alt.doc", ""), "office");
  assert.equal(U.sniff(bytes(0x47, 0x49, 0x46, 0x38), "bild.gif", "image/gif"), "image");
  assert.equal(U.sniff(bytes(0x00, 0x01), "notiz.txt", "text/plain"), "unknown");
});

const item = (name, kind, size = 1000) => ({ file: { name, size }, kind });

test("Auswahl: Fehler werden vor dem Absenden erkannt, mit Dateiname und Lösung", () => {
  assert.equal(U.checkSelection([item("a.pdf", "pdf"), item("b.jpg", "jpeg")]), null);
  const office = U.checkSelection([item("Angebot.docx", "office")]);
  assert.equal(office.code, "FILE_TYPE_OFFICE");
  assert.match(office.message, /„Angebot\.docx“/);
  assert.match(office.fix, /als PDF/);
  assert.equal(U.checkSelection([item("leer.pdf", "empty", 0)]).code, "FILE_EMPTY");
  assert.equal(U.checkSelection([item("x.txt", "unknown")]).code, "FILE_TYPE");
  assert.equal(U.checkSelection(Array.from({ length: 6 }, (_, i) => item(`${i}.pdf`, "pdf"))).code, "TOO_MANY_FILES");
  const big = U.checkSelection([item("gross.pdf", "pdf", 6.2 * 1048576)]);
  assert.equal(big.code, "FILE_TOO_LARGE");
  assert.match(big.message, /„gross\.pdf“ hat 6,2 MB/);
  assert.equal(U.checkSelection([item("genau.pdf", "pdf", 4000000)]), null, "4.000.000 Byte sind erlaubt");
  assert.equal(U.checkSelection([item("drueber.pdf", "pdf", 4000001)]).code, "FILE_TOO_LARGE");
  const sum = U.checkSelection([item("a.pdf", "pdf", 2.5 * 1048576), item("b.pdf", "pdf", 2.5 * 1048576)]);
  assert.equal(sum.code, "PAYLOAD_TOO_LARGE");
  assert.match(sum.message, /zusammen 5,0 MB/);
  // Fotos zaehlen vor der Umwandlung nicht gegen das Limit: sie werden verkleinert
  assert.equal(U.checkSelection([item("foto.jpg", "jpeg", 8 * 1048576)]), null);
});

test("Jeder Fehlercode hat eine verständliche Meldung und einen Lösungsvorschlag", () => {
  const serverCodes = Object.keys(UPLOAD_ERRORS);
  for (const code of [...serverCodes, ...Object.keys(U.MESSAGES), "NETWORK", "UNKNOWN"]) {
    const info = U.describe(code);
    if (code !== "UNKNOWN") assert.notEqual(info.code, "UNKNOWN", `${code} fehlt in upload-form.js`);
    assert.ok(info.message.length > 10 && info.fix.length > 10, code);
    assert.doesNotMatch(info.message + info.fix, /undefined|null|error|exception|stack|api|backend/i, code);
  }
  assert.equal(U.describe("IRGENDWAS").code, "UNKNOWN");
});

test("Fehlermeldungen kommen nie als HTML ins Dokument", () => {
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(source, /textContent/);
});

test("Fehler-Tracking ohne Personendaten und nur mit Einwilligung", () => {
  assert.match(source, /track\('form_upload_fehler', \{ produkt: opts\.produkt \|\| '', fehler_code: info\.code, phase: phase \}\)/);
  assert.match(source, /hasAnalytics\(\)/);
  assert.doesNotMatch(source, /track\('[^']+', \{[^}]*(email|file\.name|vorname|nachname)/);
});

function minimalJpeg() {
  // Kleinstes gueltiges JPEG-Geruest (Struktur reicht fuer den PDF-Aufbau; Inhalt wird nicht dekodiert)
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
}

test("Foto-zu-PDF: gültiges PDF mit korrekter xref, ohne Skripte", () => {
  const pdf = U.buildPdfFromJpeg(minimalJpeg(), 1200, 1600);
  const text = Buffer.from(pdf).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
  assert.match(text, /\/Filter \/DCTDecode/);
  assert.match(text, /\/Width 1200 \/Height 1600/);
  assert.match(text, /\/MediaBox \[0 0 632 842\]/, "Hochformat, lange Kante A4");
  assert.doesNotMatch(text, /JavaScript|OpenAction|\/AA|\/Launch/);
  const startxref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.ok(text.slice(startxref).startsWith("xref\n0 6\n"));
  const offsets = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  assert.equal(offsets.length, 5);
  offsets.forEach((off, i) => assert.ok(text.slice(off).startsWith(`${i + 1} 0 obj`), `Objekt ${i + 1}`));
  const len = Number(text.match(/\/Filter \/DCTDecode \/Length (\d+)/)[1]);
  assert.equal(len, minimalJpeg().length);
});

test("Umgewandeltes Foto besteht die Serverprüfung und geht als PDF ans Backend", async () => {
  const pdf = U.buildPdfFromJpeg(minimalJpeg(), 800, 600);
  const boundary = "----EIQ";
  const parts = [
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="typenschild.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
    Buffer.from(pdf),
    Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="userInfo"\r\n\r\n${JSON.stringify({ email: "max@example.com" })}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="cf-turnstile-response"\r\n\r\ntoken\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="queueType"\r\n\r\nother-documents\r\n--${boundary}--\r\n`),
  ];
  const req = new Request("https://elevoniq.de/api/upload", {
    method: "POST",
    headers: { origin: "https://elevoniq.de", "x-forwarded-for": "203.0.113.9", "content-type": `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat(parts),
  });
  const orig = globalThis.fetch;
  const env = { ...process.env };
  process.env.HUB_API_KEY = "dummy";
  process.env.TURNSTILE_SECRET_KEY = "dummy";
  let forwarded;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: true, hostname: "elevoniq.de", action: "upload" }), { status: 200 });
    forwarded = init.body.getAll("files");
    return new Response("{}", { status: 201 });
  };
  try {
    const res = await handler(req);
    assert.equal(res.status, 201, await res.clone().text());
    assert.equal(forwarded.length, 1);
    assert.equal(forwarded[0].name, "typenschild.pdf");
  } finally {
    globalThis.fetch = orig;
    process.env = env;
  }
});

test("Alle Upload-Seiten nutzen die gemeinsame Fehlerbehandlung", () => {
  for (const [page, queue, produkt] of [
    ["einzelleistungen/pruefbericht-check/index.html", "assessment-report", "pruefbericht-check"],
    ["einzelleistungen/angebotspruefung/index.html", "quotation", "angebotspruefung"],
    ["einzelleistungen/frequenzumrichter/index.html", "other-documents", "frequenzumrichter"],
  ]) {
    const html = fs.readFileSync(new URL(`../${page}`, import.meta.url), "utf8");
    assert.ok(html.includes('src="../../assets/js/upload-form.js"'), page);
    assert.match(html, new RegExp(`queueType:\\s*'${queue}'`), page);
    assert.match(html, new RegExp(`produkt:\\s*'${produkt}'`), page);
    assert.match(html, /Fotos[^<]{0,80}automatisch in ein PDF um/, `${page}: Formathinweis vor dem Upload`);
    assert.doesNotMatch(html, /fetch\('\/api\/upload'/, `${page}: kein eigener Upload-Code mehr`);
    // Mail-Ausweg im Fehlerfall ist documents@ (Anbieterkontakt nach Art. 246a EGBGB bleibt unberuehrt)
    const errorBox = html.match(/id="(?:pb|ap|fu)-error"[^>]*>[^\n]*/)[0];
    assert.doesNotMatch(errorBox, /support@elevoniq\.de/, page);
  }
});

// ── Backend-Handoff 17.12.2026 ──────────────────────────────────────────────
test("Handoff: Danke-Ziel mit Bestätigungshinweis nur bei pendingVerification", () => {
  assert.equal(U.thanksUrl("pruefbericht-check", { pendingVerification: true }), "/danke/?produkt=pruefbericht-check&bestaetigung=1");
  assert.equal(U.thanksUrl("angebotspruefung", { pendingVerification: false }), "/danke/?produkt=angebotspruefung");
  assert.equal(U.thanksUrl("frequenzumrichter"), "/danke/?produkt=frequenzumrichter");
});

test("Handoff: Idempotency-Key wird gesendet, bei Formularänderung, Erfolg und Konflikt erneuert", () => {
  assert.match(source, /headers: \{ 'Idempotency-Key': submissionKey\(form\) \}/);
  assert.match(source, /form\.addEventListener\('input', reset\)/);
  assert.match(source, /form\.addEventListener\('change', reset\)/);
  assert.match(source, /if \(code === 'IDEMPOTENCY_CONFLICT'\) endSubmission\(form\)/);
  assert.match(source, /endSubmission\(form\);\s*var result =/);
});

test("Handoff: Wartezeit auch bei Sperre und Virenprüfung", () => {
  for (const code of ["RATE_LIMIT", "UPLOAD_BLOCKED", "VIRUS_SCAN_UNAVAILABLE"]) assert.match(source, new RegExp(`'${code}'`));
  assert.match(source, /WAIT_CODES\.indexOf\(code\) !== -1/);
});
