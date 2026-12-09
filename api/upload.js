import { kv } from '@vercel/kv';

export const config = { runtime: 'edge' };

const ALLOWED_ORIGINS = [
  'https://elevoniq.de',
  'https://www.elevoniq.de',
];

const MAX_FILE_SIZE = 9 * 1024 * 1024;
const MAX_FILES = 5;

// S-02: Allowlist — kein angreiferkontrollierter Wert darf in die Backend-URL interpoliert werden.
// Werte entsprechen den drei Upload-Formularen (pruefbericht-check, angebotspruefung, frequenzumrichter).
const ALLOWED_QUEUES = ['assessment-report', 'quotation', 'other-documents'];

// Pflicht-Upload je Formular: Pruefbericht-Check und Angebotspruefung verlangen mindestens
// eine Datei. Beim Frequenzumrichter ist der Anhang optional (Formularfeld ohne required).
const FILE_REQUIRED_QUEUES = ['assessment-report', 'quotation'];

// Kostenloser Wartungsvertragscheck (/einzelleistungen/vertragscheck/), Phase 1:
// laeuft ueber die Queue other-documents und ist mit produkt=vertragscheck gekennzeichnet.
// Strengere Regeln als die uebrigen Formulare: nur PDF, mindestens eine Datei, Pflichtfelder.
const VERTRAGSCHECK = 'vertragscheck';
const VERTRAGSCHECK_QUEUE = 'other-documents';
const VERTRAGSCHECK_FIELDS = {
  // Feld: [Pflicht, Maximallaenge]
  name: [true, 200],
  unternehmen: [true, 300],
  email: [true, 254],
  telefon: [false, 100],
  anzahl_aufzuege: [false, 100],
  nachricht: [false, 5000],
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Gesamtgroesse aller Dateien, dezimal wie auf der Seite angegeben (4 MB = 4.000.000 Byte).
// Vercel selbst nimmt pro Request hoechstens 4,5 MB (4.500.000 Byte) an.
const VERTRAGSCHECK_MAX_TOTAL_BYTES = 4_000_000;
// Anfrage-ID aus dem Browser (crypto.randomUUID), fuer Wiederholungen nach einem Fehler gleich
const ANFRAGE_ID_RE = /^[A-Za-z0-9-]{16,64}$/;
// Schutz gegen doppelte Weiterleitung: Sperre waehrend der Uebertragung, danach Erledigt-Marke
const DEDUPE_PENDING_TTL_S = 120;
const DEDUPE_DONE_TTL_S = 86_400;

// Neutrale Meldung, wenn hub-backend den Upload ablehnt oder nicht erreichbar ist.
// Die Antwort von hub-backend wird nicht an den Browser weitergereicht (kann interne Details enthalten).
const UPSTREAM_ERROR_MESSAGE = 'Die Unterlagen konnten gerade nicht übermittelt werden. Bitte versuchen Sie es später erneut.';

// S-03: Rate-Limiting-Konfiguration (Vercel KV / Upstash)
const RATE_LIMIT = 10;            // max. Uploads pro IP und Stunde
const RATE_LIMIT_WINDOW_S = 3_600; // 1 Stunde in Sekunden

const MAGIC_PDF = [0x25, 0x50, 0x44, 0x46];
const MAGIC_JPEG = [0xFF, 0xD8, 0xFF];
const MAGIC_PNG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

// PDF-Filter "aktive Inhalte" (Sekur-Review 29.09.2026, Stufe 1).
// Abgelehnt wird nur der PDF-Name /JavaScript: Nach ISO 32000 traegt jede JavaScript-Aktion
// (/S /JavaScript) und jedes dokumentweite Skript (/Names << /JavaScript ... >>) diesen Namen.
// /OpenAction, /AA und /JS allein sind Ausloeser- bzw. Feldmarker ohne Nutzlast; sie fuehrten
// auf echten Dokumenten gaengiger PDF-Erzeuger und Scan-Dienste ausschliesslich zu Fehlalarmen.
// Bewusst kein Block fuer /EmbeddedFile (ZUGFeRD/XRechnung) und /Launch (Stufe 2).
// Das ist ein Stolperdraht, keine Malware-Pruefung: JavaScript in komprimierten Objekt-Streams
// (/ObjStm) sieht der Proxy nicht. Die echte Kontrolle folgt im Hub-Backend (Stufe 2).
const PDF_JAVASCRIPT_NAME = [0x4A, 0x61, 0x76, 0x61, 0x53, 0x63, 0x72, 0x69, 0x70, 0x74]; // "JavaScript"

// Ein PDF-Name endet an PDF-Whitespace (NUL, HT, LF, FF, CR, SP), an einem Delimiter
// ( ) < > [ ] { } / % oder am Dateiende (ISO 32000-1, 7.2.2 und 7.3.5).
const PDF_NAME_TERMINATOR = new Uint8Array(256);
for (const byte of [0x00, 0x09, 0x0A, 0x0C, 0x0D, 0x20, 0x28, 0x29, 0x3C, 0x3E, 0x5B, 0x5D, 0x7B, 0x7D, 0x2F, 0x25]) {
  PDF_NAME_TERMINATOR[byte] = 1;
}

/**
 * Diagnose fuer abgelehnte Uploads, ohne personenbezogene Daten und ohne Secrets:
 * nur HTTP-Status sowie errorClass/errorCode (bereinigt, gekuerzt). Kein Freitext, kein Stacktrace.
 */
async function describeUpstream(resp) {
  const info = { status: resp.status };
  try {
    const data = await resp.json();
    const clean = (v) => String(v).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);
    if (data && data.errorClass) info.errorClass = clean(data.errorClass);
    if (data && data.errorCode && data.errorCode !== '?') info.errorCode = clean(data.errorCode);
  } catch {
    info.body = 'kein JSON';
  }
  return info;
}

// Fingerabdruck der Anfrage (Felder + Dateinamen/-groessen), nur als Hash im KV-Schluessel,
// damit eine geaenderte Anfrage mit derselben Anfrage-ID nicht faelschlich verworfen wird.
async function fingerprint(fields, files) {
  const material = JSON.stringify([fields, files.map((f) => [f.name, f.size])]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// Liefert 'new' (Sperre gesetzt), 'pending', 'done' oder 'unavailable' (KV nicht erreichbar).
async function claimSubmission(key) {
  try {
    const claimed = await kv.set(key, 'pending', { nx: true, ex: DEDUPE_PENDING_TTL_S });
    if (claimed) return 'new';
    const state = await kv.get(key);
    return state === 'done' ? 'done' : 'pending';
  } catch {
    console.warn('[upload] Duplikatschutz nicht verfuegbar (KV) — Weiterleitung ohne Sperre');
    return 'unavailable';
  }
}

async function finishSubmission(key, success) {
  try {
    if (success) await kv.set(key, 'done', { ex: DEDUPE_DONE_TTL_S });
    else await kv.del(key);
  } catch {
    // KV nicht erreichbar: ohne Marke weiter (Sperre laeuft nach DEDUPE_PENDING_TTL_S ab)
  }
}

function err(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function matchesMagic(bytes, magic) {
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

// Browser schicken fuer ein leer gelassenes <input type="file"> trotzdem einen Eintrag mit
// Dateiname "" und 0 Byte (HTML-Spec, "constructing the entry list"). Das ist keine Datei,
// sondern ein leeres optionales Feld: nicht zaehlen, nicht validieren, nicht weiterleiten.
// Eine echte 0-Byte-Datei mit Namen ist davon nicht betroffen und scheitert weiter an validateFile.
function isEmptyFileEntry(value) {
  return value instanceof File && value.name === '' && value.size === 0;
}

function detectFileType(bytes) {
  if (matchesMagic(bytes, MAGIC_PDF)) return 'pdf';
  if (matchesMagic(bytes, MAGIC_JPEG)) return 'jpeg';
  if (matchesMagic(bytes, MAGIC_PNG)) return 'png';
  return null;
}

function hexDigitValue(byte) {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30; // 0-9
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x37; // A-F
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x57; // a-f
  return -1;
}

// Liest den PDF-Namen, der bei bytes[start] (direkt nach dem "/") beginnt, und prueft, ob er
// nach Aufloesen der #xx-Escapes exakt "JavaScript" lautet. Case-sensitiv wie PDF-Namen selbst.
// Bricht beim ersten abweichenden Zeichen ab, daher linear und ohne String-Kopie der Datei.
function readsAsJavaScriptName(bytes, start) {
  let pos = start;
  let matched = 0;
  while (pos < bytes.length && !PDF_NAME_TERMINATOR[bytes[pos]]) {
    let char = bytes[pos++];
    if (char === 0x23 && pos + 1 < bytes.length) { // "#xx" (ISO 32000-1, 7.3.5)
      const high = hexDigitValue(bytes[pos]);
      const low = hexDigitValue(bytes[pos + 1]);
      if (high >= 0 && low >= 0) {
        char = high * 16 + low;
        pos += 2;
      }
    }
    if (matched === PDF_JAVASCRIPT_NAME.length || char !== PDF_JAVASCRIPT_NAME[matched]) return false;
    matched++;
  }
  return matched === PDF_JAVASCRIPT_NAME.length;
}

// Prueft den gesamten Datei-Puffer (kein 64-KB-Fenster mehr) auf den PDF-Namen /JavaScript.
function containsPdfJavaScript(bytes) {
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x2F && readsAsJavaScriptName(bytes, i + 1)) return true;
  }
  return false;
}

async function validateFile(file, { pdfOnly = false } = {}) {
  if (file.size > MAX_FILE_SIZE) {
    return `Datei "${file.name}" überschreitet das Limit von 9 MB.`;
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const fileType = detectFileType(bytes);
  if (!fileType) {
    return pdfOnly
      ? `Datei "${file.name}" ist kein gültiges PDF.`
      : `Datei "${file.name}" ist kein gültiges PDF, JPEG oder PNG.`;
  }

  if (pdfOnly && fileType !== 'pdf') {
    return `Datei "${file.name}" ist kein PDF. Bitte laden Sie nur PDF-Dateien hoch.`;
  }

  if (fileType === 'pdf' && containsPdfJavaScript(bytes)) {
    return `Datei "${file.name}" enthält aktive Inhalte und wurde abgelehnt.`;
  }

  return null;
}

// S-03: IP-basiertes Fixed-Window-Rate-Limiting via Vercel KV.
// Fenster: 1 Stunde (windowKey = aktuelle Stunde seit Epoch).
// Voraussetzung: KV-Store provisioniert, env-Vars KV_REST_API_URL + KV_REST_API_TOKEN gesetzt.
// Ohne KV: Warnung loggen, Upload nicht blind blockieren — Turnstile übernimmt als Fallback.
async function checkRateLimit(ip) {
  const windowKey = Math.floor(Date.now() / (RATE_LIMIT_WINDOW_S * 1000));
  const key = `rl:upload:${ip}:${windowKey}`;
  try {
    const count = await kv.incr(key);
    if (count === 1) {
      // Erster Hit im Fenster — TTL setzen, damit der Key sich selbst aufräumt.
      await kv.expire(key, RATE_LIMIT_WINDOW_S * 2);
    }
    return count <= RATE_LIMIT;
  } catch {
    // KV-Store nicht konfiguriert (env-Vars fehlen) oder vorübergehend nicht erreichbar.
    console.warn('[rate-limit] rate-limit store not configured — falling back to Turnstile only');
    return true; // Turnstile bleibt als Schutzschicht aktiv
  }
}

export default async function handler(request) {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Methode nicht erlaubt.' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const origin = request.headers.get('origin') || '';
  const referer = request.headers.get('referer') || '';

  const originAllowed = ALLOWED_ORIGINS.includes(origin);
  const refererAllowed = ALLOWED_ORIGINS.some(o => referer.startsWith(o));

  if (!originAllowed && !refererAllowed) {
    return err(403, 'Anfragen von dieser Quelle werden nicht akzeptiert.');
  }

  // S-03: IP aus x-forwarded-for extrahieren (Vercel setzt diesen Header zuverlässig).
  const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  if (!clientIp) {
    return err(400, 'Anfrage konnte nicht verarbeitet werden.');
  }

  // S-03: Rate-Limit prüfen — vor Turnstile, um externe siteverify-Calls bei Treffern zu sparen.
  // Kein KV konfiguriert: checkRateLimit gibt true zurück, Turnstile greift als Fallback.
  const rateLimitOk = await checkRateLimit(clientIp);
  if (!rateLimitOk) {
    return err(429, 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.');
  }

  const apiKey = process.env.HUB_API_KEY;
  if (!apiKey) {
    return err(500, 'Serverkonfiguration unvollständig.');
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return err(400, 'Ungültiges Formular-Format.');
  }

  const turnstileToken = formData.get('cf-turnstile-response');
  if (!turnstileToken) {
    return err(400, 'Sicherheitsverifikation fehlt. Bitte Seite neu laden und erneut versuchen.');
  }

  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  if (!turnstileSecret) {
    return err(500, 'Serverkonfiguration unvollständig.');
  }

  let turnstileOk = false;
  try {
    const tv = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: turnstileSecret, response: turnstileToken }),
    });
    const tvData = await tv.json();
    turnstileOk = tvData.success === true;
  } catch {
    return err(502, 'Sicherheitsverifikation konnte nicht geprüft werden. Bitte erneut versuchen.');
  }

  if (!turnstileOk) {
    return err(403, 'Sicherheitsverifikation fehlgeschlagen. Bitte Seite neu laden und erneut versuchen.');
  }

  // S-02: queueType ist angreiferkontrolliert — explizit gegen Allowlist prüfen.
  // Kein stiller Fallback bei ungültigem Wert; explizit mit 400 ablehnen.
  // Steht vor der Dateipruefung, weil die Pflicht-Datei vom Formular (queueType) abhaengt.
  const rawQueueType = formData.get('queueType');
  if (!rawQueueType || !ALLOWED_QUEUES.includes(rawQueueType)) {
    return err(400, 'Ungültiger Dokumenttyp.');
  }
  const queueType = rawQueueType;

  const files = [];
  for (const [, value] of formData.entries()) {
    if (value instanceof File && !isEmptyFileEntry(value)) {
      files.push(value);
    }
  }

  const isVertragscheck = formData.get('produkt') === VERTRAGSCHECK;
  if (isVertragscheck && queueType !== VERTRAGSCHECK_QUEUE) {
    return err(400, 'Ungültiger Dokumenttyp.');
  }

  if (files.length === 0 && (FILE_REQUIRED_QUEUES.includes(queueType) || isVertragscheck)) {
    return err(400, isVertragscheck
      ? 'Bitte laden Sie mindestens den Wartungsvertrag als PDF hoch.'
      : 'Keine Datei übermittelt.');
  }

  if (files.length > MAX_FILES) {
    return err(400, `Maximal ${MAX_FILES} Dateien pro Anfrage erlaubt.`);
  }

  // Vertragscheck: Pflichtfelder und Laengen vor der Dateipruefung (kein PII-Logging)
  let vertragscheckFields = null;
  if (isVertragscheck) {
    vertragscheckFields = {};
    const missing = [];
    for (const [field, [required, maxLength]] of Object.entries(VERTRAGSCHECK_FIELDS)) {
      const raw = formData.get(field);
      const value = typeof raw === 'string' ? raw.trim() : '';
      if (value.length > maxLength) return err(400, 'Ein Feld überschreitet die maximale Länge.');
      if (required && !value) missing.push(field);
      vertragscheckFields[field] = value;
    }
    if (missing.length) {
      return err(400, 'Bitte füllen Sie alle Pflichtfelder aus: Name, Unternehmen und E-Mail-Adresse.');
    }
    if (vertragscheckFields.name.length < 2) {
      return err(400, 'Bitte geben Sie Ihren Namen an.');
    }
    if (!EMAIL_RE.test(vertragscheckFields.email)) {
      return err(400, 'Bitte geben Sie eine gültige E-Mail-Adresse an.');
    }
    const anfrageId = formData.get('anfrage_id');
    if (typeof anfrageId !== 'string' || !ANFRAGE_ID_RE.test(anfrageId)) {
      return err(400, 'Anfrage konnte nicht zugeordnet werden. Bitte laden Sie die Seite neu.');
    }
    vertragscheckFields.anfrage_id = anfrageId;
    // Vollstaendigkeit: Der Browser meldet, wie viele Dateien er schickt. Weicht die Zahl ab,
    // wird nichts weitergeleitet, statt eine unvollstaendige Anfrage als erfolgreich zu werten.
    if (formData.get('dateien_anzahl') !== String(files.length)) {
      return err(400, 'Die Dateien wurden nicht vollständig übertragen. Bitte senden Sie die Anfrage erneut.');
    }
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    if (totalBytes > VERTRAGSCHECK_MAX_TOTAL_BYTES) {
      return err(400, 'Die Dateien sind zusammen größer als 4 MB. Bitte laden Sie zunächst den Vertrag und das Leistungsverzeichnis hoch.');
    }
  }

  for (const file of files) {
    const validationError = await validateFile(file, { pdfOnly: isVertragscheck });
    if (validationError) {
      return err(400, validationError);
    }
  }

  const upstreamData = new FormData();
  const meta = {};
  // Dateinamen je Feld sammeln: Beim Sammelupload kommen mehrere Dateien unter demselben
  // Feldnamen (z.B. sf_pruefbericht_datei), vorher blieb nur der letzte Name erhalten.
  const filesByKey = {};

  for (const [key, value] of formData.entries()) {
    if (key === 'queueType') continue;
    if (isEmptyFileEntry(value)) continue;
    if (value instanceof File) {
      upstreamData.append('files', value);
      if (!filesByKey[key]) filesByKey[key] = [];
      filesByKey[key].push(value.name);
    } else if (key === 'userInfo') {
      upstreamData.set('userInfo', value);
    } else {
      meta[key] = value;
    }
  }

  if (isVertragscheck) {
    // Eindeutige Kennzeichnung und feste Feldstruktur fuer die interne Zuordnung.
    // Kein Turnstile-Token und keine sonstigen Felder aus dem Browser; userInfo aus dem Browser wird ignoriert.
    const userInfo = {
      produkt: VERTRAGSCHECK,
      anfrage: 'Kostenloser Wartungsvertragscheck (Website)',
      name: vertragscheckFields.name,
      company: vertragscheckFields.unternehmen,
      email: vertragscheckFields.email,
      telefon: vertragscheckFields.telefon,
      anzahl_aufzuege: vertragscheckFields.anzahl_aufzuege,
      nachricht: vertragscheckFields.nachricht,
      dateien_anzahl: files.length,
      anfrage_id: vertragscheckFields.anfrage_id,
    };
    upstreamData.set('userInfo', JSON.stringify(userInfo));
  } else if (!upstreamData.get('userInfo') && Object.keys(meta).length > 0) {
    const name = [
      meta['sf_vorname'] || meta['vorname'] || '',
      meta['sf_nachname'] || meta['nachname'] || '',
    ].filter(Boolean).join(' ');
    const userInfo = {
      email: meta['sf_email'] || meta['email'] || '',
      name,
      ...meta,
      // Bleibt ein String (kommagetrennt), damit sich fuer den Hub bei Einzeluploads nichts aendert.
      ...(filesByKey['sf_pruefbericht_datei'] ? { sf_pruefbericht_dateiname: filesByKey['sf_pruefbericht_datei'].join(', ') } : {}),
    };
    upstreamData.set('userInfo', JSON.stringify(userInfo));
  }

  // Vertragscheck: dieselbe Anfrage (Anfrage-ID + gleiche Inhalte) nur einmal weiterleiten.
  // Wiederholung nach einem Fehler, dessen Antwort verloren ging: Erfolg melden, nicht erneut senden.
  let dedupeKey = null;
  if (isVertragscheck) {
    dedupeKey = `vc:submit:${vertragscheckFields.anfrage_id}:${await fingerprint(vertragscheckFields, files)}`;
    const state = await claimSubmission(dedupeKey);
    if (state === 'done') {
      console.info('[upload] Vertragscheck bereits uebermittelt, keine erneute Weiterleitung');
      return new Response(JSON.stringify({ ok: true, duplicate: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (state === 'pending') {
      return err(409, 'Ihre Unterlagen werden bereits übermittelt.');
    }
    if (state === 'unavailable') dedupeKey = null;
  }

  let upstream;
  try {
    upstream = await fetch(
      `https://hub-backend.elevoniq.de/api/v1/landing-page-documents/upload/${encodeURIComponent(queueType)}`,
      {
        method: 'POST',
        headers: { 'x-api-key': apiKey },
        body: upstreamData,
      }
    );
  } catch (e) {
    // Netzwerkfehler oder Zeitueberschreitung: nur Fehlertyp loggen
    if (dedupeKey) await finishSubmission(dedupeKey, false);
    console.error('[upload] Dokumenten-Service nicht erreichbar', JSON.stringify({ queue: queueType, ...(isVertragscheck ? { produkt: VERTRAGSCHECK } : {}), error: (e && e.name) || 'Error' }));
    return err(502, 'Weiterleitung an den Dokumenten-Service fehlgeschlagen.');
  }

  if (dedupeKey) await finishSubmission(dedupeKey, upstream.ok);

  if (!upstream.ok) {
    console.error('[upload] Upload abgelehnt', JSON.stringify({ queue: queueType, ...(isVertragscheck ? { produkt: VERTRAGSCHECK } : {}), ...(await describeUpstream(upstream)) }));
    if (upstream.status === 413) return err(413, 'Die Dateien sind zu groß für den Upload.');
    return err(502, UPSTREAM_ERROR_MESSAGE);
  }

  const result = await upstream.text();
  return new Response(result, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json' },
  });
}
