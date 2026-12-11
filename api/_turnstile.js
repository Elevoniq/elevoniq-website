/**
 * api/_turnstile.js — gemeinsame Turnstile-Pruefung fuer api/upload.js und api/contact.js
 * (Unterstrich: keine eigene Route.) Doku: docs/sicherheit/turnstile.md
 *
 * Diagnose ohne personenbezogene Daten und ohne Secrets: geloggt werden nur Kontext,
 * Fehlercodes von Cloudflare, Hostname und Action des Tokens. Nie Token, Secret oder IP.
 */

export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const clean = (v, max = 60) => String(v ?? '').replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, max);

// Produktive Hostnamen des Widgets „elevoniq.de“ (www leitet per 308 auf elevoniq.de um,
// bleibt aber zulaessig). Ueberschreibbar mit TURNSTILE_ALLOWED_HOSTNAMES (kommagetrennt).
export const DEFAULT_ALLOWED_HOSTNAMES = ['elevoniq.de', 'www.elevoniq.de'];

// Uebergangsfrist: Seiten, die vor dem Deployment geladen wurden, senden noch kein action-Feld.
// Bis zu diesem Zeitpunkt wird ein fehlendes action nur protokolliert, danach abgelehnt.
export const ACTION_GRACE_UNTIL = Date.parse('2026-12-18T00:00:00Z');

// Offizielle Cloudflare-Test-Secrets beginnen mit 1x, 2x oder 3x; ihre Antworten tragen
// keinen echten Hostnamen. Dann wird nur success geprueft.
const isTestSecret = (secret) => /^[123]x0{10,}/.test(String(secret || ''));

function allowedHostnames() {
  const raw = (typeof process !== 'undefined' && process.env && process.env.TURNSTILE_ALLOWED_HOSTNAMES) || '';
  const list = raw.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  return list.length ? list : DEFAULT_ALLOWED_HOSTNAMES;
}

/**
 * Prueft ein Turnstile-Token serverseitig bei Cloudflare (siteverify). Cloudflare selbst
 * lehnt abgelaufene (> 300 s) und bereits verwendete Tokens ab (timeout-or-duplicate).
 * Zusaetzlich hier: Hostname des Widgets und erwartete action.
 *
 * @returns {Promise<{ok: boolean, reachable: boolean, reason?: string}>}
 *   reachable=false: siteverify nicht erreichbar oder keine gueltige Antwort (→ 502)
 *   ok=false, reachable=true: Token abgelehnt (→ 403)
 */
export async function verifyTurnstile({ secret, token, remoteip, context, expectedAction, now = Date.now() }) {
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

  const hostname = clean(data && data.hostname, 253).toLowerCase() || null;
  const action = clean(data && data.action) || null;

  if (!(data && data.success === true)) {
    const codes = Array.isArray(data && data['error-codes']) ? data['error-codes'].slice(0, 5).map((c) => clean(c)) : [];
    // Hinweis fuer die Fehlersuche: invalid-input-secret / invalid-input-response deuten auf
    // Sitekey und Secret aus verschiedenen Widgets; timeout-or-duplicate auf ein abgelaufenes
    // oder wiederverwendetes Token.
    console.warn('[turnstile] Token abgelehnt', JSON.stringify({ context, errorCodes: codes, hostname, action }));
    return { ok: false, reachable: true, reason: 'rejected' };
  }

  if (!isTestSecret(secret)) {
    if (!hostname || !allowedHostnames().includes(hostname)) {
      console.warn('[turnstile] Hostname nicht erlaubt', JSON.stringify({ context, hostname, action }));
      return { ok: false, reachable: true, reason: 'hostname' };
    }
    if (expectedAction && action !== expectedAction) {
      if (!action && now < ACTION_GRACE_UNTIL) {
        console.warn('[turnstile] action fehlt (Übergang)', JSON.stringify({ context, hostname }));
      } else {
        console.warn('[turnstile] action passt nicht', JSON.stringify({ context, hostname, action, expectedAction }));
        return { ok: false, reachable: true, reason: 'action' };
      }
    }
  }
  return { ok: true, reachable: true };
}
