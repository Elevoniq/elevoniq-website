/**
 * api/_rate-limit.js — Upload-Limits je IP und je E-Mail-Adresse (Spam-Schutz).
 *
 * - Feste Zeitfenster (Stunde, Tag; UTC), gezaehlt in Vercel KV (Upstash Redis).
 * - Atomar und instanzuebergreifend: ein Lua-Skript prueft ALLE Zaehler und erhoeht sie nur,
 *   wenn keiner ueberschritten waere. Abgelehnte Versuche verbrauchen kein Kontingent.
 * - E-Mail-Adressen werden normalisiert und nur als HMAC-SHA-256 gespeichert (keine Klartexte
 *   im Speicher). IP-Adressen ebenso.
 * - Faellt KV aus, greift ein strengerer Zaehler im Arbeitsspeicher der Instanz (halbe Limits)
 *   und ein Alarm im Log: kein unkontrolliertes Durchlassen, aber auch kein Totalausfall.
 *
 * Startwerte (konfigurierbar per Umgebungsvariable, ganze Zahlen > 0):
 *   UPLOAD_LIMIT_IP_HOUR=10  UPLOAD_LIMIT_IP_DAY=50  UPLOAD_LIMIT_EMAIL_HOUR=5  UPLOAD_LIMIT_EMAIL_DAY=10
 *   UPLOAD_ATTEMPT_LIMIT_IP_HOUR=30  (alle Versuche je IP, schuetzt vor Fluten vor jeder Pruefung)
 * Schluessel fuer die Hashes: RATE_LIMIT_PEPPER (empfohlen), sonst TURNSTILE_SECRET_KEY.
 */

export const DEFAULT_LIMITS = {
  ipHour: 10,
  ipDay: 50,
  emailHour: 5,
  emailDay: 10,
  attemptIpHour: 30,
};

const ENV_NAMES = {
  ipHour: 'UPLOAD_LIMIT_IP_HOUR',
  ipDay: 'UPLOAD_LIMIT_IP_DAY',
  emailHour: 'UPLOAD_LIMIT_EMAIL_HOUR',
  emailDay: 'UPLOAD_LIMIT_EMAIL_DAY',
  attemptIpHour: 'UPLOAD_ATTEMPT_LIMIT_IP_HOUR',
};

export const HOUR_S = 3_600;
export const DAY_S = 86_400;

export function readLimits(env = process.env) {
  const limits = { ...DEFAULT_LIMITS };
  for (const [key, name] of Object.entries(ENV_NAMES)) {
    const raw = env[name];
    if (raw === undefined || raw === '') continue;
    const n = Number(raw);
    if (Number.isInteger(n) && n > 0 && n < 100_000) limits[key] = n;
    else console.warn('[rate-limit] Ungültiger Wert ignoriert', JSON.stringify({ name }));
  }
  return limits;
}

// Normalisierung nur fuer die Limitpruefung (die Adresse fuer das Backend bleibt unveraendert):
// Kleinschreibung, Plus-Adressen (name+x@) zusammengefasst, bei Gmail Punkte im lokalen Teil
// entfernt und googlemail.com = gmail.com. So zaehlen Varianten derselben Mailbox gemeinsam.
export function normalizeEmailForLimit(email) {
  const value = String(email || '').trim().toLowerCase();
  const at = value.lastIndexOf('@');
  if (at < 1) return value;
  let local = value.slice(0, at);
  let domain = value.slice(at + 1).replace(/\.$/, '');
  const plus = local.indexOf('+');
  if (plus > 0) local = local.slice(0, plus);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}

const encoder = new TextEncoder();
const keyCache = new Map();

async function hmacKey(secret) {
  if (!keyCache.has(secret)) {
    keyCache.set(secret, crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  }
  return keyCache.get(secret);
}

// Pseudonym fuer KV-Schluessel: HMAC-SHA-256, gekuerzt auf 128 Bit (hex).
export async function pseudonym(value, secret) {
  const key = await hmacKey(secret || 'eiq-rate-limit');
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
  let hex = '';
  for (let i = 0; i < 16; i++) hex += sig[i].toString(16).padStart(2, '0');
  return hex;
}

function windowInfo(nowMs, sizeS) {
  const index = Math.floor(nowMs / 1000 / sizeS);
  const endS = (index + 1) * sizeS;
  return { index, retryAfter: Math.max(1, Math.ceil(endS - nowMs / 1000)) };
}

// Lua: prueft alle Zaehler; nur wenn keiner ueber dem Limit laege, werden alle erhoeht.
// Rueckgabe: {} bei Erfolg, sonst Liste der 1-basierten Indizes der ueberschrittenen Zaehler.
export const LUA_CHECK_AND_INCR = `
local over = {}
for i = 1, #KEYS do
  local current = tonumber(redis.call('GET', KEYS[i]) or '0')
  if current + 1 > tonumber(ARGV[(i - 1) * 2 + 1]) then table.insert(over, i) end
end
if #over > 0 then return over end
for i = 1, #KEYS do
  local n = redis.call('INCR', KEYS[i])
  if n == 1 then redis.call('EXPIRE', KEYS[i], tonumber(ARGV[(i - 1) * 2 + 2])) end
end
return {}
`;

// Kontrollierter Notbetrieb, wenn KV nicht erreichbar ist: Zaehler je Instanz, halbe Limits.
const memory = new Map();
function memoryCheckAndIncr(counters, nowMs) {
  for (const [k, v] of memory) if (v.expires <= nowMs) memory.delete(k);
  const over = [];
  counters.forEach((c, i) => {
    const limit = Math.max(1, Math.floor(c.limit / 2));
    const current = memory.get(c.key)?.count || 0;
    if (current + 1 > limit) over.push(i + 1);
  });
  if (over.length) return over;
  for (const c of counters) {
    const entry = memory.get(c.key) || { count: 0, expires: nowMs + c.ttl * 1000 };
    entry.count += 1;
    memory.set(c.key, entry);
  }
  return [];
}

export function _resetMemory() { memory.clear(); }

async function enforce(store, counters, nowMs) {
  let over;
  let degraded = false;
  try {
    const result = await store.eval(
      LUA_CHECK_AND_INCR,
      counters.map((c) => c.key),
      counters.flatMap((c) => [String(c.limit), String(c.ttl)]),
    );
    over = Array.isArray(result) ? result.map(Number) : [];
  } catch {
    degraded = true;
    console.error('[rate-limit] ALARM: Limit-Speicher (Vercel KV) nicht erreichbar, Notbetrieb mit halben Limits je Instanz');
    over = memoryCheckAndIncr(counters, nowMs);
  }
  if (!over.length) return { ok: true, degraded };
  const hit = over.map((i) => counters[i - 1]);
  const retryAfter = Math.max(...hit.map((c) => c.retryAfter));
  // Ausschlaggebend fuer die Meldung: das Fenster mit der laengsten Wartezeit
  const scope = hit.reduce((a, b) => (b.retryAfter > a.retryAfter ? b : a)).scope;
  return { ok: false, retryAfter, scope, degraded };
}

// Stufe 1, vor jeder weiteren Pruefung: alle Versuche je IP (Flutschutz, grosszuegig).
export async function checkAttempts({ store, ip, now = Date.now(), limits = readLimits(), secret }) {
  const ipId = await pseudonym(`ip:${ip}`, secret);
  const h = windowInfo(now, HOUR_S);
  return enforce(store, [
    { key: `rl:upload:attempt:ip:${ipId}:h:${h.index}`, limit: limits.attemptIpHour, ttl: HOUR_S * 2, retryAfter: h.retryAfter, scope: 'attempt-ip-hour' },
  ], now);
}

// Stufe 2, direkt vor der Weiterleitung ans Backend: angenommene Uploads je IP und je E-Mail.
// Fehlversuche (falsches Format, Tippfehler) verbrauchen deshalb kein Kontingent.
export async function checkUploadQuota({ store, ip, email, now = Date.now(), limits = readLimits(), secret }) {
  const ipId = await pseudonym(`ip:${ip}`, secret);
  const mailId = await pseudonym(`mail:${normalizeEmailForLimit(email)}`, secret);
  const h = windowInfo(now, HOUR_S);
  const d = windowInfo(now, DAY_S);
  return enforce(store, [
    { key: `rl:upload:ip:${ipId}:h:${h.index}`, limit: limits.ipHour, ttl: HOUR_S * 2, retryAfter: h.retryAfter, scope: 'ip-hour' },
    { key: `rl:upload:ip:${ipId}:d:${d.index}`, limit: limits.ipDay, ttl: DAY_S * 2, retryAfter: d.retryAfter, scope: 'ip-day' },
    { key: `rl:upload:mail:${mailId}:h:${h.index}`, limit: limits.emailHour, ttl: HOUR_S * 2, retryAfter: h.retryAfter, scope: 'email-hour' },
    { key: `rl:upload:mail:${mailId}:d:${d.index}`, limit: limits.emailDay, ttl: DAY_S * 2, retryAfter: d.retryAfter, scope: 'email-day' },
  ], now);
}
