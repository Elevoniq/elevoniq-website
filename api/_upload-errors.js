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
 */

export const UPLOAD_ERRORS = {
  // Dateien
  PDF_REQUIRED: { status: 400, message: 'Bitte laden Sie Ihre Unterlagen als PDF hoch.' },
  FILE_TYPE: { status: 400, message: 'Dieses Dateiformat können wir nicht verarbeiten.' },
  FILE_TOO_LARGE: { status: 413, message: 'Eine Datei ist größer als 4 MB.' },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'Die Dateien sind insgesamt zu groß.' },
  TOO_MANY_FILES: { status: 400, message: 'Es wurden zu viele Dateien ausgewählt.' },
  FILE_REQUIRED: { status: 400, message: 'Bitte wählen Sie eine Datei aus.' },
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
  // Server und Backend
  SERVER_CONFIG: { status: 500, message: 'Der Upload ist vorübergehend nicht verfügbar.' },
  UPSTREAM_UNAVAILABLE: { status: 502, message: 'Der Dokumenten-Service ist vorübergehend nicht erreichbar.' },
  UPSTREAM_REJECTED: { status: 502, message: 'Der Dokumenten-Service hat die Unterlagen nicht angenommen.' },
};

// Backend-Codes, die der Kunde selbst beheben kann -> eigener Code mit Loesungsvorschlag.
// Alle anderen (u. a. UPLOAD_IDENTITY_MISMATCH, IDEMPOTENCY_CONFLICT, COVERAGE_FILES_REQUIRED,
// "?") sind Fehler auf unserer Seite: allgemeine Meldung, Details nur im Log.
const UPSTREAM_CODE_MAP = {
  PDF_REQUIRED: 'PDF_REQUIRED',
  DOCUMENT_TOO_LARGE: 'FILE_TOO_LARGE',
  UPLOAD_LIMIT_EXCEEDED: 'TOO_MANY_FILES',
  UPLOAD_RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_SHORT',
  UPLOAD_IN_PROGRESS: 'UPLOAD_IN_PROGRESS',
  CUSTOMER_EMAIL_REQUIRED: 'EMAIL_INVALID',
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

// Ordnet eine abgelehnte Backend-Antwort einem eigenen Code zu.
export function mapUpstreamError(status, upstreamCode) {
  if (upstreamCode && Object.prototype.hasOwnProperty.call(UPSTREAM_CODE_MAP, upstreamCode)) return UPSTREAM_CODE_MAP[upstreamCode];
  if (status === 401) return 'SERVER_CONFIG'; // HUB_API_KEY passt nicht zum Backend: Team alarmieren
  if (status === 413) return 'FILE_TOO_LARGE';
  if (status === 429) return 'RATE_LIMIT_SHORT';
  if (status >= 500) return 'UPSTREAM_UNAVAILABLE';
  return 'UPSTREAM_REJECTED';
}
