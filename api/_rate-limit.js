/**
 * api/_rate-limit.js — Upload-Limits je IP und je E-Mail-Adresse (Spam-Schutz).
 *
 * - Feste Zeitfenster (Stunde, Tag; UTC), gezaehlt in Vercel KV (Upstash Redis).
 * - Atomar und instanzuebergreifend: ein Lua-Skript prueft ALLE Zaehler und erhoeht sie nur,
 *   wenn keiner ueberschritten waere. Abgelehnte Versuche verbrauchen kein Kontingent.
 * - E-Mail-Adressen werden normalisiert und nur als HMAC-SHA-256 gespeichert (keine Klartexte
 *   im Speicher). IP-Adressen ebenso.
 * - Faellt KV aus (nach einem Wiederholungsversuch), werden Uploads abgewiesen (fail-closed,
 *   HTTP 503) und das Log meldet einen Alarm. Ein Zaehler nur je Instanz waere kein globales Limit.
 * - Fehlgeschlagene Versuche (abgelehnte Dateien, Turnstile, Formfehler) werden je IP gezaehlt;
 *   wer zu viele Fehlversuche hat, wird vor jeder weiteren Pruefung abgewiesen.
 *
 * Startwerte (konfigurierbar per Umgebungsvariable, ganze Zahlen > 0):
 *   UPLOAD_LIMIT_IP_HOUR=10  UPLOAD_LIMIT_IP_DAY=50  UPLOAD_LIMIT_EMAIL_HOUR=5  UPLOAD_LIMIT_EMAIL_DAY=10
 *   UPLOAD_ATTEMPT_LIMIT_IP_HOUR=30  UPLOAD_ATTEMPT_LIMIT_IP_DAY=100  (alle Versuche je IP)
 *   UPLOAD_FAIL_LIMIT_IP_HOUR=10     (fehlgeschlagene Versuche je IP)
 * Schluessel fuer die Hashes: RATE_LIMIT_PEPPER (empfohlen), sonst TURNSTILE_SECRET_KEY.
 */

export const DEFAULT_LIMITS = {
  ipHour: 10,
  ipDay: 50,
  emailHour: 5,
  emailDay: 10,
  attemptIpHour: 30,
  attemptIpDay: 100,
  failIpHour: 10,
};

const ENV_NAMES = {
  ipHour: 'UPLOAD_LIMIT_IP_HOUR',
  ipDay: 'UPLOAD_LIMIT_IP_DAY',
  emailHour: 'UPLOAD_LIMIT_EMAIL_HOUR',
  emailDay: 'UPLOAD_LIMIT_EMAIL_DAY',
  attemptIpHour: 'UPLOAD_ATTEMPT_LIMIT_IP_HOUR',
  attemptIpDay: 'UPLOAD_ATTEMPT_LIMIT_IP_DAY',
  failIpHour: 'UPLOAD_FAIL_LIMIT_IP_HOUR',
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

// Lua: prueft alle Zaehler; nur wenn keiner ueber dem Limit laege, werden die Zaehler mit
// Modus 1 erhoeht (Modus 0 = nur pruefen, z. B. Fehlversuche). ARGV je Schluessel: limit, ttl, modus.
// Rueckgabe: {} bei Erfolg, sonst Liste der 1-basierten Indizes der ueberschrittenen Zaehler.
export const LUA_CHECK_AND_INCR = `
local over = {}
for i = 1, #KEYS do
  local current = tonumber(redis.call('GET', KEYS[i]) or '0')
  if current + 1 > tonumber(ARGV[(i - 1) * 3 + 1]) then table.insert(over, i) end
end
if #over > 0 then return over end
for i = 1, #KEYS do
  if ARGV[(i - 1) * 3 + 3] == '1' then
    local n = redis.call('INCR', KEYS[i])
    if n == 1 then redis.call('EXPIRE', KEYS[i], tonumber(ARGV[(i - 1) * 3 + 2])) end
  end
end
return {}
`;

// Fehlversuch zaehlen (ohne Limitpruefung): INCR + EXPIRE in einem Skript.
export const LUA_INCR = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1])) end
return n
`;

async function evalWithRetry(store, script, keys, args) {
  try {
    return await store.eval(script, keys, args);
  } catch {
    await new Promise((r) => setTimeout(r, 150));
    return store.eval(script, keys, args); // zweiter Fehler wird an den Aufrufer weitergereicht
  }
}


async function enforce(store, counters) {
  let over;
  try {
    const result = await evalWithRetry(
      store,
      LUA_CHECK_AND_INCR,
      counters.map((c) => c.key),
      counters.flatMap((c) => [String(c.limit), String(c.ttl), c.checkOnly ? '0' : '1']),
    );
    over = Array.isArray(result) ? result.map(Number) : [];
  } catch {
    // fail-closed: ohne globalen Zaehler keine Uploads
    console.error('[rate-limit] ALARM: Limit-Speicher (Vercel KV) nicht erreichbar, Uploads werden abgewiesen');
    return { ok: false, unavailable: true, retryAfter: 60, scope: 'store-unavailable' };
  }
  if (!over.length) return { ok: true };
  const hit = over.map((i) => counters[i - 1]);
  const retryAfter = Math.max(...hit.map((c) => c.retryAfter));
  // Ausschlaggebend fuer die Meldung: das Fenster mit der laengsten Wartezeit
  const scope = hit.reduce((a, b) => (b.retryAfter > a.retryAfter ? b : a)).scope;
  return { ok: false, retryAfter, scope };
}

// Stufe 1, vor jeder weiteren Pruefung: alle Versuche je IP (Flutschutz, grosszuegig).
export async function checkAttempts({ store, ip, now = Date.now(), limits = readLimits(), secret }) {
  const ipId = await pseudonym(`ip:${ip}`, secret);
  const h = windowInfo(now, HOUR_S);
  const d = windowInfo(now, DAY_S);
  return enforce(store, [
    { key: `rl:upload:attempt:ip:${ipId}:h:${h.index}`, limit: limits.attemptIpHour, ttl: HOUR_S * 2, retryAfter: h.retryAfter, scope: 'attempt-ip-hour' },
    { key: `rl:upload:attempt:ip:${ipId}:d:${d.index}`, limit: limits.attemptIpDay, ttl: DAY_S * 2, retryAfter: d.retryAfter, scope: 'attempt-ip-day' },
    { key: `rl:upload:fail:ip:${ipId}:h:${h.index}`, limit: limits.failIpHour, ttl: HOUR_S * 2, retryAfter: h.retryAfter, scope: 'fail-ip-hour', checkOnly: true },
  ]);
}

// Fehlversuch je IP zaehlen (abgelehnte Datei, Turnstile, Formfehler). Fehler beim Zaehlen
// aendern die bereits feststehende Ablehnung nicht.
export async function recordFailure({ store, ip, now = Date.now(), secret }) {
  try {
    const ipId = await pseudonym(`ip:${ip}`, secret);
    const h = windowInfo(now, HOUR_S);
    await store.eval(LUA_INCR, [`rl:upload:fail:ip:${ipId}:h:${h.index}`], [String(HOUR_S * 2)]);
  } catch {
    console.error('[rate-limit] ALARM: Fehlversuch konnte nicht gezaehlt werden');
  }
}

// Gesundheitspruefung: EVAL gegen einen festen Schluessel (keine Personendaten).
export async function healthCheck(store) {
  const n = await store.eval(LUA_INCR, ['rl:health:eval'], ['120']);
  return Number.isInteger(Number(n)) && Number(n) >= 1;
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
  ]);
}
