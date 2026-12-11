/**
 * api/_upload-errors.js — Fehlercodes fuer /api/upload.
 *
 * Der Browser bekommt immer { error, code }: eine kurze deutsche Meldung und einen stabilen Code.
 * Die Formularseiten uebersetzen den Code in Meldung + Loesungsvorschlag (assets/js/upload-form.js).
 * Antworten des Hub-Backends werden NIE ungefiltert weitergegeben: nur ein bekannter errorCode
 * wird uebernommen, alles andere wird zu einem allgemeinen Code.
 *
 * Bekannte Backend-Codes (Stand 11.12.2026, Sha): PDF_REQUIRED (HTTP 400, "Documents must be PDF files.").
 * Weitere Codes bitte hier ergaenzen, sobald das Backend sie dokumentiert.
 */

export const UPLOAD_ERRORS = {
  // Dateien
  PDF_REQUIRED: { status: 400, message: 'Bitte laden Sie Ihre Unterlagen als PDF hoch.' },
  FILE_TYPE: { status: 400, message: 'Dieses Dateiformat können wir nicht verarbeiten.' },
  FILE_TOO_LARGE: { status: 413, message: 'Eine Datei ist zu groß.' },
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
  RATE_LIMIT: { status: 429, message: 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.' },
  // Server und Backend
  SERVER_CONFIG: { status: 500, message: 'Der Upload ist vorübergehend nicht verfügbar.' },
  UPSTREAM_UNAVAILABLE: { status: 502, message: 'Der Dokumenten-Service ist vorübergehend nicht erreichbar.' },
  UPSTREAM_REJECTED: { status: 502, message: 'Der Dokumenten-Service hat die Unterlagen nicht angenommen.' },
};

// Backend-Codes, die 1:1 an den Browser gehen duerfen (Bedeutung bekannt, keine internen Details).
const KNOWN_UPSTREAM_CODES = ['PDF_REQUIRED'];

const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

export function errorResponse(code, message) {
  const def = UPLOAD_ERRORS[code] || UPLOAD_ERRORS.FORM_INVALID;
  return new Response(JSON.stringify({ error: message || def.message, code: UPLOAD_ERRORS[code] ? code : 'FORM_INVALID' }), {
    status: def.status,
    headers: { 'Content-Type': 'application/json' },
  });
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
  if (upstreamCode && KNOWN_UPSTREAM_CODES.includes(upstreamCode)) return upstreamCode;
  if (status === 413) return 'PAYLOAD_TOO_LARGE';
  if (status === 429) return 'RATE_LIMIT';
  if (status >= 500) return 'UPSTREAM_UNAVAILABLE';
  return 'UPSTREAM_REJECTED';
}
