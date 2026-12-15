// Lokaler Test des Apps Scripts mit nachgebildeten Apps-Script-Diensten und simulierten Search-Console-Antworten.
import vm from "node:vm";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const code = readFileSync(new URL("../docs/seo/seo-master-sheet/Code.gs", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../docs/seo/seo-master-sheet/appsscript.json", import.meta.url), "utf8"));

const DATES = ["2026-12-07", "2026-12-08", "2026-12-09"];
let latestIdx = 2;

function gscRows(body, opts) {
  const dims = (body.dimensions || []).join(",");
  const prev = body.endDate < "2026-12-01" && body.startDate > "2026-01-01" && dims !== "date" && dims !== "date,page" && body.endDate !== DATES[latestIdx];
  if (dims === "date" && body.startDate < "2026-06-01")
    return [opts.gscStart || "2025-09-01"].concat(DATES).map((d) => ({ keys: [d], clicks: 1, impressions: 10, ctr: 0.1, position: 5 }));
  if (dims === "date") return DATES.slice(0, latestIdx + 1).map((d) => ({ keys: [d], clicks: 1, impressions: 10, ctr: 0.1, position: 5 }));
  if (dims === "") return [{ clicks: prev ? 8 : 20, impressions: prev ? 2000 : 3500, ctr: prev ? 0.004 : 0.0057, position: prev ? 9 : 8 }];
  if (dims === "page") return [
    { keys: ["https://elevoniq.de/einzelleistungen/angebotspruefung/"], clicks: prev ? 1 : 3, impressions: prev ? 400 : 619, ctr: prev ? 0.0025 : 0.0048, position: prev ? 9.2 : 8.5 },
    { keys: ["https://elevoniq.de/betreiberpflichten/"], clicks: 11, impressions: 2250, ctr: 0.0049, position: 7.1 },
    ...(prev ? [] : [{ keys: ["https://elevoniq.de/neue-seite/"], clicks: 0, impressions: 5, ctr: 0, position: 30 }]),
  ];
  if (dims === "page,query") {
    if (opts.paging) return body.startRow === 0
      ? Array.from({ length: 25000 }, (_, i) => ({ keys: ["https://elevoniq.de/x/", "q" + i], clicks: 0, impressions: 1, ctr: 0, position: 50 }))
      : [{ keys: ["https://elevoniq.de/x/", "letzte"], clicks: 0, impressions: 1, ctr: 0, position: 50 }];
    return [
      { keys: ["https://elevoniq.de/betreiberpflichten/", "betreiberpflichten aufzug"], clicks: 5, impressions: 900, ctr: 0.0056, position: 6.4 },
      { keys: ["https://elevoniq.de/betreiberpflichten/schaubild/", "betreiberpflichten aufzug"], clicks: 0, impressions: 120, ctr: 0, position: 18.0 },
      { keys: ["https://elevoniq.de/einzelleistungen/angebotspruefung/", "aufzug angebot prüfen"], clicks: 2, impressions: 80, ctr: 0.025, position: 7.9 },
      { keys: ["https://elevoniq.de/", "ElevonIQ"], clicks: 6, impressions: 40, ctr: 0.15, position: 1.2 },
      { keys: ["https://elevoniq.de/laufende-betreuung/elevator-hub/", "elevator-hub login"], clicks: 2, impressions: 10, ctr: 0.2, position: 1.0 },
    ];
  }
  if (dims === "date,page") {
    const out = [];
    if (opts.manyHistory) for (const d of DATES) if (d >= body.startDate && d <= body.endDate)
      for (let i = 0; i < 400; i++) out.push({ keys: [d, "https://elevoniq.de/p" + i + "/"], clicks: 0, impressions: 1, ctr: 0, position: 20 });
    for (const d of DATES) if (d >= body.startDate && d <= body.endDate) out.push({ keys: [d, "https://elevoniq.de/betreiberpflichten/"], clicks: 1, impressions: 30, ctr: 0.0333, position: 7 });
    return out;
  }
  return [];
}


// ── GA4-Simulation ──────────────────────────────────────────────────────────
// GA4 liefert Pfade ohne abschließenden Slash (produktiv beobachtet), GSC mit Slash
const GA4_PAGES = {
  "/einzelleistungen/pruefbericht-check": { cur: 40, prev: 30 },
  "/": { cur: 100, prev: 90 },
  "/betreiberpflichten": { cur: 20, prev: 0 },
};
const GA4P = (p) => (p === "/" ? "/" : p.replace(/\/$/, ""));
// [landingPage, eventName, count]
const GA4_EVENTS = [
  [GA4P("/einzelleistungen/pruefbericht-check/"), "page_view", 80], [GA4P("/einzelleistungen/pruefbericht-check/"), "form_start", 5],
  [GA4P("/einzelleistungen/pruefbericht-check/"), "form_submit", 3], [GA4P("/einzelleistungen/pruefbericht-check/"), "pruefbericht_cta_click", 6],
  [GA4P("/einzelleistungen/pruefbericht-check/"), "form_submit_kontakt", 2], [GA4P("/einzelleistungen/pruefbericht-check/"), "form_upload_fehler", 1],
  ["/", "form_submit_kontakt", 1], ["/", "smart_flap_lead_submit", 1], ["/", "neues_event", 2],
  [GA4P("/betreiberpflichten/"), "betreiberpflichten_cta_click", 4], [GA4P("/betreiberpflichten/"), "form_submit_kontakt", 1],
];
// Erfolgreiche Anfragen: [landingPage, pagePath (Ort des Ereignisses), count]
const GA4_SUCCESS = [
  [GA4P("/einzelleistungen/pruefbericht-check/"), "/einzelleistungen/pruefbericht-check/", 2],
  ["/", "/laufende-betreuung/smart-flap/", 1],
  [GA4P("/betreiberpflichten/"), "/einzelleistungen/angebotspruefung/", 1],
];
function ga4Response(body, opts) {
  const dims = (body.dimensions || []).map((d) => d.name);
  const mets = (body.metrics || []).map((m) => m.name);
  const ranges = body.dateRanges;
  const multi = ranges.length > 1;
  const f = body.dimensionFilter && body.dimensionFilter.filter;
  const rows = [];
  const push = (dv, mv, rangeName) => rows.push({ dimensionValues: dv.concat(multi ? [rangeName] : []).map((value) => ({ value: String(value) })),
    metricValues: mv.map((value) => ({ value: String(value) })) });
  const factor = (rn) => (rn === "prev" ? 0.5 : 1);
  for (const r of ranges) {
    const rn = r.name || "date_range_0";
    if (dims.includes("customEvent:produkt")) {
      if (opts.ga4NoProdukt) return { code: 400, body: { error: { status: "INVALID_ARGUMENT", message: "Field customEvent:produkt is not a valid dimension." } } };
      push([GA4P("/einzelleistungen/pruefbericht-check/"), "pruefbericht-check"], [2 * factor(rn)], rn);
      continue;
    }
    if (dims.join() === "date") {   // Datenbeginn
      push([(opts.ga4Start || "2025-01-01").replace(/-/g, "")], [3], rn);
      push(["20261208"], [20], rn);
      continue;
    }
    if (mets.some((m) => m.startsWith("sessionKeyEventRate:"))) {
      if (opts.ga4NoKeyEvent) return { code: 400, body: { error: { status: "INVALID_ARGUMENT", message: "form_submit_kontakt is not a key event." } } };
      const rate = (v) => (opts.ga4CrZero ? 0 : v);
      const tot = Object.keys(GA4_PAGES).reduce((a, p) => a + GA4_PAGES[p][rn === "prev" ? "prev" : "cur"], 0);
      if (dims.length === 0) push([], [tot, rate(rn === "prev" ? 0.015 : 0.02)], rn);
      else for (const p of Object.keys(GA4_PAGES)) {
        const ses = GA4_PAGES[p][rn === "prev" ? "prev" : "cur"];
        if (ses) push([p], [ses, rate(p === "/" ? 0.01 : 0.05)], rn);   // GA4 lässt Zeilen mit nur Nullen weg
      }
      if (dims.length && opts.slashVariant) push(["/betreiberpflichten/"], [5, rate(0.2)], rn);
      continue;
    }
    if (dims[0] === "date") {
      if (opts.manyHistory) {
        const days = ["20261207", "20261208", "20261209"].filter((d) => d.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") >= r.startDate && d.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") <= r.endDate);
        for (const d of days) for (let i = 0; i < 400; i++) push([d, "/p" + i + "/"], mets.includes("eventCount") ? [0] : [1, 1, 1], rn);
        continue;
      }
      push(["20261212", "/"], mets.includes("eventCount") ? [1] : [10, 8, 5], rn);
      push(["20261213", "/"], mets.includes("eventCount") ? [0] : [12, 9, 6], rn);
      continue;
    }
    const sess = (p) => Math.round(GA4_PAGES[p][rn === "prev" ? "prev" : "cur"]);
    if (dims.length === 0) {
      const tot = Object.keys(GA4_PAGES).reduce((s, p) => s + sess(p), 0);
      push([], mets.map((m) => (m === "sessions" ? tot : m === "totalUsers" ? tot - 10 : m === "newUsers" ? 50 : m === "engagedSessions" ? Math.round(tot / 2) : m === "userEngagementDuration" ? tot * 30 : 4 * factor(rn))), rn);
    } else if (dims.join() === "landingPage") {
      for (const p of Object.keys(GA4_PAGES)) push([p], mets.map((m) => (m === "sessions" ? sess(p) : m === "totalUsers" ? sess(p) - 1 : m === "newUsers" ? 5 : m === "engagedSessions" ? Math.round(sess(p) / 2) : m === "userEngagementDuration" ? sess(p) * 30 : 1)), rn);
      if (opts.slashVariant) push(["/betreiberpflichten/"], mets.map((m) => (m === "sessions" ? 5 : m === "totalUsers" ? 5 : m === "newUsers" ? 5 : m === "engagedSessions" ? 5 : m === "userEngagementDuration" ? 50 : 0)), rn);
    } else if (dims.join() === "landingPage,eventName") {
      for (const [p, e, c] of GA4_EVENTS) push([GA4P(p), e], [c * factor(rn)], rn);
    } else if (dims.join() === "landingPage,pagePath") {
      for (const [p, pp, c] of GA4_SUCCESS) push([GA4P(p), GA4P(pp)], [c * factor(rn)], rn);
    } else if (dims[1] === "sessionDefaultChannelGroup") {
      if (mets.includes("eventCount")) {
        push([GA4P("/betreiberpflichten/"), "Organic Search", "google", "organic"], [1], rn);
        push([GA4P("/einzelleistungen/pruefbericht-check/"), "Referral", "chatgpt.com", "referral"], [2], rn);
      } else {
        push([GA4P("/betreiberpflichten/"), "Organic Search", "google", "organic"], [15, 14, 9], rn);
        push([GA4P("/betreiberpflichten/"), "Organic Search", "bing", "organic"], [3, 3, 1], rn);
        push([GA4P("/einzelleistungen/pruefbericht-check/"), "Referral", "chatgpt.com", "referral"], [5, 5, 4], rn);
        push(["/", "Direct", "(direct)", "(none)"], [100, 90, 40], rn);
      }
    }
  }
  return { code: 200, body: { dimensionHeaders: dims.concat(multi ? ["dateRange"] : []).map((name) => ({ name })),
    metricHeaders: mets.map((name) => ({ name })), rows, rowCount: rows.length } };
}

function makeEnv(opts = {}) {
  const sheets = new Map();
  const calls = [];
  const responses = (opts.responses || []).slice();
  const makeSheet = (name) => {
    const data = [];
    const sh = {
      name, data, maxRows: 1000, maxCols: 26,
      getMaxRows() { return this.maxRows; }, getMaxColumns() { return this.maxCols; },
      insertRowsAfter(after, n) { this.maxRows += n; }, insertColumnsAfter(after, n) { this.maxCols += n; },
      clearContents() { data.length = 0; },
      getLastRow() { let n = data.length; while (n > 0 && !data[n - 1]) n--; return n; },
      appendRow(row) { const n = this.getLastRow(); if (n + 1 > this.maxRows) this.maxRows = n + 1; data[n] = row.slice(); },
      deleteRows(start, count) { data.splice(start - 1, count); },
      getRange(r, c, nr = 1, nc = 1) {
        if (r + nr - 1 > sh.maxRows || c + nc - 1 > sh.maxCols)
          throw new Error("Exception: The coordinates of the range are outside the dimensions of the sheet.");
        return {
          setValues(v) { v.forEach((row, i) => { data[r - 1 + i] = data[r - 1 + i] || []; row.forEach((x, j) => { data[r - 1 + i][c - 1 + j] = x; }); }); return this; },
          getValues() { return Array.from({ length: nr }, (_, i) => (data[r - 1 + i] || []).slice(c - 1, c - 1 + nc)); },
          getValue() { return (data[r - 1] || [])[c - 1]; },
          setFontWeight() { return this; }, setNumberFormat() { return this; }, setBackground(b) { sh.bg = b; return this; },
        };
      },
      getDataRange() { return this.getRange(1, 1, this.getLastRow(), Math.max(0, ...data.map((r) => (r ? r.length : 0)))); },
      setFrozenRows() {},
    };
    sheets.set(name, sh);
    return sh;
  };
  const ss = { getSheetByName: (n) => sheets.get(n) || null, insertSheet: (n) => makeSheet(n) };
  const triggers = [];
  const ctx = {
    console, Map, Set, Math, JSON, Date, String, Number,
    Logger: { log() {} },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => ({ alert() {}, createMenu: () => ({ addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: {
      sleep() {},
      formatDate(d, tz, f) {
        const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
        if (f === "yyyy-MM-dd") return `${p.year}-${p.month}-${p.day}`;
        if (f === "yyyy-MM-dd HH:mm") return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
        return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
      },
    },
    ScriptApp: {
      getOAuthToken: () => "ya29.SECRET-TOKEN",
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: (fn) => ({ timeBased: () => ({ everyDays: () => ({ atHour: (h) => ({ create: () => triggers.push({ getHandlerFunction: () => fn, hour: h }) }) }) }) }),
    },
    UrlFetchApp: {
      fetch(url, opt) {
        const body = JSON.parse(opt.payload);
        calls.push({ url, body, auth: opt.headers.Authorization });
        if (responses.length) { const r = responses.shift(); return { getResponseCode: () => r.code, getContentText: () => r.text }; }
        const isGa4 = url.startsWith("https://analyticsdata.googleapis.com/");
        if (opts.failWith && (!opts.failOnly || (opts.failOnly === "ga4") === isGa4))
          return { getResponseCode: () => opts.failWith.code, getContentText: () => opts.failWith.text };
        if (isGa4) { const r = ga4Response(body, opts); return { getResponseCode: () => r.code, getContentText: () => JSON.stringify(r.body) }; }
        const rows = gscRows(body, opts);
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(rows.length ? { rows } : {}) };
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, sheets, calls, triggers, opts };
}
const statusOf = (env) => Object.fromEntries(env.sheets.get("Status").data.map((r) => [r[0], r[1]]));

test("Vollständiger Lauf: alle Blätter, Status OK, Zeiträume, neue Seite", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  for (const n of ["Status", "Uebersicht", "Seiten", "Suchanfragen_je_Seite", "Ueberschneidungen", "Verlauf_Seiten_taeglich", "Protokoll", "Datenbeschreibung"]) assert.ok(env.sheets.has(n), n);
  const st = statusOf(env);
  assert.equal(st.Status, "OK");
  assert.equal(st["Daten bis einschließlich"], "2026-12-09");
  assert.notEqual(st["Letzte erfolgreiche Aktualisierung"], "–");
  const pages = env.sheets.get("Seiten").data;
  assert.deepEqual([...new Set(pages.slice(1).map((r) => r[0]))], ["7 Tage", "28 Tage", "90 Tage"]);
  assert.ok(pages.some((r) => r[3] === "https://elevoniq.de/neue-seite/"));
  const r28 = pages.find((r) => r[0] === "28 Tage");
  assert.deepEqual([r28[1], r28[2]], ["2026-11-12", "2026-12-09"]);
});

test("Marke / Nicht-Marke und Übersicht inkl. anonymisiertem Rest", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const q = env.sheets.get("Suchanfragen_je_Seite").data;
  const brand = (s) => q.find((r) => r[4] === s)[5];
  assert.equal(brand("ElevonIQ"), "Marke");
  assert.equal(brand("elevator-hub login"), "Marke");
  assert.equal(brand("betreiberpflichten aufzug"), "Nicht-Marke");
  const ov = env.sheets.get("Uebersicht").data.filter((r) => r[0] === "28 Tage");
  const seg = Object.fromEntries(ov.map((r) => [r[3], r]));
  assert.deepEqual(Object.keys(seg), ["Gesamt", "Marke", "Nicht-Marke", "Nicht zuordenbar (anonymisiert)"]);
  assert.equal(seg.Marke[5], 50);               // 40 + 10 Impressionen
  assert.equal(seg["Nicht-Marke"][5], 1100);    // 900 + 120 + 80
  assert.equal(seg["Nicht zuordenbar (anonymisiert)"][5], 3500 - 1150);
  assert.equal(seg.Gesamt[4], 20);
});

test("Überschneidungen: Betreiberpflichten vs. Schaubild erkannt", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const ov = env.sheets.get("Ueberschneidungen").data;
  const row = ov.find((r) => r[0] === "28 Tage" && r[1] === "betreiberpflichten aufzug");
  assert.equal(row[3], 2);
  assert.equal(row[4], 1020);
  assert.match(row[6], /betreiberpflichten\/ \(900, Pos\. 6\.4\) \| .*schaubild\/ \(120/);
});

test("Verlauf wächst täglich ohne Doppelungen", () => {
  latestIdx = 1;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const h = env.sheets.get("Verlauf_Seiten_taeglich");
  assert.deepEqual(h.data.slice(1).map((r) => r[0]), ["2026-12-07", "2026-12-08"]);
  latestIdx = 2;
  env.ctx.aktualisieren();
  assert.deepEqual(h.data.slice(1).map((r) => r[0]), ["2026-12-07", "2026-12-08", "2026-12-09"]);
  env.ctx.aktualisieren();
  assert.equal(h.data.length - 1, 3);
  assert.equal(env.sheets.get("Protokoll").data.length - 1, 3);
});

test("Fehler: Status FEHLER, letzte erfolgreiche Aktualisierung bleibt erhalten, kein Token", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const okTime = statusOf(env)["Letzte erfolgreiche Aktualisierung"];
  env.opts.failWith = { code: 403, text: JSON.stringify({ error: { status: "PERMISSION_DENIED", message: "User does not have sufficient permission" } }) };
  assert.throws(() => env.ctx.aktualisieren(), /403/);
  const st = statusOf(env);
  assert.equal(st.Status, "FEHLER");
  assert.equal(st["Letzte erfolgreiche Aktualisierung"], okTime);
  assert.equal(st["Daten bis einschließlich"], "2026-12-09");
  assert.match(st.Meldung, /PERMISSION_DENIED/);
  const all = JSON.stringify([...env.sheets.values()].map((s) => s.data));
  assert.doesNotMatch(all, /SECRET-TOKEN|ya29/);
  assert.equal(env.ctx.safeMessage_(new Error("a Bearer ya29.abc b ya29.xyz")), "a Bearer *** b ***");
});

test("Nur lesender Endpunkt der eigenen Property, dataState final, Token nur im Header", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  for (const c of env.calls.filter((x) => x.url.includes("searchconsole"))) {
    assert.equal(c.url, "https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aelevoniq.de/searchAnalytics/query");
    assert.equal(c.auth, "Bearer ya29.SECRET-TOKEN");
    assert.equal(c.body.dataState, "final");
  }
});

test("Blättern über 25.000 Zeilen; 429 wird wiederholt", () => {
  latestIdx = 2;
  const env = makeEnv({ paging: true, responses: [{ code: 429, text: "{}" }] });
  env.ctx.aktualisieren();
  assert.equal(statusOf(env).Status, "OK");
  assert.ok(env.sheets.get("Suchanfragen_je_Seite").data.some((r) => r[4] === "letzte"));
});

test("Vorzeitraum gleich lang und direkt anschließend", () => {
  const env = makeEnv();
  const day = (s) => Date.parse(s + "T12:00:00Z") / 864e5;
  for (const d of [7, 28, 90]) {
    const r = env.ctx.periodRanges_("2026-12-09", d);
    assert.equal(day(r.current.end) - day(r.current.start) + 1, d);
    assert.equal(day(r.previous.end) - day(r.previous.start) + 1, d);
    assert.equal(day(r.current.start) - day(r.previous.end), 1);
  }
});

test("Trigger: genau einer, täglich 6 Uhr; Verbindungstest verändert nichts", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.einrichten();
  env.ctx.einrichten();
  assert.equal(env.triggers.length, 1);
  assert.equal(env.triggers[0].hour, 6);
  const env2 = makeEnv();
  assert.match(env2.ctx.verbindungTesten(), /Verbindung OK.*2026-12-09/);
  assert.equal(env2.sheets.size, 0);
});

test("Keine öffentliche Schnittstelle; nur die vorgesehenen, lesenden Scopes", () => {
  assert.doesNotMatch(code, /function do(Get|Post)\b/);
  assert.deepEqual(manifest.oauthScopes.slice().sort(), [
    "https://www.googleapis.com/auth/analytics.readonly",
    "https://www.googleapis.com/auth/script.external_request",
    "https://www.googleapis.com/auth/script.scriptapp",
    "https://www.googleapis.com/auth/spreadsheets.currentonly",
    "https://www.googleapis.com/auth/webmasters.readonly",
  ]);
  assert.doesNotMatch(code, /sitemaps|urlInspection|DELETE|PUT/);
});

test("Suchanfragen mit = + - @ werden nicht als Formel geschrieben", () => {
  const env = makeEnv();
  assert.deepEqual([...env.ctx.safeRow_(["=HYPERLINK(1)", "+49", "-x", "@a", "normal", 5])], ["'=HYPERLINK(1)", "'+49", "'-x", "'@a", "normal", 5]);
});

// ── GA4 (SEO-011) ───────────────────────────────────────────────────────────
const rowsOf = (env, name) => env.sheets.get(name).data;
const ga4StatusOf = (env) => Object.fromEntries(rowsOf(env, "GA4_Status").map((r) => [r[0], r[1]]));
const col = (env, sheet, name) => rowsOf(env, sheet)[0].indexOf(name);

test("GA4: eigene Blätter, Status OK, gleiche Zeitfenster wie Search Console", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  for (const n of ["GA4_Status", "GA4_Seiten", "GA4_Kanaele", "GA4_Ereignisse", "GA4_Verlauf_taeglich", "SEO_GA4_Seiten", "GA4_Protokoll", "GA4_Datenbeschreibung"])
    assert.ok(env.sheets.has(n), n);
  const st = ga4StatusOf(env);
  assert.equal(st.Status, "OK");
  assert.equal(st["Daten bis einschließlich"], "2026-12-09");
  assert.equal(statusOf(env).Status, "OK", "Search Console unverändert OK");
  const ga4Calls = env.calls.filter((c) => c.url.includes("analyticsdata"));
  assert.ok(ga4Calls.length > 0);
  for (const c of ga4Calls) {
    assert.equal(c.url, "https://analyticsdata.googleapis.com/v1beta/properties/567715730:runReport");
    if (c.body.dateRanges.length === 2) assert.equal(c.body.dateRanges[0].endDate, "2026-12-09");
  }
});

test("GA4: nur serverbestätigte Anfragen zählen; Upload/Kontakt getrennt; Klicks und Versuche nicht", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const rows = rowsOf(env, "GA4_Seiten");
  const g = rows.find((r) => r[0] === "28 Tage" && r[3] === "Gesamt (alle Landingpages)");
  const v = (name) => g[col(env, "GA4_Seiten", name)];
  assert.equal(v("Dokumentenuploads (vorläufige Zuordnung)"), 3);   // Prüfbericht 2 + Angebotsprüfung 1
  assert.equal(v("Kontaktanfragen (vorläufige Zuordnung)"), 1);
  assert.equal(v("Anfragen gesamt"), 4);                  // form_submit (3 Versuche) und smart_flap_lead_submit nicht addiert
  assert.equal(v("CTA-Interaktionen"), 10);               // 6 + 4
  assert.equal(v("Upload-Fehler"), 1);
  assert.equal(v("Sitzungen"), 160);
  assert.equal(v("Anfrage-Ereignisse je Sitzung"), 0.025); // 4 Ereignisse / 160 Sitzungen
  assert.equal(v("Sitzungs-Conversion-Rate (GA4)"), 0.02);  // GA4 sessionKeyEventRate:form_submit_kontakt
  assert.equal(v("Δ Sitzungs-Conversion-Rate (GA4) (Prozentpunkte)"), 0.5);
  assert.equal(v("Sitzungen Vorzeitraum"), 120);
  assert.equal(v("Δ Sitzungen"), 40);
  const pb = rows.find((r) => r[0] === "28 Tage" && r[3] === "/einzelleistungen/pruefbericht-check/");
  assert.equal(pb[col(env, "GA4_Seiten", "Engagement-Rate")], 0.5);
  assert.equal(pb[col(env, "GA4_Seiten", "Ø Interaktionsdauer je Sitzung (s)")], 30);
  const ev = rowsOf(env, "GA4_Ereignisse");
  const kat = (e) => ev.find((r) => r[0] === "28 Tage" && r[4] === e)[5];
  assert.equal(kat("form_submit"), "Formularversuch (nicht als Anfrage gezählt)");
  assert.equal(kat("pruefbericht_cta_click"), "CTA-Interaktion (keine Anfrage)");
  assert.equal(kat("smart_flap_lead_submit"), "Teilmenge von form_submit_kontakt (nicht addiert)");
  assert.equal(kat("neues_event"), "Nicht klassifiziert – prüfen");
});

test("GA4: Kanäle mit KI-Assistenten, SEO-Kombination fasst Host-Varianten zusammen", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const ch = rowsOf(env, "GA4_Kanaele");
  const ki = ch.find((r) => r[0] === "28 Tage" && r[6] === "chatgpt.com / referral");
  assert.equal(ki[5], "KI-Assistenten");
  assert.equal(ki[4], "Referral");
  const combo = rowsOf(env, "SEO_GA4_Seiten");
  const bp = combo.find((r) => r[0] === "28 Tage" && r[3] === "/betreiberpflichten/");
  const c = (n) => bp[col(env, "SEO_GA4_Seiten", n)];
  assert.equal(c("GSC Impressionen"), 2250);
  assert.equal(c("GA4 Sitzungen organisch (alle Suchmaschinen)"), 18);
  assert.equal(c("GA4 Sitzungen organisch Google"), 15);
  assert.equal(c("Anfragen organisch Google"), 1);
  assert.equal(c("Organische Google-Sitzungen je GSC-Klick"), round(15 / 11, 2));
  assert.equal(c("GA4-Datenbasis"), "vollständig");
  const pb = combo.find((r) => r[0] === "28 Tage" && r[3] === "/einzelleistungen/angebotspruefung/");
  assert.equal(pb[col(env, "SEO_GA4_Seiten", "GSC Klicks")], 3);
});
function round(x, n) { const f = 10 ** n; return Math.round(x * f) / f; }

test("GA4: fehlende Produkt-Dimension wird gemeldet, Lauf bleibt OK", () => {
  latestIdx = 2;
  const env = makeEnv({ ga4NoProdukt: true });
  env.ctx.aktualisieren();
  const st = ga4StatusOf(env);
  assert.equal(st.Status, "OK");
  assert.match(st["Produkt-Aufschlüsselung"], /nicht verfügbar/);
  const env2 = makeEnv();
  env2.ctx.aktualisieren();
  assert.equal(ga4StatusOf(env2)["Produkt-Aufschlüsselung"], "verfügbar");
  assert.ok(rowsOf(env2, "GA4_Ereignisse").some((r) => r[6] === "pruefbericht-check"));
});

test("GA4-Fehler beeinträchtigt Search Console nicht (und umgekehrt)", () => {
  latestIdx = 2;
  const deny = { code: 403, text: JSON.stringify({ error: { status: "PERMISSION_DENIED", message: "User does not have sufficient permissions for this property." } }) };
  const env = makeEnv({ failWith: deny, failOnly: "ga4" });
  assert.throws(() => env.ctx.aktualisieren(), /GA4 Data API 403/);
  assert.equal(statusOf(env).Status, "OK");
  assert.equal(ga4StatusOf(env).Status, "FEHLER");
  assert.match(ga4StatusOf(env).Meldung, /PERMISSION_DENIED/);
  const env2 = makeEnv({ failWith: deny, failOnly: "gsc" });
  assert.throws(() => env2.ctx.aktualisieren(), /Search Console API 403/);
  assert.equal(statusOf(env2).Status, "FEHLER");
  assert.equal(ga4StatusOf(env2).Status, "OK");
});

test("GA4-Verlauf wächst ohne Doppelungen; Verbindungstest verändert nichts", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const n = rowsOf(env, "GA4_Verlauf_taeglich").length;
  assert.ok(n > 1);
  env.ctx.aktualisieren();
  assert.equal(rowsOf(env, "GA4_Verlauf_taeglich").length, n);
  const env2 = makeEnv();
  assert.match(env2.ctx.verbindungTestenGA4(), /GA4-Verbindung OK/);
  assert.equal(env2.sheets.size, 0);
});

test("GA4: keine personenbezogenen Daten und keine Query-Strings im Sheet", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const all = JSON.stringify(["GA4_Seiten", "GA4_Kanaele", "GA4_Ereignisse", "GA4_Verlauf_taeglich", "SEO_GA4_Seiten"].map((s) => rowsOf(env, s)));
  assert.doesNotMatch(all, /@|\?|SECRET|ya29/);
  assert.equal(env.ctx.pagePath_("/danke/?produkt=x&email=a@b.de"), "/danke/");
  assert.doesNotMatch(code, /clientId|userId|user_pseudo_id|customUser:/);
});

// ── Korrekturen 15.12. (Blattgröße, Sitzungs-CR, fehlende Historie) ──────────
test("Blattgröße: 26 Spalten passen ohne Erweiterung, 27 und mehr werden ergänzt; GA4_Seiten hat 46 Spalten", () => {
  const env = makeEnv();
  const ss = env.ctx.SpreadsheetApp.getActiveSpreadsheet();
  const head26 = Array.from({ length: 26 }, (_, i) => "S" + i);
  env.ctx.writeTable_(ss, "T26", head26, [head26.map((_, i) => i)], []);
  assert.equal(env.sheets.get("T26").maxCols, 26);
  assert.equal(env.sheets.get("T26").data[1][25], 25);
  const head27 = head26.concat(["S26"]);
  env.ctx.writeTable_(ss, "T27", head27, [head27.map((_, i) => i)], []);
  assert.equal(env.sheets.get("T27").maxCols, 27);
  // ohne ensureSize_ würde der Mock wie Google Sheets abbrechen
  assert.throws(() => env.sheets.get("T26").getRange(1, 1, 1, 27), /outside the dimensions/);

  latestIdx = 2;
  const env2 = makeEnv();
  env2.ctx.aktualisieren();
  const ga = env2.sheets.get("GA4_Seiten");
  assert.equal(ga.data[0].length, 46);
  assert.ok(ga.maxCols >= 46);
  assert.equal(ga4StatusOf(env2).Status, "OK");
});

test("Tabellen mit mehr als 1.000 Zeilen und wachsende Verläufe werden erweitert", () => {
  latestIdx = 1;
  const env = makeEnv({ manyHistory: true });
  env.ctx.aktualisieren();
  const gscH = env.sheets.get("Verlauf_Seiten_taeglich");
  const ga4H = env.sheets.get("GA4_Verlauf_taeglich");
  const g1 = gscH.getLastRow(), a1 = ga4H.getLastRow();
  assert.ok(g1 > 800 && a1 > 800);
  latestIdx = 2;                    // ein Tag mehr → Verläufe überschreiten 1.000 Zeilen
  env.ctx.aktualisieren();
  assert.ok(gscH.getLastRow() > 1000 && gscH.maxRows >= gscH.getLastRow());
  assert.ok(ga4H.getLastRow() > 1000 && ga4H.maxRows >= ga4H.getLastRow());
  assert.equal(gscH.getLastRow() - g1, 401);   // 400 simulierte Seiten + 1 Standardseite für den neuen Tag
  assert.equal(statusOf(env).Status, "OK");
  assert.equal(ga4StatusOf(env).Status, "OK");
});

test("Fehlende GA4-Historie wird nicht als Nullwachstum ausgewiesen", () => {
  latestIdx = 2;
  const env = makeEnv({ ga4Start: "2026-11-20" });   // GA4-Daten erst ab 20.11.
  env.ctx.aktualisieren();
  const rows = rowsOf(env, "GA4_Seiten");
  const g = (lbl) => rows.find((r) => r[0] === lbl && r[3] === "Gesamt (alle Landingpages)");
  const c = (name) => col(env, "GA4_Seiten", name);
  assert.equal(g("7 Tage")[c("Sitzungen Vorzeitraum")], 120);    // Vorzeitraum vollständig
  assert.equal(g("28 Tage")[c("Sitzungen Vorzeitraum")], "");     // Vorzeitraum ohne Daten → leer
  assert.equal(g("28 Tage")[c("Δ Sitzungen")], "");
  assert.equal(g("28 Tage")[c("Sitzungen")], 160);
  const st = ga4StatusOf(env);
  assert.equal(st["Daten vorhanden ab"], "2026-11-20");
  assert.match(st["Ohne Vorzeitraum-Vergleich"], /28 Tage, 90 Tage/);
  assert.match(st["Unvollständige Zeiträume"], /28 Tage, 90 Tage/);
  const ch = rowsOf(env, "GA4_Kanaele").find((r) => r[0] === "28 Tage");
  assert.equal(ch[col(env, "GA4_Kanaele", "Δ Sitzungen")], "");
  const ev = rowsOf(env, "GA4_Ereignisse").find((r) => r[0] === "28 Tage");
  assert.equal(ev[col(env, "GA4_Ereignisse", "Δ Anzahl")], "");
  const combo = rowsOf(env, "SEO_GA4_Seiten").find((r) => r[0] === "90 Tage");
  assert.match(combo[col(env, "SEO_GA4_Seiten", "GA4-Datenbasis")], /unvollständig, GA4-Daten ab 2026-11-20/);
});

test("Fehlende Search-Console-Historie: 90-Tage-Vorzeitraum leer statt 0", () => {
  latestIdx = 2;
  const env = makeEnv({ gscStart: "2026-09-15" });
  env.ctx.aktualisieren();
  const ov = rowsOf(env, "Uebersicht");
  const g = (lbl) => ov.find((r) => r[0] === lbl && r[3] === "Gesamt");
  const c = (name) => col(env, "Uebersicht", name);
  assert.equal(g("90 Tage")[c("Klicks Vorzeitraum")], "");
  assert.equal(g("90 Tage")[c("Δ Klicks")], "");
  assert.equal(g("90 Tage")[c("Klicks")], 20);
  assert.notEqual(g("28 Tage")[c("Klicks Vorzeitraum")], "");
  assert.match(statusOf(env)["Ohne Vorzeitraum-Vergleich"], /^90 Tage/);
  assert.equal(statusOf(env)["Daten vorhanden ab"], "2026-09-15");
});

test("Sitzungs-Conversion-Rate: ohne Schlüsselereignis leer und im Status gemeldet; Ereignisse je Sitzung bleiben", () => {
  latestIdx = 2;
  const env = makeEnv({ ga4NoKeyEvent: true });
  env.ctx.aktualisieren();
  const g = rowsOf(env, "GA4_Seiten").find((r) => r[0] === "28 Tage" && r[3] === "Gesamt (alle Landingpages)");
  assert.equal(g[col(env, "GA4_Seiten", "Sitzungs-Conversion-Rate (GA4)")], "");
  assert.equal(g[col(env, "GA4_Seiten", "Δ Sitzungs-Conversion-Rate (GA4) (Prozentpunkte)")], "");
  assert.equal(g[col(env, "GA4_Seiten", "Anfrage-Ereignisse je Sitzung")], 0.025);
  assert.match(ga4StatusOf(env)["Sitzungs-Conversion-Rate"], /nicht verfügbar/);
  assert.equal(ga4StatusOf(env).Status, "OK");
  assert.match(ga4StatusOf(env)["Kontakt/Upload-Zuordnung"], /vorläufig/);
});

test("Keine zusätzlichen Berechtigungen gegenüber der GA4-Fassung", () => {
  assert.equal(manifest.oauthScopes.length, 5);
  assert.doesNotMatch(code, /function do(Get|Post)\b|DriveApp\.|GmailApp\.|MailApp\./);
});

// ── Regression 15.12. 23:50: Pfad-Join GSC (/pfad/) ↔ GA4 (/pfad) ──────────
test("Pfadnormalisierung: Slash, Startseite, Host, Query, index.html, Dateien", () => {
  const env = makeEnv();
  const n = env.ctx.pagePath_;
  assert.equal(n("/betreiberpflichten"), "/betreiberpflichten/");
  assert.equal(n("/betreiberpflichten/"), "/betreiberpflichten/");
  assert.equal(n("/"), "/");
  assert.equal(n(""), "(nicht gesetzt)");
  assert.equal(n("(not set)"), "(nicht gesetzt)");
  assert.equal(n("https://elevoniq.de"), "/");
  assert.equal(n("https://www.elevoniq.de/einzelleistungen/frequenzumrichter?utm_source=x#top"), "/einzelleistungen/frequenzumrichter/");
  assert.equal(n("/wissen/index.html"), "/wissen/");
  assert.equal(n("//einzelleistungen//angebotspruefung"), "/einzelleistungen/angebotspruefung/");
  assert.equal(n("/downloads/checkliste.pdf"), "/downloads/checkliste.pdf");
  assert.equal(n("einzelleistungen/pruefbericht-check"), "/einzelleistungen/pruefbericht-check/");
});

test("SEO_GA4_Seiten verbindet GSC- und GA4-Pfade trotz unterschiedlichem Slash", () => {
  latestIdx = 2;
  const env = makeEnv();
  env.ctx.aktualisieren();
  const combo = rowsOf(env, "SEO_GA4_Seiten").filter((r) => r[0] === "28 Tage");
  const c = (row, name) => row[col(env, "SEO_GA4_Seiten", name)];
  const bp = combo.find((r) => r[3] === "/betreiberpflichten/");
  assert.equal(c(bp, "GSC Impressionen"), 2250);
  assert.equal(c(bp, "GA4 Sitzungen gesamt"), 20);           // vorher 0 wegen fehlendem Slash
  assert.equal(c(bp, "GA4 Sitzungen organisch Google"), 15);
  const pb = combo.find((r) => r[3] === "/einzelleistungen/pruefbericht-check/");
  assert.equal(c(pb, "GA4 Sitzungen gesamt"), 40);
  assert.ok(!combo.some((r) => r[3] === "/betreiberpflichten" || r[3] === "/einzelleistungen/pruefbericht-check"), "keine Dubletten ohne Slash");
  const home = combo.find((r) => r[3] === "/");
  assert.equal(c(home, "GA4 Sitzungen gesamt"), 100);
});

test("Gleiche Normalisierung in GA4_Seiten, Kanälen, Ereignissen, Upload-Zuordnung und Verlauf", () => {
  latestIdx = 2;
  const env = makeEnv({ slashVariant: true });
  env.ctx.aktualisieren();
  const pages = rowsOf(env, "GA4_Seiten").filter((r) => r[0] === "28 Tage");
  const bp = pages.filter((r) => String(r[3]).startsWith("/betreiberpflichten"));
  assert.equal(bp.length, 1, "Varianten /betreiberpflichten und /betreiberpflichten/ zusammengefasst");
  assert.equal(bp[0][3], "/betreiberpflichten/");
  assert.equal(bp[0][col(env, "GA4_Seiten", "Sitzungen")], 25);
  // Sitzungs-CR nach Sitzungen gewichtet: (20 × 5 % + 5 × 20 %) / 25 = 8 %
  assert.equal(bp[0][col(env, "GA4_Seiten", "Sitzungs-Conversion-Rate (GA4)")], 0.08);
  const g = pages.find((r) => r[3] === "Gesamt (alle Landingpages)");
  assert.equal(g[col(env, "GA4_Seiten", "Dokumentenuploads (vorläufige Zuordnung)")], 3);  // Upload-Pfade ohne Slash erkannt
  for (const sheet of ["GA4_Kanaele", "GA4_Ereignisse"]) {
    const lp = rowsOf(env, sheet).slice(1).map((r) => r[3]);
    assert.ok(lp.every((p) => p === "/" || p === "(nicht gesetzt)" || p.endsWith("/")), sheet);
  }
  const hist = rowsOf(env, "GA4_Verlauf_taeglich").slice(1).map((r) => r[1]);
  assert.ok(hist.every((p) => p.endsWith("/")));
});

test("Sitzungs-Conversion-Rate 0 % bei 0 Anfragen statt leer", () => {
  latestIdx = 2;
  const env = makeEnv({ ga4CrZero: true });
  env.ctx.aktualisieren();
  const pages = rowsOf(env, "GA4_Seiten").filter((r) => r[0] === "7 Tage");
  const cr = col(env, "GA4_Seiten", "Sitzungs-Conversion-Rate (GA4)");
  assert.equal(pages.find((r) => r[3] === "Gesamt (alle Landingpages)")[cr], 0);
  assert.equal(pages.find((r) => r[3] === "/")[cr], 0);
  assert.match(ga4StatusOf(env)["Sitzungs-Conversion-Rate"], /^verfügbar/);
});

test("Search Console: Zeitraum vor dem ersten Datentag wird als unvollständig gemeldet", () => {
  latestIdx = 2;
  const env = makeEnv({ gscStart: "2026-10-05" });
  env.ctx.aktualisieren();
  assert.equal(statusOf(env)["Daten vorhanden ab"], "2026-10-05");
  assert.match(statusOf(env)["Unvollständige Zeiträume"], /^90 Tage/);
  assert.match(statusOf(env)["Ohne Vorzeitraum-Vergleich"], /^90 Tage/);
});
