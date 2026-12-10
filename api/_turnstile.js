/**
 * api/_turnstile.js — gemeinsame Turnstile-Pruefung fuer api/upload.js und api/contact.js
 * (Unterstrich: keine eigene Route.) Doku: docs/sicherheit/turnstile.md
 *
 * Diagnose ohne personenbezogene Daten und ohne Secrets: geloggt werden nur Kontext,
 * Fehlercodes von Cloudflare, Hostname und Action des Tokens. Nie Token, Secret oder IP.
 */

export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const clean = (v, max = 60) => String(v ?? '').replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, max);

/**
 * @returns {Promise<{ok: boolean, reachable: boolean}>}
 *   reachable=false: siteverify nicht erreichbar oder keine gueltige Antwort (→ 502)
 *   ok=false, reachable=true: Token abgelehnt (→ 403)
 */
export async function verifyTurnstile({ secret, token, remoteip, context }) {
  let data;
  try {
    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token, ...(remoteip ? { remoteip } : {}) }),
    });
    data = await res.json();
  } catch (e) {
    console.error('[turnstile] siteverify nicht erreichbar', JSON.stringify({ context, error: clean(e && e.name) || 'Error' }));
    return { ok: false, reachable: false };
  }

  if (data && data.success === true) return { ok: true, reachable: true };

  const codes = Array.isArray(data && data['error-codes']) ? data['error-codes'].slice(0, 5).map((c) => clean(c)) : [];
  // Hinweis fuer die Fehlersuche: invalid-input-secret / invalid-input-response deuten auf
  // Sitekey und Secret aus verschiedenen Widgets; timeout-or-duplicate auf ein wiederverwendetes Token.
  console.warn('[turnstile] Token abgelehnt', JSON.stringify({
    context,
    errorCodes: codes,
    hostname: clean(data && data.hostname, 253) || null,
    action: clean(data && data.action) || null,
  }));
  return { ok: false, reachable: true };
}
