import { kv } from '@vercel/kv';

export const config = { runtime: 'edge' };

const ALLOWED_ORIGINS = [
  'https://elevoniq.de',
  'https://www.elevoniq.de',
];

// P0 (Anforderung Sha, Punkt 5): 4.000.000 Byte je Datei, wie auf den Formularseiten angegeben.
const MAX_FILE_SIZE = 4_000_000;
const MAX_FILES = 5;
// Gesamtgroesse vor dem Parsen begrenzen (Vercel lehnt Funktionsanfragen ueber 4,5 MB ohnehin ab).
const MAX_REQUEST_BYTES = 4_500_000;
// Textfelder: Groesse je Feld nach Anforderung Sha (16 KiB). Die Anzahl ist bewusst hoeher als
// Shas Zielwert (10), weil die bestehenden Formulare mehr Felder senden; Reduktion erst mit der
// neuen Upload-Architektur (docs/sicherheit/p0-upload-architektur.md).
const MAX_TEXT_FIELD_BYTES = 16 * 1024;
const MAX_TEXT_FIELDS = 40;
// Turnstile: Token muss fuer die Produktions-Domain ausgestellt sein.
const TURNSTILE_HOSTNAMES = ['elevoniq.de', 'www.elevoniq.de'];

// S-02: Allowlist — kein angreiferkontrollierter Wert darf in die Backend-URL interpoliert werden.
// Werte entsprechen den drei Upload-Formularen (pruefbericht-check, angebotspruefung, frequenzumrichter).
const ALLOWED_QUEUES = ['assessment-report', 'quotation', 'other-documents'];

// Pflicht-Upload je Formular: Pruefbericht-Check und Angebotspruefung verlangen mindestens
// eine Datei. Beim Frequenzumrichter ist der Anhang optional (Formularfeld ohne required).
const FILE_REQUIRED_QUEUES = ['assessment-report', 'quotation'];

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

async function validateFile(file) {
  if (file.size > MAX_FILE_SIZE) {
    return `Datei "${file.name}" überschreitet das Limit von 4 MB.`;
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const fileType = detectFileType(bytes);
  if (!fileType) {
    return `Datei "${file.name}" ist kein gültiges PDF, JPEG oder PNG.`;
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

  // Gesamtgroesse pruefen, bevor der Body gelesen wird
  const contentLength = Number(request.headers.get('content-length'));
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    return err(411, 'Anfrage konnte nicht verarbeitet werden.');
  }
  if (contentLength > MAX_REQUEST_BYTES) {
    return err(413, 'Die Dateien sind insgesamt zu groß.');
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
      body: JSON.stringify({ secret: turnstileSecret, response: turnstileToken, remoteip: clientIp }),
    });
    const tvData = await tv.json();
    // Abgelaufene oder bereits verwendete Tokens meldet Cloudflare mit success=false
    // (timeout-or-duplicate). Zusaetzlich muss der Token fuer unsere Domain ausgestellt sein.
    turnstileOk = tvData.success === true && TURNSTILE_HOSTNAMES.includes(tvData.hostname);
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
  let textFields = 0;
  for (const [, value] of formData.entries()) {
    if (value instanceof File) {
      if (!isEmptyFileEntry(value)) files.push(value);
    } else if (++textFields > MAX_TEXT_FIELDS || new TextEncoder().encode(value).length > MAX_TEXT_FIELD_BYTES) {
      return err(400, 'Ungültige Formulardaten.');
    }
  }

  if (files.length === 0 && FILE_REQUIRED_QUEUES.includes(queueType)) {
    return err(400, 'Keine Datei übermittelt.');
  }

  if (files.length > MAX_FILES) {
    return err(400, `Maximal ${MAX_FILES} Dateien pro Anfrage erlaubt.`);
  }

  for (const file of files) {
    const validationError = await validateFile(file);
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

  if (!upstreamData.get('userInfo') && Object.keys(meta).length > 0) {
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
  } catch {
    return err(502, 'Weiterleitung an den Dokumenten-Service fehlgeschlagen.');
  }

  // Antwort des Backends nicht ungefiltert weitergeben (keine internen Fehlertexte im Browser).
  if (upstream.ok) {
    return new Response(JSON.stringify({ ok: true }), {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  console.error('[upload] Backend lehnt ab', JSON.stringify({ queueType, status: upstream.status }));
  if (upstream.status === 413) return err(413, 'Die Dateien sind insgesamt zu groß.');
  if (upstream.status === 429) return err(429, 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.');
  return err(502, 'Der Dokumenten-Service hat die Anfrage nicht angenommen. Bitte später erneut versuchen.');
}
