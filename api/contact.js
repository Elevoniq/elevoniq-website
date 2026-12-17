/**
 * api/contact.js — ElevonIQ Buchungsformular Backend
 * Muster: api/upload.js (Validierung, Turnstile, Rate-Limit, CORS, kein PII-Logging)
 * Env-Vars: EMAIL_SEND_API_KEY, CONTACT_MAIL_TO, TURNSTILE_SECRET_KEY, CONTACT_AUTOREPLY
 */

import { kv } from '@vercel/kv';
import { verifyTurnstile } from './_turnstile.js';

export const config = { runtime: 'edge' };

const ALLOWED_ORIGINS = [
  'https://elevoniq.de',
  'https://www.elevoniq.de',
];

// Allowlist gültiger Produktkennungen — angreiferkontrollierter Wert
const ALLOWED_PRODUCTS = [
  'gefaehrdungsbeurteilung',
  'zustandsbericht',
  'betriebskontrolle',
  'wartungsvertrag-ausschreiben',
  'modernisierung',
  'smart-flap',
  'all-inclusive',
  'sonstiges',
];

// Produkte, deren Anfrage eine Beratungsanfrage ist: nur Name und E-Mail sind Pflicht
const CONTACT_ONLY_PRODUCTS = ['sonstiges', 'smart-flap'];

// Leistungsmodell Betriebskontrolle / Aufzugswärter (Auswahlfeld, Allowlist)
const LEISTUNGSMODELLE = {
  'full-service': 'Aufzugswärter Full-Service',
  'app': 'ElevonIQ To Go App',
  'unklar': 'Noch unklar, bitte beraten',
};

const QUICK_CHECK_MAX = 4000;

// Zeitlimits fuer den Mailversand. Edge Functions muessen innerhalb von 25 s antworten;
// Hauptmail und Bestaetigungsmail zusammen bleiben deutlich darunter.
const SEND_TIMEOUT_MS = 15000;
const AUTOREPLY_TIMEOUT_MS = 5000;

/**
 * Diagnose fuer fehlgeschlagene Antworten von hub-backend, ohne personenbezogene Daten
 * und ohne Secrets: nur HTTP-Status sowie errorClass/errorCode (bereinigt, gekuerzt).
 * Freitext (message, stack) wird bewusst nicht geloggt, weil er Empfaengeradressen enthalten kann.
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
} // Übergabetext des SMART FLAP Quick Checks

const RATE_LIMIT = 5;              // max. Anfragen pro IP pro Fenster
const RATE_LIMIT_WINDOW_S = 3_600; // 60 Minuten

function err(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// S-03: IP-basiertes Fixed-Window-Rate-Limiting (60 min) via Vercel KV
async function checkRateLimit(ip) {
  const windowKey = Math.floor(Date.now() / (RATE_LIMIT_WINDOW_S * 1000));
  const key = `rl:contact:${ip}:${windowKey}`;
  try {
    const count = await kv.incr(key);
    if (count === 1) {
      await kv.expire(key, RATE_LIMIT_WINDOW_S * 2);
    }
    return count <= RATE_LIMIT;
  } catch {
    // KV nicht konfiguriert: Turnstile übernimmt als Fallback
    console.warn('[contact-rate-limit] KV nicht konfiguriert — Fallback auf Turnstile');
    return true;
  }
}

function buildMailBody(fields) {
  const lines = [
    `Produkt: ${fields.produkt}`,
    fields.leistungsmodell ? `Leistungsmodell: ${LEISTUNGSMODELLE[fields.leistungsmodell]}` : null,
    `Name: ${fields.name}`,
    `E-Mail: ${fields.email}`,
    fields.telefon ? `Telefon: ${fields.telefon}` : null,
    fields.unternehmen ? `Unternehmen: ${fields.unternehmen}` : null,
    fields.anzahl_aufzuege ? `Anzahl Aufzüge: ${fields.anzahl_aufzuege}` : null,
    fields.standort ? `Standort: ${fields.standort}` : null,
    fields.leistungsempfaenger ? `Leistungsempfänger: ${fields.leistungsempfaenger}` : null,
    fields.leistungsempfaenger_anschrift ? `Anschrift Leistungsempfänger: ${fields.leistungsempfaenger_anschrift}` : null,
    fields.rechnungsempfaenger ? `Rechnungsempfänger: ${fields.rechnungsempfaenger}` : null,
    fields.baujahr ? `Baujahr Aufzug(e): ${fields.baujahr}` : null,
    fields.vertragsende ? `Aktuelles Vertragsende: ${fields.vertragsende}` : null,
    fields.nachricht ? `\nNachricht:\n${fields.nachricht}` : null,
    fields.quick_check ? `\nAngaben aus dem SMART FLAP Quick Check ([A] Kundenangaben, [B] automatisch abgeleitete Modellannahmen; keine Prognose):\n${fields.quick_check}` : null,
  ].filter(Boolean);
  return lines.join('\n');
}

function buildAutoreplyBody(fields) {
  return (
    `Sehr geehrte Dame, sehr geehrter Herr ${fields.name},\n\n` +
    `vielen Dank für Ihre Anfrage. Wir haben Ihre Nachricht erhalten und melden uns in der Regel innerhalb von 24 Stunden (Werktage) bei Ihnen.\n\n` +
    `Falls Sie Fragen haben oder Ihre Anfrage ergänzen möchten, antworten Sie einfach auf diese E-Mail.\n\n` +
    `Mit freundlichen Grüßen\nElevonIQ GmbH\nanfragen@elevoniq.de`
  );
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
  // Referer nur nach exakter Herkunft vergleichen (startsWith liesse elevoniq.de.example.com zu)
  let refererOrigin = '';
  try { refererOrigin = referer ? new URL(referer).origin : ''; } catch { refererOrigin = ''; }
  const refererAllowed = ALLOWED_ORIGINS.includes(refererOrigin);

  if (!originAllowed && !refererAllowed) {
    return err(403, 'Anfragen von dieser Quelle werden nicht akzeptiert.');
  }

  const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  if (!clientIp) {
    return err(400, 'Anfrage konnte nicht verarbeitet werden.');
  }

  const rateLimitOk = await checkRateLimit(clientIp);
  if (!rateLimitOk) {
    return err(429, 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.');
  }

  const emailSendKey = process.env.EMAIL_SEND_API_KEY;
  const mailTo = process.env.CONTACT_MAIL_TO || 'anfragen@elevoniq.de';
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  const autoreply = process.env.CONTACT_AUTOREPLY === '1';

  if (!emailSendKey || !turnstileSecret) {
    return err(500, 'Serverkonfiguration unvollständig.');
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return err(400, 'Ungültiges Formular-Format.');
  }

  // Honeypot: wird von echten Nutzern nicht ausgefüllt
  const honeypot = formData.get('website') || '';
  if (honeypot.trim() !== '') {
    // Stille 200-Antwort — Bot-Aktivität nicht bestätigen
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Turnstile-Verifizierung
  const turnstileToken = formData.get('cf-turnstile-response') || '';
  if (!turnstileToken) {
    console.warn('[turnstile] Token fehlt', JSON.stringify({ context: 'contact' }));
    return err(400, 'Sicherheitsverifikation fehlt. Bitte Seite neu laden und erneut versuchen.');
  }

  const turnstile = await verifyTurnstile({ secret: turnstileSecret, token: turnstileToken, remoteip: clientIp, context: 'contact', expectedAction: 'contact' });
  if (!turnstile.reachable) {
    return err(502, 'Sicherheitsverifikation konnte nicht geprüft werden. Bitte erneut versuchen.');
  }

  if (!turnstile.ok) {
    return err(403, 'Sicherheitsverifikation fehlgeschlagen. Bitte Seite neu laden und erneut versuchen.');
  }

  // Feldextraktion und Validierung (kein PII im Log)
  const raw = {
    produkt:             (formData.get('produkt') || '').trim(),
    name:                (formData.get('name') || '').trim(),
    email:               (formData.get('email') || '').trim(),
    telefon:             (formData.get('telefon') || '').trim(),
    unternehmen:         (formData.get('unternehmen') || '').trim(),             // nur SMART FLAP
    anzahl_aufzuege:     (formData.get('anzahl_aufzuege') || '').trim(),
    standort:            (formData.get('standort') || '').trim(),
    leistungsempfaenger: (formData.get('leistungsempfaenger') || '').trim(),
    leistungsempfaenger_anschrift: (formData.get('leistungsempfaenger_anschrift') || '').trim(),
    rechnungsempfaenger: (formData.get('rechnungsempfaenger') || '').trim(),
    baujahr:             (formData.get('baujahr') || '').trim(),             // nur Modernisierung
    vertragsende:        (formData.get('vertragsende') || '').trim(),        // nur Wartungsvertrag ausschreiben
    nachricht:           (formData.get('nachricht') || '').trim(),
    leistungsmodell:     (formData.get('leistungsmodell') || '').trim(),      // nur Betriebskontrolle
    // Übergabe aus dem SMART FLAP Quick Check (Steuerzeichen außer Zeilenumbruch entfernen)
    quick_check:         (formData.get('quick_check') || '').replace(/\r\n?/g, '\n').replace(/[^\S\n ]|[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').trim(),
  };

  // Produkt-Allowlist
  if (!ALLOWED_PRODUCTS.includes(raw.produkt)) {
    return err(400, 'Ungültiges Produktfeld.');
  }

  // Leistungsmodell: nur bekannte Werte, sonst ignorieren (optionales Feld)
  if (!Object.prototype.hasOwnProperty.call(LEISTUNGSMODELLE, raw.leistungsmodell)) {
    raw.leistungsmodell = '';
  }

  // Pflichtfelder
  if (!raw.name || raw.name.length < 2) {
    return err(400, 'Bitte geben Sie Ihren Namen an.');
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!raw.email || !emailRegex.test(raw.email)) {
    return err(400, 'Bitte geben Sie eine gültige E-Mail-Adresse an.');
  }

  // Weitere Pflichtfelder der Anfrageformulare (auf allen Seiten mit * markiert)
  if (!CONTACT_ONLY_PRODUCTS.includes(raw.produkt)) {
    const missing = [];
    if (!raw.anzahl_aufzuege) missing.push('Anzahl Aufzüge');
    if (!raw.standort) missing.push('Standort der Anlage(n)');
    if (!raw.leistungsempfaenger) missing.push('Leistungsempfänger');
    if (!raw.leistungsempfaenger_anschrift) missing.push('Anschrift Leistungsempfänger');
    if (missing.length) {
      return err(400, `Bitte füllen Sie alle Pflichtfelder aus: ${missing.join(', ')}.`);
    }
    // Anschrift mit PLZ (4 oder 5 Ziffern) und Ort
    if (!/(^|\D)\d{4,5}\s+\S/.test(raw.leistungsempfaenger_anschrift)) {
      return err(400, 'Bitte geben Sie die Anschrift des Leistungsempfängers mit PLZ und Ort an.');
    }
  }

  // Längen-Limits (kein PII-Logging bei Überschreitung)
  if (raw.name.length > 200 || raw.email.length > 254 || raw.nachricht.length > 5000
    || raw.telefon.length > 100 || raw.unternehmen.length > 300 || raw.anzahl_aufzuege.length > 100 || raw.standort.length > 500
    || raw.leistungsempfaenger.length > 300 || raw.leistungsempfaenger_anschrift.length > 500 || raw.rechnungsempfaenger.length > 300
    || raw.baujahr.length > 100 || raw.vertragsende.length > 100
    || raw.quick_check.length > QUICK_CHECK_MAX) {
    return err(400, 'Ein Feld überschreitet die maximale Länge.');
  }

  const subject = `Neue Anfrage: ${raw.produkt}${raw.quick_check ? ' (Quick Check)' : ''} — ElevonIQ`;
  const body = buildMailBody(raw);

  // Mail senden über hub-backend (Azure Communication Services, Absender DoNotReply@elevoniq.de)
  let sendOk = false;
  try {
    const hubResp = await fetch('https://hub-backend.elevoniq.de/api/v1/emails/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': emailSendKey,
      },
      body: JSON.stringify({
        to: mailTo,
        replyTo: raw.email,
        subject,
        body: { text: body },
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    sendOk = hubResp.ok;
    if (!sendOk) {
      console.error('[contact] Mailversand abgelehnt', JSON.stringify({ produkt: raw.produkt, ...(await describeUpstream(hubResp)) }));
    }
  } catch (e) {
    // Netzwerkfehler oder Zeitueberschreitung — nur Fehlertyp loggen
    console.error('[contact] Mailversand nicht erreichbar', JSON.stringify({ produkt: raw.produkt, error: (e && e.name) || 'Error' }));
    return err(502, 'Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es per E-Mail.');
  }

  if (!sendOk) {
    return err(502, 'Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es per E-Mail.');
  }

  // Automatische Bestätigungsmail (opt-in via Env-Var)
  if (autoreply) {
    try {
      await fetch('https://hub-backend.elevoniq.de/api/v1/emails/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': emailSendKey,
        },
        body: JSON.stringify({
          to: raw.email,
          replyTo: 'anfragen@elevoniq.de',
          subject: 'Ihre Anfrage bei ElevonIQ ist eingegangen',
          body: { text: buildAutoreplyBody(raw) },
        }),
        signal: AbortSignal.timeout(AUTOREPLY_TIMEOUT_MS),
      });
    } catch {
      // Autoreply-Fehler ist nicht kritisch — Hauptmail wurde gesendet
      console.warn('[contact] Autoreply-Versand fehlgeschlagen');
    }
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
