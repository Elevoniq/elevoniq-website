/**
 * api/_upload-errors.js — Fehlercodes fuer /api/upload.
 *
 * Der Browser bekommt immer { error, code }: eine kurze deutsche Meldung und einen stabilen Code.
 * Die Formularseiten uebersetzen den Code in Meldung + Loesungsvorschlag (assets/js/upload-form.js).
 * Antworten des Hub-Backends werden NIE ungefiltert weitergegeben: nur ein bekannter errorCode
 * wird uebernommen, alles andere wird zu einem allgemeinen Code.
 *
 * Backend-Codes laut "Backend error codes" (Shaheryar, 11.12.2026), Routen
 * /api/v1/landing-page-documents/upload/:queueType. Viele Fehler liefern errorCode "?":
 * dann entscheidet der HTTP-Status. message des Backends ist nur fuer Entwickler und wird
 * nie angezeigt.
 *
 * Ergaenzt 17.12.2026 nach dem Backend-Handoff (landing-page-frontend-api-handoff): E-Mail-Bestaetigung
 * (pending_verification), Pflicht-Header x-upload-client-ip, Idempotency-Key, Virenpruefung,
 * Bestaetigungs- und Sperrlimits, Teilfehler in HTTP-200-Antworten.
 */

export const UPLOAD_ERRORS = {
  // Dateien
  PDF_REQUIRED: { status: 400, message: 'Bitte laden Sie Ihre Unterlagen als PDF hoch.' },
  FILE_TYPE: { status: 400, message: 'Dieses Dateiformat können wir nicht verarbeiten.' },
  FILE_TOO_LARGE: { status: 413, message: 'Eine Datei ist größer als 4 MB.' },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'Die Dateien sind insgesamt zu groß.' },
  TOO_MANY_FILES: { status: 400, message: 'Es wurden zu viele Dateien ausgewählt.' },
  FILE_REQUIRED: { status: 400, message: 'Bitte wählen Sie eine Datei aus.' },
  COVERAGE_FILES: { status: 400, message: 'Für den Angebotsabgleich brauchen wir genau einen Prüfbericht und genau ein Angebot.' },
  PDF_ACTIVE_CONTENT: { status: 400, message: 'Das PDF enthält aktive Inhalte und wurde abgelehnt.' },
  // Formular
  EMAIL_INVALID: { status: 400, message: 'Bitte geben Sie eine gültige E-Mail-Adresse an.' },
  FORM_INVALID: { status: 400, message: 'Die Anfrage konnte nicht verarbeitet werden.' },
  // Sicherheit und Last
  TURNSTILE_MISSING: { status: 400, message: 'Sicherheitsprüfung fehlt.' },
  TURNSTILE_FAILED: { status: 403, message: 'Sicherheitsprüfung fehlgeschlagen.' },
  TURNSTILE_UNAVAILABLE: { status: 502, message: 'Sicherheitsprüfung derzeit nicht erreichbar.' },
  ORIGIN_DENIED: { status: 403, message: 'Anfragen von dieser Quelle werden nicht akzeptiert.' },
  RATE_LIMIT: { status: 429, message: 'Zu viele Uploads in dieser Stunde. Bitte versuchen Sie es später erneut.' },
  RATE_LIMIT_DAY: { status: 429, message: 'Für heute sind keine weiteren Uploads möglich.' },
  RATE_LIMIT_UNAVAILABLE: { status: 503, message: 'Der Upload ist vorübergehend nicht möglich.' },
  RATE_LIMIT_SHORT: { status: 429, message: 'Zu viele Uploads in kurzer Zeit. Bitte warten Sie eine Minute.' },
  UPLOAD_IN_PROGRESS: { status: 409, message: 'Ihr Upload wird noch verarbeitet.' },
  PENDING_CONFIRMATION_LIMIT: { status: 429, message: 'Für diese E-Mail-Adresse warten bereits mehrere Uploads auf Bestätigung.' },
  UPLOAD_BLOCKED: { status: 429, message: 'Uploads sind vorübergehend gesperrt.' },
  // Virenpruefung im Backend
  UPLOAD_INFECTED: { status: 422, message: 'In einer Datei wurde Schadsoftware gefunden. Nichts wurde gespeichert.' },
  VIRUS_SCAN_UNAVAILABLE: { status: 503, message: 'Die Virenprüfung ist gerade nicht verfügbar. Nichts wurde gespeichert.' },
  // Wiederholung
  UPLOAD_PARTIAL: { status: 502, message: 'Ein Teil der Dateien konnte nicht gespeichert werden.' },
  IDEMPOTENCY_CONFLICT: { status: 409, message: 'Die Wiederholung passt nicht zum ersten Versuch.' },
  // Server und Backend
  SERVER_CONFIG: { status: 500, message: 'Der Upload ist vorübergehend nicht verfügbar.' },
  UPSTREAM_UNAVAILABLE: { status: 502, message: 'Der Dokumenten-Service ist vorübergehend nicht erreichbar.' },
  UPSTREAM_REJECTED: { status: 502, message: 'Der Dokumenten-Service hat die Unterlagen nicht angenommen.' },
};

// Backend-Codes, die der Kunde selbst beheben oder abwarten kann -> eigener Code mit Loesungsvorschlag.
// Fehler auf unserer Seite (CLIENT_IP_REQUIRED, UPLOAD_IDENTITY_MISMATCH) -> SERVER_CONFIG, Alarm im Log.
// Alle anderen (u. a. COVERAGE_FILES_REQUIRED, "?") -> allgemeine Meldung, Details nur im Log.
const UPSTREAM_CODE_MAP = {
  PDF_REQUIRED: 'PDF_REQUIRED',
  DOCUMENT_TOO_LARGE: 'FILE_TOO_LARGE',
  UPLOAD_LIMIT_EXCEEDED: 'TOO_MANY_FILES',
  UPLOAD_RATE_LIMIT_EXCEEDED: 'RATE_LIMIT',
  DAILY_ANALYSIS_LIMIT: 'RATE_LIMIT_DAY',
  PENDING_CONFIRMATION_LIMIT: 'PENDING_CONFIRMATION_LIMIT',
  UPLOAD_BLOCKED: 'UPLOAD_BLOCKED',
  UPLOAD_INFECTED: 'UPLOAD_INFECTED',
  VIRUS_SCAN_UNAVAILABLE: 'VIRUS_SCAN_UNAVAILABLE',
  UPLOAD_IN_PROGRESS: 'UPLOAD_IN_PROGRESS',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  CUSTOMER_EMAIL_REQUIRED: 'EMAIL_INVALID',
  CLIENT_IP_REQUIRED: 'SERVER_CONFIG',
  UPLOAD_CONFIRMATION_EMAIL_FAILED: 'UPSTREAM_UNAVAILABLE',
  UPLOAD_IDENTITY_MISMATCH: 'SERVER_CONFIG',
};

const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

export function errorResponse(code, message, retryAfter) {
  const def = UPLOAD_ERRORS[code] || UPLOAD_ERRORS.FORM_INVALID;
  const body = { error: message || def.message, code: UPLOAD_ERRORS[code] ? code : 'FORM_INVALID' };
  const headers = { 'Content-Type': 'application/json' };
  const seconds = Number(retryAfter);
  if ((def.status === 429 || def.status === 503) && Number.isInteger(seconds) && seconds > 0) {
    body.retryAfter = seconds;
    headers['Retry-After'] = String(seconds);
  }
  return new Response(JSON.stringify(body), { status: def.status, headers });
}

// Retry-After des Backends uebernehmen: nur ganze Sekunden (1 bis 1 Tag), sonst nichts.
export function readRetryAfter(value) {
  const n = Number(String(value || '').trim());
  return Number.isInteger(n) && n > 0 && n <= 86_400 ? n : undefined;
}

// Liest einen errorCode aus der Backend-Antwort, ohne deren Text weiterzugeben.
// Gibt nur Codes im Format A-Z/0-9/_ zurueck (sicher fuer Logs), sonst null.
export function readUpstreamCode(bodyText) {
  if (typeof bodyText !== 'string' || bodyText.length === 0 || bodyText.length > 16384) return null;
  try {
    const body = JSON.parse(bodyText);
    const candidate = body && (body.errorCode || body.code || (body.error && body.error.code));
    return typeof candidate === 'string' && CODE_PATTERN.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

// Wertet eine erfolgreiche Backend-Antwort (HTTP 2xx) aus, ohne ihre Inhalte weiterzugeben.
// KI-Routen liefern documents[], die E-Mail-Review-Route files[]; jede Datei kann einzeln scheitern.
// pending_verification: Verarbeitung startet erst nach Bestaetigung der E-Mail-Adresse.
export function readUpstreamOutcome(bodyText) {
  const outcome = { parsed: false, accepted: 0, failed: 0, pendingVerification: false };
  if (typeof bodyText !== 'string' || bodyText.length === 0 || bodyText.length > 262144) return outcome;
  let body;
  try { body = JSON.parse(bodyText); } catch { return outcome; }
  if (!body || typeof body !== 'object') return outcome;
  outcome.parsed = true;
  const isPending = (v) => typeof v === 'string' && v.toLowerCase() === 'pending_verification';
  if (isPending(body.status)) outcome.pendingVerification = true;
  const entries = Array.isArray(body.documents) ? body.documents : Array.isArray(body.files) ? body.files : [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    if (typeof entry.status === 'string' && entry.status.toLowerCase() === 'failed') outcome.failed += 1;
    else outcome.accepted += 1;
    if (isPending(entry.status)) outcome.pendingVerification = true;
  }
  return outcome;
}

// Ordnet eine abgelehnte Backend-Antwort einem eigenen Code zu.
export function mapUpstreamError(status, upstreamCode) {
  if (upstreamCode && Object.prototype.hasOwnProperty.call(UPSTREAM_CODE_MAP, upstreamCode)) return UPSTREAM_CODE_MAP[upstreamCode];
  if (status === 401) return 'SERVER_CONFIG'; // HUB_API_KEY passt nicht zum Backend: Team alarmieren
  if (status === 413) return 'FILE_TOO_LARGE';
  if (status === 429) return 'RATE_LIMIT';
  if (status === 422) return 'UPSTREAM_REJECTED';
  if (status >= 500) return 'UPSTREAM_UNAVAILABLE';
  return 'UPSTREAM_REJECTED';
}
