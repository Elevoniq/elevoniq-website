/**
 * api/health-rate-limit.js — Betriebspruefung fuer den Limit-Speicher (Vercel KV).
 * GET liefert { kv: "ok", eval: true } oder HTTP 503 { kv: "unavailable" }.
 * Fuehrt ein Lua-Skript (EVAL) auf einem festen Schluessel aus; keine Personendaten,
 * keine Konfiguration oder Fehlerdetails in der Antwort.
 */
import { kv } from '@vercel/kv';
import { healthCheck } from './_rate-limit.js';

export const config = { runtime: 'edge' };

export default async function handler(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  try {
    const ok = await healthCheck(kv);
    return new Response(JSON.stringify({ kv: ok ? 'ok' : 'unexpected', eval: ok, pepper: Boolean(process.env.RATE_LIMIT_PEPPER) }), { status: ok ? 200 : 503, headers });
  } catch {
    console.error('[rate-limit] ALARM: Health-Check EVAL fehlgeschlagen');
    return new Response(JSON.stringify({ kv: 'unavailable', eval: false }), { status: 503, headers });
  }
}
