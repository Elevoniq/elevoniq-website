import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Upload-Limits je IP und E-Mail (api/_rate-limit.js) und ihr Einsatz in api/upload.js.
// Vercel KV wird durch einen Speicher ersetzt, der die Semantik des Lua-Skripts nachbildet
// (alle pruefen, nur dann alle erhoehen). Kein Netz.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@vercel/kv") {
      return { url: "data:text/javascript,export const kv = globalThis.__kvFake;", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

function fakeStore() {
  const data = new Map();
  return {
    data,
    calls: 0,
    failing: false,
    async eval(script, keys, args) {
      this.calls++;
      if (this.failing === true || (typeof this.failing === "number" && this.failing-- > 0)) throw new Error("KV down");
      if (!script.includes("local over")) {
        // LUA_INCR
        const n = (data.get(keys[0]) || 0) + 1;
        data.set(keys[0], n);
        return n;
      }
      const over = [];
      keys.forEach((k, i) => { if ((data.get(k) || 0) + 1 > Number(args[i * 3])) over.push(i + 1); });
      if (over.length) return over;
      keys.forEach((k, i) => { if (args[i * 3 + 2] === "1") data.set(k, (data.get(k) || 0) + 1); });
      return [];
    },
  };
}
globalThis.__kvFake = fakeStore();

const RL = await import("../api/_rate-limit.js");
const { default: handler } = await import("../api/upload.js");

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a]);
let ipCounter = 0;

function request({ ip, email = "verwaltung@example.com", file = true } = {}) {
  const form = new FormData();
  if (file) form.append("sf_pruefbericht_datei", new File([PDF], "bericht.pdf", { type: "application/pdf" }));
  form.append("sf_email", email);
  form.append("cf-turnstile-response", "token");
  form.append("queueType", "assessment-report");
  return new Request("https://elevoniq.de/api/upload", {
    method: "POST",
    headers: { origin: "https://elevoniq.de", "x-forwarded-for": ip || `198.51.100.${++ipCounter}` },
    body: form,
  });
}

async function withEnv(run, { upstream } = {}) {
  const env = { ...process.env };
  const orig = globalThis.fetch;
  const logs = [];
  const origErr = console.error, origWarn = console.warn;
  console.error = (...a) => logs.push(a.join(" "));
  console.warn = (...a) => logs.push(a.join(" "));
  process.env.HUB_API_KEY = "dummy-hub-key";
  process.env.TURNSTILE_SECRET_KEY = "turnstile-secret";
  const forwarded = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: true, hostname: "elevoniq.de", action: "upload" }), { status: 200 });
    forwarded.push(init);
    return upstream ? upstream() : new Response("{}", { status: 201 });
  };
  globalThis.__kvFake = Object.assign(globalThis.__kvFake, { failing: false });
  globalThis.__kvFake.data.clear();
  try {
    await run({ forwarded, logs: () => logs.join("\n"), store: globalThis.__kvFake });
  } finally {
    process.env = env;
    globalThis.fetch = orig;
    console.error = origErr;
    console.warn = origWarn;
  }
}

test("Startwerte und Konfiguration per Umgebungsvariable", () => {
  assert.deepEqual(RL.readLimits({}), { ipHour: 10, ipDay: 50, emailHour: 5, emailDay: 10, attemptIpHour: 30, attemptIpDay: 100, failIpHour: 10 });
  const l = RL.readLimits({ UPLOAD_LIMIT_EMAIL_DAY: "25", UPLOAD_LIMIT_IP_HOUR: "abc", UPLOAD_LIMIT_IP_DAY: "-3" });
  assert.equal(l.emailDay, 25);
  assert.equal(l.ipHour, 10, "ungültige Werte werden ignoriert");
  assert.equal(l.ipDay, 50);
});

test("E-Mail-Normalisierung: Varianten derselben Mailbox zählen gemeinsam", () => {
  const n = RL.normalizeEmailForLimit;
  assert.equal(n("  Max.Muster+angebot@GMAIL.com "), "maxmuster@gmail.com");
  assert.equal(n("max.muster@googlemail.com"), "maxmuster@gmail.com");
  assert.equal(n("Hausverwaltung+anlage7@Firma.de"), "hausverwaltung@firma.de");
  assert.equal(n("vor.name@firma.de"), "vor.name@firma.de", "Punkte nur bei Gmail entfernen");
});

test("Speicherung datenschutzfreundlich: keine Klartext-E-Mail oder -IP in den Schlüsseln", async () => {
  await withEnv(async ({ store }) => {
    const res = await handler(request({ ip: "203.0.113.77", email: "erika@example.com" }));
    assert.equal(res.status, 201);
    const keys = [...store.data.keys()].join(" ");
    assert.doesNotMatch(keys, /erika|example|203\.0\.113/);
    assert.match(keys, /rl:upload:mail:[0-9a-f]{32}:d:\d+/);
    assert.match(keys, /rl:upload:ip:[0-9a-f]{32}:h:\d+/);
  });
});

test("5 Uploads je E-Mail und Stunde, dann 429 mit Retry-After bis zum Fensterende", async () => {
  await withEnv(async ({ forwarded }) => {
    for (let i = 0; i < 5; i++) assert.equal((await handler(request({ email: `Kunde+${i}@Example.com` }))).status, 201);
    const res = await handler(request({ email: "kunde@example.com" }));
    assert.equal(res.status, 429);
    const body = await res.json();
    assert.equal(body.code, "RATE_LIMIT");
    const ra = Number(res.headers.get("Retry-After"));
    const expected = 3600 - (Math.floor(Date.now() / 1000) % 3600);
    assert.ok(Math.abs(ra - expected) <= 2, `Retry-After ${ra}, erwartet ~${expected}`);
    assert.equal(body.retryAfter, ra);
    assert.equal(forwarded.length, 5, "der sechste Upload erreicht das Backend nicht");
  });
});

test("10 Uploads je E-Mail und Tag (über mehrere Stunden)", async () => {
  await withEnv(async () => {
    const start = Date.UTC(2026, 11, 11, 6, 30);
    const store = globalThis.__kvFake;
    const limits = RL.readLimits({});
    for (let i = 0; i < 10; i++) {
      const r = await RL.checkUploadQuota({ store, ip: `192.0.2.${i}`, email: "a@b.de", now: start + Math.floor(i / 5) * 3600_000, limits, secret: "s" });
      assert.equal(r.ok, true, `Upload ${i + 1}`);
    }
    const r = await RL.checkUploadQuota({ store, ip: "192.0.2.99", email: "a@b.de", now: start + 3 * 3600_000, limits, secret: "s" });
    assert.equal(r.ok, false);
    assert.equal(r.scope, "email-day");
    assert.equal(r.retryAfter, Math.ceil((Date.UTC(2026, 11, 12) - (start + 3 * 3600_000)) / 1000));
  });
});

test("Tageslimit: eigene Meldung RATE_LIMIT_DAY", async () => {
  await withEnv(async () => {
    process.env.UPLOAD_LIMIT_EMAIL_DAY = "2";
    await handler(request({ email: "x@firma.de" }));
    await handler(request({ email: "x@firma.de" }));
    const res = await handler(request({ email: "x@firma.de" }));
    assert.equal(res.status, 429);
    assert.equal((await res.json()).code, "RATE_LIMIT_DAY");
  });
});

test("Hausverwaltung: mehrere Mitarbeitende hinter einer IP, 10 Uploads je Stunde und 50 je Tag", async () => {
  await withEnv(async () => {
    const ip = "203.0.113.200";
    for (let i = 0; i < 10; i++) assert.equal((await handler(request({ ip, email: `ma${i % 3}@verwaltung.de` }))).status, 201, `Upload ${i + 1}`);
    const res = await handler(request({ ip, email: "ma9@verwaltung.de" }));
    assert.equal(res.status, 429);
  });
});

test("Fehlversuche (z. B. fehlende Datei) verbrauchen kein Upload-Kontingent", async () => {
  await withEnv(async () => {
    const ip = "203.0.113.150";
    for (let i = 0; i < 8; i++) assert.equal((await handler(request({ ip, file: false }))).status, 400);
    for (let i = 0; i < 5; i++) assert.equal((await handler(request({ ip }))).status, 201, `Upload ${i + 1}`);
  });
});

test("Abgelehnte Uploads erhöhen keine Zähler (alles oder nichts)", async () => {
  await withEnv(async ({ store }) => {
    const limits = { ...RL.DEFAULT_LIMITS, emailHour: 1 };
    await RL.checkUploadQuota({ store, ip: "192.0.2.1", email: "m@x.de", limits, secret: "s" });
    const before = new Map(store.data);
    const r = await RL.checkUploadQuota({ store, ip: "192.0.2.1", email: "m@x.de", limits, secret: "s" });
    assert.equal(r.ok, false);
    assert.deepEqual([...store.data], [...before], "IP-Zähler wurden nicht erhöht");
  });
});

test("Flutschutz: mehr als 30 Versuche je IP und Stunde werden vor jeder Prüfung abgewiesen", async () => {
  await withEnv(async ({ forwarded }) => {
    process.env.UPLOAD_LIMIT_IP_HOUR = "100";
    process.env.UPLOAD_LIMIT_IP_DAY = "100";
    process.env.UPLOAD_LIMIT_EMAIL_HOUR = "100";
    process.env.UPLOAD_LIMIT_EMAIL_DAY = "100";
    const ip = "203.0.113.250";
    for (let i = 0; i < 30; i++) assert.equal((await handler(request({ ip, email: `k${i}@firma.de` }))).status, 201, `Versuch ${i + 1}`);
    const res = await handler(request({ ip }));
    assert.equal(res.status, 429);
    assert.ok(Number(res.headers.get("Retry-After")) > 0);
    assert.equal(forwarded.length, 30);
  });
});

test("Fehlversuche: nach 10 abgelehnten Versuchen je IP und Stunde wird jede weitere Anfrage sofort abgewiesen", async () => {
  await withEnv(async ({ forwarded }) => {
    const ip = "203.0.113.251";
    for (let i = 0; i < 10; i++) assert.equal((await handler(request({ ip, file: false }))).status, 400, `Fehlversuch ${i + 1}`);
    const res = await handler(request({ ip }));
    assert.equal(res.status, 429, "auch ein gültiger Upload ist jetzt gesperrt");
    assert.equal((await res.json()).code, "RATE_LIMIT");
    assert.equal(forwarded.length, 0);
    assert.equal((await handler(request({ ip: "203.0.113.252" }))).status, 201, "andere IPs nicht betroffen");
  });
});

test("Fehlversuche aus fremder Herkunft werden ebenfalls gezählt", async () => {
  await withEnv(async ({ store }) => {
    const req = new Request("https://elevoniq.de/api/upload", { method: "POST", headers: { origin: "https://evil.example", "x-forwarded-for": "203.0.113.253" }, body: "x" });
    assert.equal((await handler(req)).status, 403);
    assert.ok([...store.data.keys()].some((k) => k.startsWith("rl:upload:fail:ip:")));
  });
});

test("Tagesgrenze für Versuche je IP (100)", async () => {
  await withEnv(async ({ store }) => {
    const limits = RL.readLimits({});
    const base = Date.UTC(2026, 11, 11, 0, 5);
    let blocked;
    for (let i = 0; i < 101; i++) {
      const r = await RL.checkAttempts({ store, ip: "192.0.2.50", now: base + Math.floor(i / 30) * 3600_000, limits, secret: "s" });
      if (!r.ok) { blocked = { i, r }; break; }
    }
    assert.equal(blocked.i, 100);
    assert.equal(blocked.r.scope, "attempt-ip-day");
  });
});

test("KV-Ausfall: fail-closed mit 503, Retry-After und Alarm; kein Upload erreicht das Backend", async () => {
  await withEnv(async ({ store, logs, forwarded }) => {
    store.failing = true;
    const res = await handler(request({ email: "notfall@firma.de" }));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("Retry-After"), "60");
    assert.equal((await res.json()).code, "RATE_LIMIT_UNAVAILABLE");
    assert.equal(forwarded.length, 0);
    assert.match(logs(), /ALARM: Limit-Speicher \(Vercel KV\) nicht erreichbar, Uploads werden abgewiesen/);
    assert.doesNotMatch(logs(), /notfall@firma\.de/);
  });
});

test("KV-Aussetzer: ein Wiederholungsversuch, danach normaler Betrieb", async () => {
  await withEnv(async ({ store, forwarded }) => {
    store.failing = 1; // nur der erste Aufruf schlaegt fehl
    const res = await handler(request());
    assert.equal(res.status, 201);
    assert.equal(forwarded.length, 1);
  });
});

test("Gesamtgröße: Content-Length über 4.500.000 Byte wird vor dem Parsen abgewiesen", async () => {
  await withEnv(async ({ forwarded }) => {
    const req = request();
    const big = new Request(req, { headers: new Headers([...req.headers, ["content-length", "4500001"]]) });
    const res = await handler(big);
    assert.equal(res.status, 413);
    assert.equal((await res.json()).code, "PAYLOAD_TOO_LARGE");
    assert.equal(forwarded.length, 0);
  });
});

test("Gesamtgröße: Dateien zusammen über 4 MiB werden abgewiesen", async () => {
  await withEnv(async ({ forwarded }) => {
    const form = new FormData();
    for (const n of ["a", "b"]) {
      const bytes = new Uint8Array(2_200_000); bytes.set(PDF);
      form.append("sf_pruefbericht_datei", new File([bytes], `${n}.pdf`, { type: "application/pdf" }));
    }
    form.append("sf_email", "k@firma.de");
    form.append("cf-turnstile-response", "token");
    form.append("queueType", "assessment-report");
    const res = await handler(new Request("https://elevoniq.de/api/upload", { method: "POST", headers: { origin: "https://elevoniq.de", "x-forwarded-for": "198.51.100.200" }, body: form }));
    assert.equal(res.status, 413);
    assert.equal(forwarded.length, 0);
  });
});

test("Health-Check: EVAL ok -> 200, Ausfall -> 503 ohne Details", async () => {
  const { default: health } = await import("../api/health-rate-limit.js");
  await withEnv(async ({ store }) => {
    let res = await health(new Request("https://elevoniq.de/api/health-rate-limit"));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.eval, true);
    assert.deepEqual(Object.keys(body).sort(), ["eval", "kv", "pepper"]);
    store.failing = true;
    res = await health(new Request("https://elevoniq.de/api/health-rate-limit"));
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { kv: "unavailable", eval: false });
  });
});

test("Backend-429: Retry-After des Backends wird bereinigt weitergegeben", async () => {
  await withEnv(async () => {
    const res = await handler(request());
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("Retry-After"), "42");
    assert.equal((await res.json()).code, "RATE_LIMIT_SHORT");
  }, { upstream: () => new Response(JSON.stringify({ errorCode: "UPLOAD_RATE_LIMIT_EXCEEDED", status: 429 }), { status: 429, headers: { "Retry-After": "42" } }) });
  await withEnv(async () => {
    const res = await handler(request());
    assert.equal(res.headers.get("Retry-After"), null, "ungültige Werte werden verworfen");
  }, { upstream: () => new Response("{}", { status: 429, headers: { "Retry-After": "Fri, 31 Dec 1999 23:59:59 GMT<script>" } }) });
});

test("Lua-Skript: prüft erst alle Zähler, erhöht nur ohne Überschreitung und setzt TTL", () => {
  const lua = RL.LUA_CHECK_AND_INCR;
  const firstIncr = lua.indexOf("INCR");
  const lastGet = lua.lastIndexOf("'GET'");
  assert.ok(lastGet < firstIncr, "GET-Schleife vor INCR-Schleife");
  assert.match(lua, /if #over > 0 then return over end/);
  assert.match(lua, /'EXPIRE'/);
  assert.match(lua, /ARGV\[\(i - 1\) \* 3 \+ 3\] == '1'/, "Modus nur pruefen / erhoehen");
});
