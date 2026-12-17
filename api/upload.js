import { kv } from '@vercel/kv';
import { verifyTurnstile } from './_turnstile.js';
import { errorResponse, readUpstreamCode, mapUpstreamError, readRetryAfter, readUpstreamOutcome } from './_upload-errors.js';
import { checkAttempts, checkUploadQuota, readLimits, recordFailure } from './_rate-limit.js';

export const config = { runtime: 'edge' };

const ALLOWED_ORIGINS = [
  'https://elevoniq.de',
  'https://www.elevoniq.de',
];

const MAX_FILE_SIZE = 4_000_000; // Backend: DOCUMENT_TOO_LARGE ab 4.000.000 Byte je Datei
const MAX_FILES = 5;
const MAX_TOTAL_FILE_BYTES = 4 * 1024 * 1024; // Summe aller Dateien, wie im Formular
// Vercel nimmt hoechstens 4,5 MB je Request an. Ganze Anfrage inkl. Multipart-Overhead
// (Feldnamen, Trennzeilen, Turnstile-Token, userInfo) wird vor dem Parsen begrenzt.
const MAX_REQUEST_BYTES = 4_500_000;
// upload-security-remediation (17.12.2026): Textfelder hoechstens 16 KiB je Feld
const MAX_USERINFO_BYTES = 16 * 1024;
const UPSTREAM_TIMEOUT_MS = 24_000;

function upstreamTimeoutSignal() {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  return controller.signal;
}

// S-02: Allowlist — kein angreiferkontrollierter Wert darf in die Backend-URL interpoliert werden.
// Werte entsprechen den drei Upload-Formularen (pruefbericht-check, angebotspruefung, frequenzumrichter).
const ALLOWED_QUEUES = ['assessment-report', 'quotation', 'other-documents'];

// Pflicht-Upload je Formular: Pruefbericht-Check und Angebotspruefung verlangen mindestens
// eine Datei. Beim Frequenzumrichter ist der Anhang optional (Formularfeld ohne required).
const FILE_REQUIRED_QUEUES = ['assessment-report', 'quotation'];

// Das Hub-Backend nimmt nur PDF an (Sha, 11.12.2026: HTTP 400 PDF_REQUIRED "Documents must be PDF files.").
// Die Formulare wandeln JPG/PNG deshalb im Browser in ein PDF um (assets/js/upload-form.js).
// Kommt trotzdem ein Bild an, lehnen wir es hier mit demselben Code ab, statt es weiterzuleiten.
// Erlaubt das Backend spaeter Bilder fuer eine Queue, diese hier eintragen.
const IMAGE_QUEUES = [];

// S-03: Rate-Limits siehe api/_rate-limit.js (je IP und je E-Mail, Stunde und Tag, Vercel KV).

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

// hub-backend verlangt die E-Mail des Einreichenden im Header x-upload-email (Vorgabe Sha, 10.12.2026).
// Bis zur E-Mail-Verifizierung (P0) stammt sie aus dem Formular; nur ASCII, kein Zeilenumbruch.
const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim() : '';
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

// Frequenzumrichter (Queue other-documents): verbindliche Beauftragung ueber die Website ist technisch
// vorhanden, aber nur aktiv, wenn FU_ORDERS_ENABLED=true gesetzt ist (Vercel-Env, nach rechtlicher
// Freigabe; siehe docs/sicherheit/fu-bestellschalter.md). Ohne den Schalter werden Felder, die eine
// Bestellung oder Bestellerklaerung darstellen koennten, auch bei manipulierten Anfragen entfernt,
// und das Backend erhaelt ausdruecklich verbindlicheBeauftragung=false.
const NON_BINDING_QUEUES = ['other-documents'];
const PAID_SERVICES = ['vor-ort-check', 'angebot-gegenpruefen'];

function ordersEnabled() {
  return process.env.FU_ORDERS_ENABLED === 'true';
}

// Verbindlich nur bei aktivem Schalter, kostenpflichtiger Leistung, ausdruecklicher Bestaetigung,
// AGB, Widerrufsverzicht, Name, Auftraggeber und Rechnungsanschrift. Sonst unverbindliche Anfrage.
function isCompleteOrder(info) {
  const filled = (k) => typeof info[k] === 'string' && info[k].trim() !== '';
  return ordersEnabled()
    && PAID_SERVICES.includes(info.leistung)
    && info.sf_beauftragung === 'ja'
    && filled('sf_agb') && filled('widerrufsverzicht')
    && filled('sf_vorname') && filled('sf_nachname')
    && filled('sf_auftraggeber') && filled('sf_rechnungsanschrift')
    && (info.leistung !== 'vor-ort-check' || filled('sf_anlagenstandort'));
}
const ORDER_FIELD_PATTERN = /beauftrag|bestell|widerruf|agb|rechnungsanschrift|auftraggeber|anlagenstandort/i;

// Pruefbericht-Check (Queue assessment-report): Die kostenlose Auswertung bleibt unveraendert.
// Die kostenpflichtigen Anliegen (148 € / 249 €) sind voruebergehend nur unverbindliche Anfragen,
// solange PB_ORDERS_ENABLED nicht genau "true" ist (siehe docs/sicherheit/pb-bestellschalter.md).
// Die verbindliche Beauftragung bleibt technisch erhalten.
const PB_QUEUE = 'assessment-report';

// Backend-Routen (feste Allowlist, nie aus Benutzereingaben zusammengesetzt):
// - Pruefbericht-Check kostenlos (sf_anliegen "einordnen" oder leer) -> KI-Analyse
//   /v1/landing-page-document-analyses/upload/assessment-report (Entscheidung Ludwig, 17.12.2026)
// - alle anderen Uploads, auch die kostenpflichtigen PB-Anliegen -> E-Mail-Review-Workflow
//   /v1/landing-page-documents/upload/:queueType
const HUB_BASE = 'https://hub-backend.elevoniq.de/api';
const AI_ANALYSIS_ROUTE = `${HUB_BASE}/v1/landing-page-document-analyses/upload/assessment-report`;
// "Angebot prüfen" (148 €): Prüfbericht + Reparaturangebot gemeinsam, KI-Abgleich (Backend 17.12.2026).
// Genau ein PDF im Feld assessmentReport und genau eines im Feld quotation.
const QUOTATION_COVERAGE_ROUTE = `${HUB_BASE}/v1/landing-page-document-analyses/upload/quotation-coverage`;
const PB_COVERAGE_ANLIEGEN = 'angebot_pruefen';
const PB_REPORT_FIELD = 'sf_pruefbericht_datei';
const PB_QUOTATION_FIELD = 'sf_angebot_datei';
const REVIEW_ROUTES = {
  'assessment-report': `${HUB_BASE}/v1/landing-page-documents/upload/assessment-report`,
  quotation: `${HUB_BASE}/v1/landing-page-documents/upload/quotation`,
  'other-documents': `${HUB_BASE}/v1/landing-page-documents/upload/other-documents`,
};

export function upstreamRouteFor(queueType, info) {
  if (queueType === PB_QUEUE) {
    const anliegen = info && typeof info.sf_anliegen === 'string' ? info.sf_anliegen : '';
    if (!anliegen || anliegen === 'einordnen') return { url: AI_ANALYSIS_ROUTE, workflow: 'ai-analysis' };
    if (anliegen === PB_COVERAGE_ANLIEGEN) return { url: QUOTATION_COVERAGE_ROUTE, workflow: 'quotation-coverage' };
  }
  return { url: REVIEW_ROUTES[queueType], workflow: 'email-review' };
}
const PB_PAID_ANLIEGEN = ['angebot_pruefen', 'angebote_einholen'];

function pbOrdersEnabled() {
  return process.env.PB_ORDERS_ENABLED === 'true';
}

function isCompletePbOrder(info) {
  const filled = (k) => typeof info[k] === 'string' && info[k].trim() !== '';
  return pbOrdersEnabled()
    && PB_PAID_ANLIEGEN.includes(info.sf_anliegen)
    && filled('sf_agb') && filled('widerrufsverzicht')
    && ['unternehmer', 'verbraucher'].includes(info.sf_besteller_typ)
    && (info.sf_besteller_typ !== 'verbraucher' || filled('sf_widerruf'));
}

function markNonBinding(info) {
  for (const key of Object.keys(info)) {
    if (ORDER_FIELD_PATTERN.test(key)) delete info[key];
  }
  info.anfrageart = 'unverbindliche Anfrage';
  info.verbindlicheBeauftragung = false;
  return info;
}

// Fehlerantwort mit stabilem Code (siehe api/_upload-errors.js); message optional fuer Details
// wie den Dateinamen. Niemals Backend-Texte, Schluessel oder Stacktraces hineingeben.
function err(code, message, retryAfter) {
  return errorResponse(code, message, retryAfter);
}

function rateLimitSecret() {
  return process.env.RATE_LIMIT_PEPPER || process.env.TURNSTILE_SECRET_KEY || '';
}

function limitError(result) {
  if (result.unavailable) return err('RATE_LIMIT_UNAVAILABLE', undefined, result.retryAfter);
  const daily = result.scope.endsWith('day');
  console.warn('[rate-limit] Limit erreicht', JSON.stringify({ scope: result.scope, retryAfter: result.retryAfter }));
  return err(daily ? 'RATE_LIMIT_DAY' : 'RATE_LIMIT', undefined, result.retryAfter);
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

async function validateFile(file, queueType) {
  if (file.size > MAX_FILE_SIZE) {
    return { code: 'FILE_TOO_LARGE', message: `Datei "${file.name}" ist größer als 4 MB.` };
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const fileType = detectFileType(bytes);
  if (!fileType) {
    return { code: 'FILE_TYPE', message: `Datei "${file.name}" ist kein gültiges PDF, JPEG oder PNG.` };
  }

  if (fileType !== 'pdf' && !IMAGE_QUEUES.includes(queueType)) {
    return { code: 'PDF_REQUIRED', message: `Datei "${file.name}" ist ein Bild. Bitte laden Sie Ihre Unterlagen als PDF hoch.` };
  }

  if (fileType === 'pdf' && containsPdfJavaScript(bytes)) {
    return { code: 'PDF_ACTIVE_CONTENT', message: `Datei "${file.name}" enthält aktive Inhalte und wurde abgelehnt.` };
  }

  return null;
}

function clientIpOf(request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
}

// hub-backend verlangt die IP des Besuchers in x-upload-client-ip (Handoff 17.12.2026: CLIENT_IP_REQUIRED).
// Nur eine syntaktisch plausible IPv4- oder IPv6-Adresse wird weitergegeben.
const IPV4_PATTERN = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_PATTERN = /^[0-9A-Fa-f:.]{2,45}$/;
export function isPlausibleIp(value) {
  if (typeof value !== 'string' || !value) return false;
  if (IPV4_PATTERN.test(value)) return true;
  return value.includes(':') && IPV6_PATTERN.test(value);
}

// Idempotency-Key (Handoff 17.12.2026): erzeugt im Browser einmal je Absendung, bei Wiederholung gleich.
// Nicht leer, hoechstens 200 Zeichen; zugelassen sind nur sichere Zeichen (keine Steuerzeichen im Header).
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,200}$/;
export function readIdempotencyKey(request) {
  const value = (request.headers.get('idempotency-key') || '').trim();
  return IDEMPOTENCY_KEY_PATTERN.test(value) ? value : null;
}

// Fehlversuche (400/403/413: Herkunft, Turnstile, Formular, Dateien) je IP zaehlen,
// damit auch erfolglose Missbrauchsversuche begrenzt werden.
const COUNTED_FAILURES = [400, 403, 413];

export default async function handler(request) {
  const response = await handleUpload(request);
  if (COUNTED_FAILURES.includes(response.status)) {
    const ip = clientIpOf(request);
    if (ip) await recordFailure({ store: kv, ip, secret: rateLimitSecret() });
  }
  return response;
}

async function handleUpload(request) {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Methode nicht erlaubt.', code: 'METHOD_NOT_ALLOWED' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const origin = request.headers.get('origin') || '';
  const referer = request.headers.get('referer') || '';

  const originAllowed = ALLOWED_ORIGINS.includes(origin);
  // Referer nur nach exakter Herkunft vergleichen (startsWith liesse elevoniq.de.example.com zu)
  let refererOrigin = '';
  try { refererOrigin = referer ? new URL(referer).origin : ''; } catch { refererOrigin = ''; }
  const refererAllowed = ALLOWED_ORIGINS.includes(refererOrigin);

  if (!originAllowed && !refererAllowed) {
    return err('ORIGIN_DENIED');
  }

  // S-03: IP aus x-forwarded-for extrahieren (Vercel setzt diesen Header zuverlässig).
  const clientIp = clientIpOf(request);
  if (!clientIp || !isPlausibleIp(clientIp)) {
    return err('FORM_INVALID');
  }

  // S-03 Stufe 1: Flutschutz je IP (alle Versuche) — vor Turnstile, spart siteverify-Calls.
  const limits = readLimits();
  const attempts = await checkAttempts({ store: kv, ip: clientIp, limits, secret: rateLimitSecret() });
  if (!attempts.ok) {
    return limitError(attempts);
  }

  // Gesamtgroesse vor dem Parsen: Content-Length inkl. Multipart-Overhead
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return err('PAYLOAD_TOO_LARGE');
  }

  const apiKey = process.env.HUB_API_KEY;
  if (!apiKey) {
    return err('SERVER_CONFIG');
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return err('FORM_INVALID');
  }

  const turnstileToken = formData.get('cf-turnstile-response');
  if (!turnstileToken) {
    console.warn('[turnstile] Token fehlt', JSON.stringify({ context: 'upload' }));
    return err('TURNSTILE_MISSING', 'Sicherheitsverifikation fehlt. Bitte Seite neu laden und erneut versuchen.');
  }

  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  if (!turnstileSecret) {
    return err('SERVER_CONFIG');
  }

  const turnstile = await verifyTurnstile({ secret: turnstileSecret, token: turnstileToken, remoteip: clientIp, context: 'upload', expectedAction: 'upload' });
  if (!turnstile.reachable) {
    return err('TURNSTILE_UNAVAILABLE', 'Sicherheitsverifikation konnte nicht geprüft werden. Bitte erneut versuchen.');
  }

  if (!turnstile.ok) {
    return err('TURNSTILE_FAILED', 'Sicherheitsverifikation fehlgeschlagen. Bitte Seite neu laden und erneut versuchen.');
  }

  // S-02: queueType ist angreiferkontrolliert — explizit gegen Allowlist prüfen.
  // Kein stiller Fallback bei ungültigem Wert; explizit mit 400 ablehnen.
  // Steht vor der Dateipruefung, weil die Pflicht-Datei vom Formular (queueType) abhaengt.
  const rawQueueType = formData.get('queueType');
  if (!rawQueueType || !ALLOWED_QUEUES.includes(rawQueueType)) {
    return err('FORM_INVALID', 'Ungültiger Dokumenttyp.');
  }
  const queueType = rawQueueType;

  const files = [];
  for (const [, value] of formData.entries()) {
    if (value instanceof File && !isEmptyFileEntry(value)) {
      files.push(value);
    }
  }

  if (files.length === 0 && FILE_REQUIRED_QUEUES.includes(queueType)) {
    return err('FILE_REQUIRED', 'Keine Datei übermittelt.');
  }

  if (files.length > MAX_FILES) {
    return err('TOO_MANY_FILES', `Maximal ${MAX_FILES} Dateien pro Anfrage erlaubt.`);
  }
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL_FILE_BYTES) {
    return err('PAYLOAD_TOO_LARGE', 'Die Dateien sind zusammen größer als 4 MB.');
  }

  for (const file of files) {
    const validationError = await validateFile(file, queueType);
    if (validationError) {
      console.warn('[upload] Datei abgelehnt', JSON.stringify({ queueType, code: validationError.code }));
      return err(validationError.code, validationError.message);
    }
  }

  // Angebotsabgleich: genau ein Prüfbericht und genau ein Angebot. Das Angebotsfeld gibt es nur dort.
  const rawAnliegen = queueType === PB_QUEUE ? String(formData.get('sf_anliegen') || '') : '';
  const isCoverage = rawAnliegen === PB_COVERAGE_ANLIEGEN;
  const countIn = (field) => formData.getAll(field).filter((v) => v instanceof File && !isEmptyFileEntry(v)).length;
  if (isCoverage) {
    if (countIn(PB_REPORT_FIELD) !== 1 || countIn(PB_QUOTATION_FIELD) !== 1 || files.length !== 2) {
      return err('COVERAGE_FILES');
    }
  } else if (queueType === PB_QUEUE && countIn(PB_QUOTATION_FIELD) > 0) {
    return err('FORM_INVALID');
  }

  const upstreamData = new FormData();
  const meta = {};
  // Dateinamen je Feld sammeln: Beim Sammelupload kommen mehrere Dateien unter demselben
  // Feldnamen (z.B. sf_pruefbericht_datei), vorher blieb nur der letzte Name erhalten.
  const filesByKey = {};

  for (const [key, value] of formData.entries()) {
    if (key === 'queueType') continue;
    // Turnstile-Token gehoert nicht ins Backend; er aendert sich bei jeder Wiederholung und wuerde
    // sonst denselben Upload fuer den Idempotency-Key als veraenderte Anfrage erscheinen lassen.
    if (key === 'cf-turnstile-response') continue;
    if (isEmptyFileEntry(value)) continue;
    if (value instanceof File) {
      if (isCoverage) {
        upstreamData.append(key === PB_QUOTATION_FIELD ? 'quotation' : 'assessmentReport', value);
      } else {
        upstreamData.append('files', value);
      }
      if (!filesByKey[key]) filesByKey[key] = [];
      filesByKey[key].push(value.name);
    } else if (key === 'userInfo') {
      upstreamData.set('userInfo', value);
    } else {
      meta[key] = value;
    }
  }

  // E-Mail ermitteln: aus mitgeschicktem userInfo (Frequenzumrichter) oder aus den Formularfeldern
  let clientUserInfo = null;
  if (upstreamData.get('userInfo')) {
    try {
      clientUserInfo = JSON.parse(upstreamData.get('userInfo'));
    } catch {
      return err('FORM_INVALID');
    }
    if (!clientUserInfo || typeof clientUserInfo !== 'object' || Array.isArray(clientUserInfo)) {
      return err('FORM_INVALID');
    }
  }
  const uploadEmail = normalizeEmail(
    (clientUserInfo && clientUserInfo.email) || meta['sf_email'] || meta['email'] || ''
  );
  if (!uploadEmail) {
    return err('EMAIL_INVALID');
  }
  if (clientUserInfo) {
    clientUserInfo.email = uploadEmail;
    upstreamData.set('userInfo', JSON.stringify(clientUserInfo));
  }

  if (!upstreamData.get('userInfo') && Object.keys(meta).length > 0) {
    const name = [
      meta['sf_vorname'] || meta['vorname'] || '',
      meta['sf_nachname'] || meta['nachname'] || '',
    ].filter(Boolean).join(' ');
    const userInfo = {
      email: uploadEmail,
      name,
      ...meta,
      // Bleibt ein String (kommagetrennt), damit sich fuer den Hub bei Einzeluploads nichts aendert.
      ...(filesByKey['sf_pruefbericht_datei'] ? { sf_pruefbericht_dateiname: filesByKey['sf_pruefbericht_datei'].join(', ') } : {}),
      ...(filesByKey[PB_QUOTATION_FIELD] ? { sf_angebot_dateiname: filesByKey[PB_QUOTATION_FIELD].join(', ') } : {}),
    };
    // Geprüfte Adresse gewinnt gegen ein gleichnamiges Formularfeld aus ...meta
    userInfo.email = uploadEmail;
    upstreamData.set('userInfo', JSON.stringify(userInfo));
  }

  if (queueType === PB_QUEUE && upstreamData.get('userInfo')) {
    const info = JSON.parse(upstreamData.get('userInfo'));
    if (PB_PAID_ANLIEGEN.includes(info.sf_anliegen)) {
      if (isCompletePbOrder(info)) {
        info.anfrageart = 'verbindliche Beauftragung';
        info.verbindlicheBeauftragung = true;
      } else {
        markNonBinding(info);
      }
      upstreamData.set('userInfo', JSON.stringify(info));
    }
  }

  if (NON_BINDING_QUEUES.includes(queueType)) {
    const info = upstreamData.get('userInfo') ? JSON.parse(upstreamData.get('userInfo')) : { email: uploadEmail };
    if (isCompleteOrder(info)) {
      info.anfrageart = 'verbindliche Beauftragung';
      info.verbindlicheBeauftragung = true;
    } else {
      markNonBinding(info);
    }
    upstreamData.set('userInfo', JSON.stringify(info));
  }

  // S-03 Stufe 2: Kontingent je IP und je E-Mail (Stunde/Tag), atomar in Vercel KV.
  // Erst hier, nach allen Pruefungen: Fehlversuche verbrauchen kein Kontingent.
  const quota = await checkUploadQuota({ store: kv, ip: clientIp, email: uploadEmail, limits, secret: rateLimitSecret() });
  if (!quota.ok) {
    return limitError(quota);
  }

  const idempotencyKey = readIdempotencyKey(request);
  if (!idempotencyKey) {
    // Aeltere, noch zwischengespeicherte Formularskripte senden keinen Schluessel: Upload trotzdem zulassen.
    console.warn('[upload] Idempotency-Key fehlt oder ungueltig', JSON.stringify({ queueType }));
  }
  const upstreamHeaders = {
    'x-api-key': apiKey,
    'x-upload-email': uploadEmail,
    'x-upload-client-ip': clientIp,
  };
  if (idempotencyKey) upstreamHeaders['Idempotency-Key'] = idempotencyKey;

  // Backend-Grenze: hoechstens 10 Textfelder zu je 16 KiB. An das Backend geht nur userInfo als Textfeld.
  const userInfoText = upstreamData.get('userInfo');
  if (typeof userInfoText === 'string' && new TextEncoder().encode(userInfoText).length > MAX_USERINFO_BYTES) {
    return err('FORM_INVALID', 'Die Angaben im Formular sind zu umfangreich.');
  }

  let finalInfo = {};
  try { finalInfo = JSON.parse(upstreamData.get('userInfo') || '{}'); } catch { finalInfo = {}; }
  const route = upstreamRouteFor(queueType, finalInfo);
  if (!route.url) {
    return err('FORM_INVALID', 'Ungültiger Dokumenttyp.');
  }
  if (route.workflow === 'ai-analysis' || route.workflow === 'quotation-coverage') {
    // KI-Route: userInfo mit email, optional fullName und language (Backend-Handoff 17.12.2026)
    if (finalInfo.name && !finalInfo.fullName) finalInfo.fullName = finalInfo.name;
    finalInfo.language = 'de';
    finalInfo.email = uploadEmail;
    upstreamData.set('userInfo', JSON.stringify(finalInfo));
  }

  let upstream;
  try {
    upstream = await fetch(
      route.url,
      {
        method: 'POST',
        headers: upstreamHeaders,
        body: upstreamData,
        // Begrenzte Wartezeit (remediation 7): Vercel beendet Edge-Antworten ohnehin nach 25 s
        signal: upstreamTimeoutSignal(),
      }
    );
  } catch {
    return err('UPSTREAM_UNAVAILABLE');
  }

  // Antwort des Backends nie ungefiltert weitergeben (keine internen Fehlertexte im Browser).
  // Protokolliert werden nur Queue, Status, Zaehler und ein geprueft unbedenklicher Fehlercode:
  // keine E-Mail, keine IP, keine Dateinamen, keine Formularinhalte.
  const result = await upstream.text().catch(() => '');
  if (upstream.ok) {
    // HTTP 200 kann einzelne oder alle Dateien als fehlgeschlagen melden (Handoff 17.12.2026).
    const outcome = readUpstreamOutcome(result);
    if (outcome.failed > 0) {
      console.error('[upload] Backend meldet fehlgeschlagene Dateien', JSON.stringify({ queueType, status: upstream.status, accepted: outcome.accepted, failed: outcome.failed }));
      return err(outcome.accepted > 0 ? 'UPLOAD_PARTIAL' : 'UPSTREAM_REJECTED');
    }
    if (!outcome.parsed) {
      console.warn('[upload] Backend-Antwort ohne lesbares JSON', JSON.stringify({ queueType, status: upstream.status }));
    }
    console.log('[upload] angenommen', JSON.stringify({ queueType, workflow: route.workflow, status: upstream.status, pendingVerification: outcome.pendingVerification }));
    return new Response(JSON.stringify({ ok: true, pendingVerification: outcome.pendingVerification }), {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const upstreamCode = readUpstreamCode(result);
  const code = mapUpstreamError(upstream.status, upstreamCode);
  console.error('[upload] Backend lehnt ab', JSON.stringify({ queueType, workflow: route.workflow, status: upstream.status, upstreamCode, code }));
  if (upstream.status === 401) {
    // Schluessel selbst nie loggen; nur der Hinweis fuer das Team
    console.error('[upload] ALARM: HUB_API_KEY wird vom Backend abgelehnt (401). Vercel-Variable und LANDING_PAGE_UPLOAD_API_KEY abgleichen.');
  }
  if (upstreamCode === 'CLIENT_IP_REQUIRED' || upstreamCode === 'UPLOAD_IDENTITY_MISMATCH' || upstreamCode === 'UPLOAD_CONFIRMATION_EMAIL_FAILED') {
    console.error('[upload] ALARM: Backend-Vertrag verletzt', JSON.stringify({ queueType, upstreamCode }));
  }
  return err(code, undefined, readRetryAfter(upstream.headers.get('retry-after')));
}
