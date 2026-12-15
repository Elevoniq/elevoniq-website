/**
 * ElevonIQ SEO Master Sheet – Search Console → Google Sheet (SEO-012)
 *
 * Holt täglich die Search-Console-Daten der Property elevoniq.de und schreibt sie in das
 * Google Sheet, an das dieses Script gebunden ist. Claude und ChatGPT lesen das Sheet über
 * ihre Google-Sheets- bzw. Google-Drive-Anbindung; das Blatt „Datenbeschreibung“ erklärt alle Spalten.
 *
 * Sicherheit
 * - Nur lesend: OAuth-Scope webmasters.readonly (appsscript.json). Keine schreibenden API-Aufrufe.
 * - Kein Schlüssel: Apps Script verwaltet das OAuth-Token des autorisierenden Kontos (ScriptApp.getOAuthToken).
 * - Keine öffentliche Schnittstelle: kein doGet/doPost, keine Web-App-Bereitstellung.
 * - Nur die eingetragene Property (CONFIG.SITE_URL) und nur dieses Sheet (spreadsheets.currentonly).
 *
 * GA4 (SEO-011): Derselbe tägliche Lauf holt danach GA4-Daten (analytics.readonly) in eigene Blätter
 * GA4_* und SEO_GA4_Seiten. Ein Fehler in einem Teil verhindert den anderen nicht.
 *
 * Menü „SEO-Daten“: Jetzt aktualisieren · Täglichen Abruf einrichten · Täglichen Abruf entfernen · Verbindung testen
 *                   · Nur GA4 aktualisieren · GA4-Verbindung testen
 */

// ── Konfiguration ───────────────────────────────────────────────────────────
const CONFIG = {
  // Domain-Property: 'sc-domain:elevoniq.de'. URL-Präfix-Property: 'https://elevoniq.de/'.
  SITE_URL: 'sc-domain:elevoniq.de',
  PERIODS: [7, 28, 90],                 // Tage, jeweils mit gleich langem Vorzeitraum
  // Markenbezogene Suchanfragen: enthält einen dieser Begriffe (Groß-/Kleinschreibung egal,
  // Leerzeichen und Bindestriche werden ignoriert). Bei Bedarf ergänzen.
  BRAND_TERMS: ['elevoniq', 'elevon iq', 'elevator hub', 'smart flap'],
  HISTORY_BACKFILL_DAYS: 180,           // erster Lauf: Tagesverlauf so weit rückwirkend laden (max. ca. 480)
  LOG_KEEP_ROWS: 400,                   // Zeilen im Protokoll
  ROW_LIMIT: 25000,                     // API-Maximum je Anfrage
  MAX_ROWS_PER_QUERY: 100000,           // Schutz vor unerwartet großen Datenmengen
  TRIGGER_HOUR: 6,                      // täglicher Abruf ca. 6–7 Uhr (Europe/Berlin)
  SEARCH_TYPE: 'web',
  // GA4 (SEO-011): Property-ID; leer lassen = GA4-Abruf aus. Benötigt Scope analytics.readonly.
  GA4_PROPERTY_ID: '567715730',
};

const API_BASE = 'https://searchconsole.googleapis.com/webmasters/v3/sites/';
const SHEETS = {
  status: 'Status',
  overview: 'Uebersicht',
  pages: 'Seiten',
  queries: 'Suchanfragen_je_Seite',
  overlap: 'Ueberschneidungen',
  history: 'Verlauf_Seiten_taeglich',
  log: 'Protokoll',
  docs: 'Datenbeschreibung',
};
const METRIC_HEAD = ['Klicks', 'Impressionen', 'CTR', 'Position', 'Klicks Vorzeitraum', 'Impressionen Vorzeitraum',
  'CTR Vorzeitraum', 'Position Vorzeitraum', 'Δ Klicks', 'Δ Impressionen', 'Δ CTR (Prozentpunkte)', 'Δ Position (negativ = besser)'];

// ── Menü ────────────────────────────────────────────────────────────────────
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('SEO-Daten')
    .addItem('Jetzt aktualisieren', 'aktualisieren')
    .addItem('Täglichen Abruf einrichten', 'einrichten')
    .addItem('Täglichen Abruf entfernen', 'abrufEntfernen')
    .addSeparator()
    .addItem('Verbindung testen', 'verbindungTesten')
    .addSeparator()
    .addItem('Nur GA4 aktualisieren', 'aktualisierenGA4')
    .addItem('GA4-Verbindung testen', 'verbindungTestenGA4')
    .addToUi();
}

/**
 * Täglicher Gesamtlauf: zuerst Search Console, danach GA4. Beide Teile laufen unabhängig;
 * ein Fehler im einen verhindert den anderen nicht. Der erste Fehler wird am Ende weitergereicht,
 * damit Apps Script den Eigentümer per E-Mail benachrichtigt.
 */
function aktualisieren() {
  let fehler = null;
  try { aktualisierenSearchConsole(); } catch (e) { fehler = e; }
  if (CONFIG.GA4_PROPERTY_ID) {
    try { aktualisierenGA4(); } catch (e) { fehler = fehler || e; }
  }
  if (fehler) throw fehler;
}

/** Legt genau einen täglichen Trigger an (vorhandene werden ersetzt) und ruft sofort einmal ab. */
function einrichten() {
  abrufEntfernen();
  ScriptApp.newTrigger('aktualisieren').timeBased().everyDays(1).atHour(CONFIG.TRIGGER_HOUR).create();
  aktualisieren();
}

function abrufEntfernen() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'aktualisieren')
    .forEach((t) => ScriptApp.deleteTrigger(t));
}

/** Prüft Berechtigung und Property, ohne das Sheet zu verändern; Ergebnis als Hinweisfenster. */
function verbindungTesten() {
  let msg;
  try {
    msg = 'Verbindung OK. Letzter verfügbarer Datentag: ' + latestAvailableDate_() + ' (Property ' + CONFIG.SITE_URL + ').';
  } catch (e) {
    msg = 'Verbindung fehlgeschlagen: ' + safeMessage_(e);
  }
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
  return msg;
}

// ── Hauptlauf Search Console ────────────────────────────────────────────────
function aktualisierenSearchConsole() {
  const started = new Date();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30 * 1000)) return; // ein Lauf ist bereits aktiv
  const prevStatus = readStatus_(ss);
  try {
    const latest = latestAvailableDate_();
    const dataStart = gscDataStart_(latest);
    const pageRows = [];
    const queryRows = [];
    const overviewRows = [];
    const ohneVergleich = [], unvollstaendig = [];
    let apiRows = 0;

    CONFIG.PERIODS.forEach((days) => {
      const range = periodRanges_(latest, days);
      const label = days + ' Tage';
      // Vorzeitraum beginnt vor dem ersten Datentag: kein Vergleich (leer statt 0)
      const prevMissing = range.previous.start < dataStart;
      if (prevMissing) ohneVergleich.push(label);
      if (range.current.start < dataStart) unvollstaendig.push(label);
      const curTotal = query_([], range.current);
      const prevTotal = query_([], range.previous);
      const curPages = query_(['page'], range.current);
      const prevPages = query_(['page'], range.previous);
      const curPQ = query_(['page', 'query'], range.current);
      const prevPQ = query_(['page', 'query'], range.previous);
      apiRows += curPages.length + prevPages.length + curPQ.length + prevPQ.length + 2;

      mergeRows_(curPages, prevPages, 1, prevMissing).forEach((r) => pageRows.push([label, range.current.start, range.current.end].concat(r)));
      mergeRows_(curPQ, prevPQ, 2, prevMissing).forEach((r) => {
        queryRows.push([label, range.current.start, range.current.end, r[0], r[1], isBrand_(r[1]) ? 'Marke' : 'Nicht-Marke'].concat(r.slice(2)));
      });
      overviewRows.push.apply(overviewRows, overviewRows_(label, range, curTotal[0], prevTotal[0], curPQ, prevPQ, prevMissing));
    });

    const history = updateHistory_(ss, latest);
    apiRows += history.apiRows;

    writeTable_(ss, SHEETS.overview, ['Zeitraum', 'Von', 'Bis', 'Segment'].concat(METRIC_HEAD), overviewRows, [7, 11]);
    writeTable_(ss, SHEETS.pages, ['Zeitraum', 'Von', 'Bis', 'Seite'].concat(METRIC_HEAD), pageRows, [7, 11]);
    writeTable_(ss, SHEETS.queries, ['Zeitraum', 'Von', 'Bis', 'Seite', 'Suchanfrage', 'Marke'].concat(METRIC_HEAD), queryRows, [9, 13]);
    writeTable_(ss, SHEETS.overlap, ['Zeitraum', 'Suchanfrage', 'Marke', 'Anzahl Seiten', 'Impressionen gesamt', 'Anteil stärkste Seite', 'Seiten (Impressionen, Position)'], keywordOverlap_(queryRows), [6]);
    writeDocs_(ss);

    const pages = new Set(pageRows.map((r) => r[3])).size;
    const info = { ok: true, started: started, lastSuccess: started, latest: latest, apiRows: apiRows, pages: pages,
      historyAdded: history.added, message: 'OK', dataStart: dataStart, ohneVergleich: ohneVergleich, unvollstaendig: unvollstaendig };
    writeStatus_(ss, info);
    appendLog_(ss, info);
  } catch (e) {
    const info = { ok: false, started: started, lastSuccess: prevStatus.lastSuccess, latest: prevStatus.latest, message: safeMessage_(e) };
    writeStatus_(ss, info);
    appendLog_(ss, info);
    throw e; // Apps Script benachrichtigt den Eigentümer über fehlgeschlagene Trigger per E-Mail
  } finally {
    lock.releaseLock();
  }
}

// ── Search Console API ──────────────────────────────────────────────────────
/** Letzter Tag mit endgültigen Daten (Search Console liegt üblicherweise 2–3 Tage zurück). */
function latestAvailableDate_() {
  const today = new Date();
  const rows = query_(['date'], { start: fmt_(addDays_(today, -10)), end: fmt_(today) });
  if (!rows.length) throw new Error('Keine Daten der letzten 10 Tage – Property oder Berechtigung prüfen.');
  return rows.map((r) => r.keys[0]).sort().pop();
}

/** Erster Tag mit Search-Console-Daten innerhalb der von Google vorgehaltenen ca. 16 Monate. */
function gscDataStart_(latest) {
  const rows = query_(['date'], { start: fmt_(addDays_(parseIso_(latest), -485)), end: latest });
  return rows.length ? rows.map((r) => r.keys[0]).sort()[0] : latest;
}

/** Aktueller Zeitraum endet am letzten verfügbaren Tag; Vorzeitraum ist gleich lang und schließt direkt an. */
function periodRanges_(latestIso, days) {
  const end = parseIso_(latestIso);
  const curStart = addDays_(end, -(days - 1));
  const prevEnd = addDays_(curStart, -1);
  const prevStart = addDays_(prevEnd, -(days - 1));
  return { current: { start: fmt_(curStart), end: fmt_(end) }, previous: { start: fmt_(prevStart), end: fmt_(prevEnd) } };
}

/** Search Analytics Query mit Blättern. dimensions [] liefert die Gesamtsumme der Property (inkl. anonymisierter Anfragen). */
function query_(dimensions, range) {
  const out = [];
  let startRow = 0;
  while (true) {
    const body = { startDate: range.start, endDate: range.end, type: CONFIG.SEARCH_TYPE, rowLimit: CONFIG.ROW_LIMIT, startRow: startRow, dataState: 'final' };
    if (dimensions.length) body.dimensions = dimensions;
    const res = fetchWithRetry_(API_BASE + encodeURIComponent(CONFIG.SITE_URL) + '/searchAnalytics/query', body);
    const rows = res.rows || [];
    out.push.apply(out, rows);
    if (!dimensions.length || rows.length < CONFIG.ROW_LIMIT) break;
    startRow += CONFIG.ROW_LIMIT;
    if (startRow >= CONFIG.MAX_ROWS_PER_QUERY) break;
  }
  return out;
}

function fetchWithRetry_(url, body) {
  const options = {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true,
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    const resp = UrlFetchApp.fetch(url, options);
    const code = resp.getResponseCode();
    if (code === 200) return JSON.parse(resp.getContentText() || '{}');
    if (code === 429 || code >= 500) { Utilities.sleep(1000 * Math.pow(2, attempt)); continue; }
    throw new Error('Search Console API ' + code + ': ' + apiErrorText_(resp.getContentText()));
  }
  throw new Error('Search Console API nach mehreren Versuchen nicht erreichbar.');
}

// ── Auswertung ──────────────────────────────────────────────────────────────
function isBrand_(q) {
  const norm = (s) => String(s).toLowerCase().replace(/[\s\-_.]+/g, '');
  const n = norm(q);
  return CONFIG.BRAND_TERMS.some((t) => n.indexOf(norm(t)) !== -1);
}

/** Führt aktuelle und Vorzeitraum-Zeilen über die ersten keyCount Schlüssel zusammen. */
function mergeRows_(cur, prev, keyCount, prevMissing) {
  const key = (r) => r.keys.slice(0, keyCount).join('\u0001');
  const map = new Map();
  cur.forEach((r) => map.set(key(r), { keys: r.keys.slice(0, keyCount), cur: r, prev: null }));
  prev.forEach((r) => {
    const k = key(r);
    if (map.has(k)) map.get(k).prev = r; else map.set(k, { keys: r.keys.slice(0, keyCount), cur: null, prev: r });
  });
  const rows = [];
  map.forEach((v) => rows.push(v.keys.concat(metrics_(v.cur, v.prev, prevMissing))));
  rows.sort((a, b) => b[keyCount + 1] - a[keyCount + 1]); // nach Impressionen im aktuellen Zeitraum
  return rows;
}

/** prevMissing: Vorzeitraum liegt (teilweise) vor dem ersten Datentag → Vorzeitraum und Δ bleiben leer statt 0. */
function metrics_(cur, prev, prevMissing) {
  const c = cur || { clicks: 0, impressions: 0, ctr: 0, position: '' };
  if (prevMissing) {
    const pos0 = (x) => (x === '' || x == null ? '' : round_(x, 1));
    return [c.clicks, c.impressions, round_(c.ctr || 0, 4), pos0(c.position), '', '', '', '', '', '', '', ''];
  }
  const p = prev || { clicks: 0, impressions: 0, ctr: 0, position: '' };
  const pos = (x) => (x === '' || x == null ? '' : round_(x, 1));
  return [
    c.clicks, c.impressions, round_(c.ctr || 0, 4), pos(c.position),
    p.clicks, p.impressions, round_(p.ctr || 0, 4), pos(p.position),
    c.clicks - p.clicks, c.impressions - p.impressions, round_(((c.ctr || 0) - (p.ctr || 0)) * 100, 2),
    pos(c.position) !== '' && pos(p.position) !== '' ? round_(c.position - p.position, 1) : '',
  ];
}

/** Summen aus Zeilen; Position impressionsgewichtet. */
function aggregate_(rows) {
  if (!rows.length) return null;
  const clicks = rows.reduce((s, r) => s + r.clicks, 0);
  const impressions = rows.reduce((s, r) => s + r.impressions, 0);
  const position = impressions ? rows.reduce((s, r) => s + r.position * r.impressions, 0) / impressions : '';
  return { clicks: clicks, impressions: impressions, ctr: impressions ? clicks / impressions : 0, position: position };
}

/** Gesamt, Marke, Nicht-Marke und nicht zuordenbar (von Google anonymisierte Suchanfragen). */
function overviewRows_(label, range, curTotal, prevTotal, curPQ, prevPQ, prevMissing) {
  const split = (rows, brand) => aggregate_(rows.filter((r) => isBrand_(r.keys[1]) === brand));
  const rest = (total, rows) => {
    if (!total) return null;
    const known = aggregate_(rows) || { clicks: 0, impressions: 0 };
    const clicks = Math.max(0, total.clicks - known.clicks);
    const impressions = Math.max(0, total.impressions - known.impressions);
    return { clicks: clicks, impressions: impressions, ctr: impressions ? clicks / impressions : 0, position: '' };
  };
  const head = [label, range.current.start, range.current.end];
  return [
    head.concat(['Gesamt']).concat(metrics_(curTotal, prevTotal, prevMissing)),
    head.concat(['Marke']).concat(metrics_(split(curPQ, true), split(prevPQ, true), prevMissing)),
    head.concat(['Nicht-Marke']).concat(metrics_(split(curPQ, false), split(prevPQ, false), prevMissing)),
    head.concat(['Nicht zuordenbar (anonymisiert)']).concat(metrics_(rest(curTotal, curPQ), rest(prevTotal, prevPQ), prevMissing)),
  ];
}

/** Suchanfragen, für die im selben Zeitraum mehrere Seiten Impressionen haben (mögliche Kannibalisierung). */
function keywordOverlap_(queryRows) {
  const groups = new Map();
  queryRows.forEach((r) => {
    const impressions = r[7];
    if (!impressions) return;
    const k = r[0] + '\u0001' + r[4];
    if (!groups.has(k)) groups.set(k, { period: r[0], query: r[4], brand: r[5], pages: [] });
    groups.get(k).pages.push({ page: r[3], impressions: impressions, position: r[9] });
  });
  const out = [];
  groups.forEach((g) => {
    if (g.pages.length < 2) return;
    g.pages.sort((a, b) => b.impressions - a.impressions);
    const total = g.pages.reduce((s, p) => s + p.impressions, 0);
    out.push([g.period, g.query, g.brand, g.pages.length, total, round_(g.pages[0].impressions / total, 4),
      g.pages.map((p) => p.page + ' (' + p.impressions + ', Pos. ' + p.position + ')').join(' | ')]);
  });
  out.sort((a, b) => b[4] - a[4]);
  return out;
}

// ── Verlauf ─────────────────────────────────────────────────────────────────
/** Ergänzt den Tagesverlauf je Seite um alle Tage nach dem zuletzt gespeicherten Tag (erster Lauf: Rückblick). */
function updateHistory_(ss, latest) {
  const head = ['Datum', 'Seite', 'Klicks', 'Impressionen', 'CTR', 'Position'];
  let sh = ss.getSheetByName(SHEETS.history);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.history);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  const last = lastHistoryDate_(sh);
  const start = last ? fmt_(addDays_(parseIso_(last), 1)) : fmt_(addDays_(parseIso_(latest), -(CONFIG.HISTORY_BACKFILL_DAYS - 1)));
  if (start > latest) return { added: 0, apiRows: 0 };
  const rows = query_(['date', 'page'], { start: start, end: latest })
    .map((r) => [r.keys[0], r.keys[1], r.clicks, r.impressions, round_(r.ctr, 4), round_(r.position, 1)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : b[3] - a[3]));
  if (rows.length) {
    const from = sh.getLastRow() + 1;
    ensureSize_(sh, from + rows.length - 1, head.length);
    sh.getRange(from, 1, rows.length, head.length).setValues(rows.map(safeRow_));
    sh.getRange(from, 5, rows.length, 1).setNumberFormat('0.00%');
  }
  return { added: rows.length, apiRows: rows.length };
}

function lastHistoryDate_(sh) {
  const n = sh.getLastRow();
  if (n < 2) return null;
  const v = sh.getRange(n, 1).getValue();
  return v instanceof Date ? fmt_(v) : String(v);
}

// ── Sheet ───────────────────────────────────────────────────────────────────
/** Erweitert das Blatt bei Bedarf (neue Blätter haben nur 1.000 Zeilen × 26 Spalten). */
function ensureSize_(sh, rows, cols) {
  const maxR = sh.getMaxRows(), maxC = sh.getMaxColumns();
  if (rows > maxR) sh.insertRowsAfter(maxR, rows - maxR);
  if (cols > maxC) sh.insertColumnsAfter(maxC, cols - maxC);
}

function writeTable_(ss, name, head, rows, percentCols) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  ensureSize_(sh, rows.length + 1, head.length);
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  if (rows.length) {
    sh.getRange(2, 1, rows.length, head.length).setValues(rows.map(safeRow_));
    percentCols.forEach((c) => sh.getRange(2, c, rows.length, 1).setNumberFormat('0.00%'));
  }
  sh.setFrozenRows(1);
}

function readStatus_(ss) {
  const sh = ss.getSheetByName(SHEETS.status);
  if (!sh || sh.getLastRow() < 2) return {};
  const map = {};
  sh.getRange(1, 1, sh.getLastRow(), 2).getValues().forEach((r) => { map[r[0]] = r[1]; });
  const keep = (v) => (v && v !== '–' ? v : null);
  return { lastSuccess: keep(map['Letzte erfolgreiche Aktualisierung']), latest: keep(map['Daten bis einschließlich']) };
}

function writeStatus_(ss, s) {
  const sh = ss.getSheetByName(SHEETS.status) || ss.insertSheet(SHEETS.status, 0);
  sh.clearContents();
  const when = (d) => (d instanceof Date ? Utilities.formatDate(d, 'Europe/Berlin', 'dd.MM.yyyy HH:mm') : (d || '–'));
  const rows = [
    ['Feld', 'Wert'],
    ['Status', s.ok ? 'OK' : 'FEHLER'],
    ['Letzter Lauf', when(s.started)],
    ['Letzte erfolgreiche Aktualisierung', when(s.lastSuccess)],
    ['Daten bis einschließlich', s.latest || '–'],
    ['Property', CONFIG.SITE_URL],
    ['Zeiträume', CONFIG.PERIODS.join(', ') + ' Tage, jeweils mit Vorzeitraum gleicher Länge'],
    ['Landingpages', s.pages != null ? s.pages : '–'],
    ['Neue Verlaufszeilen', s.historyAdded != null ? s.historyAdded : '–'],
    ['API-Zeilen gesamt', s.apiRows != null ? s.apiRows : '–'],
    ['Daten vorhanden ab', s.dataStart || '–'],
    ['Ohne Vorzeitraum-Vergleich', s.ohneVergleich ? (s.ohneVergleich.length ? s.ohneVergleich.join(', ') + ' (Vorzeitraum liegt vor dem ersten Datentag; Werte leer statt 0)' : 'keine') : '–'],
    ['Unvollständige Zeiträume', s.unvollstaendig ? (s.unvollstaendig.length ? s.unvollstaendig.join(', ') + ' (beginnen vor dem ersten Datentag; enthalten weniger Tage als angegeben)' : 'keine') : '–'],
    ['Meldung', s.message],
    ['Hinweis', 'Endgültige Search-Console-Daten (meist 2–3 Tage Verzögerung). Sehr seltene Suchanfragen gibt Google aus Datenschutzgründen nicht aus; sie stehen in der Übersicht als „Nicht zuordenbar (anonymisiert)“.'],
  ];
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  sh.getRange(1, 1, 1, 2).setFontWeight('bold');
  sh.getRange(2, 2).setBackground(s.ok ? '#caecc8' : '#f9bebe');
}

function appendLog_(ss, s) {
  let sh = ss.getSheetByName(SHEETS.log);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.log);
    sh.getRange(1, 1, 1, 6).setValues([['Zeitpunkt', 'Status', 'Daten bis', 'Landingpages', 'API-Zeilen', 'Meldung']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  sh.appendRow([Utilities.formatDate(s.started, 'Europe/Berlin', 'yyyy-MM-dd HH:mm'), s.ok ? 'OK' : 'FEHLER',
    s.latest || '', s.pages != null ? s.pages : '', s.apiRows != null ? s.apiRows : '', s.message].map((v) => safeRow_([v])[0]));
  const extra = sh.getLastRow() - 1 - CONFIG.LOG_KEEP_ROWS;
  if (extra > 0) sh.deleteRows(2, extra);
}

/** Erklärt die Blätter und Spalten für Menschen und KI-Assistenten (Claude, ChatGPT). */
function writeDocs_(ss) {
  const rows = [
    ['Blatt / Spalte', 'Bedeutung'],
    ['Quelle', 'Google Search Console, Property ' + CONFIG.SITE_URL + ', Suchtyp Web, nur endgültige Daten. Nur lesender Abruf (webmasters.readonly).'],
    ['Status', 'Ergebnis des letzten Laufs, letzte erfolgreiche Aktualisierung, letzter Datentag, Fehlermeldung.'],
    ['Uebersicht', 'Je Zeitraum Summen für Gesamt, Marke, Nicht-Marke und nicht zuordenbar (von Google anonymisierte Suchanfragen = Gesamt minus Summe der Suchanfragen).'],
    ['Seiten', 'Je Zeitraum alle Landingpages mit Kennzahlen und Vorzeitraum. Neue Seiten erscheinen automatisch.'],
    ['Suchanfragen_je_Seite', 'Je Zeitraum jede Kombination aus Landingpage und Suchanfrage, mit Marke/Nicht-Marke.'],
    ['Ueberschneidungen', 'Suchanfragen, für die mehrere eigene Seiten im selben Zeitraum Impressionen haben (mögliche Kannibalisierung). „Anteil stärkste Seite“ = Impressionen der stärksten Seite / Summe.'],
    ['Verlauf_Seiten_taeglich', 'Tageswerte je Landingpage, wächst täglich (historische Entwicklung). Erster Lauf lädt ' + CONFIG.HISTORY_BACKFILL_DAYS + ' Tage rückwirkend.'],
    ['Protokoll', 'Jeder Lauf mit Status und Meldung (letzte ' + CONFIG.LOG_KEEP_ROWS + ' Läufe).'],
    ['Zeitraum / Von / Bis', 'Aktueller Zeitraum (7, 28 oder 90 Tage bis zum letzten Datentag). Vorzeitraum: gleich lang, direkt davor.'],
    ['Klicks, Impressionen', 'Summen im Zeitraum.'],
    ['CTR', 'Klicks / Impressionen (als Prozent formatiert).'],
    ['Position', 'Durchschnittliche Position (1 = ganz oben). In der Übersicht impressionsgewichtet.'],
    ['Δ Klicks, Δ Impressionen', 'Aktueller Zeitraum minus Vorzeitraum.'],
    ['Δ CTR (Prozentpunkte)', 'CTR aktuell minus CTR Vorzeitraum, in Prozentpunkten.'],
    ['Δ Position', 'Position aktuell minus Vorzeitraum; negativ = verbessert.'],
    ['Leere Vorzeitraum-Werte', 'Liegt der Vorzeitraum vor dem ersten Datentag der Property, bleiben Vorzeitraum und Δ leer. Leer heißt „kein Vergleich möglich“, nicht „kein Wachstum“.'],
    ['Marke', 'Suchanfrage enthält einen Markenbegriff: ' + CONFIG.BRAND_TERMS.join(', ') + '.'],
    ['Grenzen', 'Daten mit 2–3 Tagen Verzögerung; sehr seltene Suchanfragen fehlen; Summen je Seite können größer sein als die Summe der Suchanfragen.'],
  ];
  writeTable_(ss, SHEETS.docs, rows[0], rows.slice(1), []);
}

// ── Hilfsfunktionen ─────────────────────────────────────────────────────────
function fmt_(d) { return Utilities.formatDate(d, 'Europe/Berlin', 'yyyy-MM-dd'); }
function parseIso_(s) { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
function addDays_(d, n) { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
function round_(x, n) { const f = Math.pow(10, n); return Math.round(x * f) / f; }
function apiErrorText_(text) {
  try { const j = JSON.parse(text); return (j.error && (j.error.status + ' ' + j.error.message)) || 'unbekannt'; } catch (e) { return 'unbekannt'; }
}
/** Texte, die mit = + - @ beginnen, als Text speichern (Suchanfragen dürfen nie als Formel laufen). */
function safeRow_(row) {
  return row.map((v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v));
}
/** Fehlermeldung ohne Token. */
function safeMessage_(e) {
  return String((e && e.message) || e).replace(/Bearer\s+[A-Za-z0-9._\-]+/g, 'Bearer ***').replace(/ya29\.[A-Za-z0-9._\-]+/g, '***').slice(0, 500);
}

// ════════════════════════════════════════════════════════════════════════════
// GA4 (SEO-011) – Google Analytics Data API → eigene GA4-Blätter
// Nur lesend (analytics.readonly). Nur Landingpage-Pfade ohne Query-String, Kanäle,
// Quellen und Ereignisnamen – keine Namen, E-Mail-Adressen, Formularinhalte oder IDs.
// Berührt die Search-Console-Blätter nicht; liest nur „Status“ (letzter Datentag) und „Seiten“.
// ════════════════════════════════════════════════════════════════════════════

const GA4_API = 'https://analyticsdata.googleapis.com/v1beta/properties/';
const GA4 = {
  ROW_LIMIT: 100000,
  HISTORY_BACKFILL_DAYS: 180,
  // Erfolgreiche Anfrage: form_submit_kontakt wird im Website-Code nur nach bestätigter
  // Server-Antwort gesendet (contact-form.js bzw. upload-form.js onSuccess, HTTP 2xx).
  SUCCESS_EVENT: 'form_submit_kontakt',
  // Seiten, auf denen form_submit_kontakt einen angenommenen Dokumentenupload bedeutet
  UPLOAD_PATHS: ['/einzelleistungen/pruefbericht-check/', '/einzelleistungen/frequenzumrichter/', '/einzelleistungen/angebotspruefung/'],
  // Weitere bestätigte Conversion-Events (derzeit keine im Website-Code). Nur serverbestätigte Ereignisse eintragen.
  WEITERE_CONVERSIONS: [],
  CTA_EVENTS: ['pruefbericht_cta_click', 'notruf_cta_click', 'betreiberpflichten_cta_click', 'smart_flap_result_cta_click', 'gbu_check_result_clicked'],
  SCHRITT_EVENTS: ['pruefbericht_upload_start', 'smart_flap_check_start', 'smart_flap_check_complete', 'gbu_check_started', 'gbu_check_completed'],
  DETAIL_EVENTS: { smart_flap_lead_submit: 'Teilmenge von form_submit_kontakt (nicht addiert)',
    gbu_combined_service_selected: 'Detail zu gbu_check_result_clicked (nicht addiert)',
    gbu_single_service_selected: 'Detail zu gbu_check_result_clicked (nicht addiert)' },
  FEHLER_EVENTS: ['form_upload_fehler'],
  VERSUCH_EVENTS: ['form_start', 'form_submit'],
  AUTO_EVENTS: ['page_view', 'session_start', 'first_visit', 'user_engagement', 'scroll', 'click', 'file_download',
    'video_start', 'video_progress', 'video_complete', 'view_search_results'],
  KI_QUELLEN: ['chatgpt.com', 'chat.openai.com', 'openai', 'perplexity', 'claude.ai', 'gemini.google', 'copilot.microsoft', 'you.com', 'phind'],
  SHEETS: { status: 'GA4_Status', pages: 'GA4_Seiten', channels: 'GA4_Kanaele', events: 'GA4_Ereignisse',
    history: 'GA4_Verlauf_taeglich', combo: 'SEO_GA4_Seiten', log: 'GA4_Protokoll', docs: 'GA4_Datenbeschreibung' },
};
const GA4_METRICS = [
  // [Spaltenname, Schlüssel, Prozent?]
  ['Sitzungen', 'sessions', false], ['Nutzer', 'users', false], ['Neue Nutzer', 'newUsers', false],
  ['Engagement-Rate', 'engagementRate', true], ['Ø Interaktionsdauer je Sitzung (s)', 'avgEngagement', false],
  ['CTA-Interaktionen', 'cta', false],
  // Aufteilung nach Seitenpfad des Ereignisses: vorläufig, bis Produkt-Dimension bzw. Anfrage-ID genutzt wird
  ['Kontaktanfragen (vorläufige Zuordnung)', 'kontakt', false],
  ['Dokumentenuploads (vorläufige Zuordnung)', 'upload', false], ['Weitere bestätigte Conversions', 'weitere', false],
  ['Anfragen gesamt', 'anfragen', false],
  // Ereignisse je Sitzung (eine Sitzung kann mehrere Anfragen enthalten) ≠ Anteil der Sitzungen mit Anfrage
  ['Anfrage-Ereignisse je Sitzung', 'anfragenJeSitzung', true],
  ['Sitzungs-Conversion-Rate (GA4)', 'sessionCr', true],
  ['Upload-Fehler', 'fehler', false], ['GA4-Schlüsselereignisse (Kontrolle)', 'keyEvents', false],
];

/** Klassifiziert ein Ereignis für Auswertung und Datenbeschreibung. */
function ga4Kategorie_(name) {
  if (name === GA4.SUCCESS_EVENT) return 'Erfolgreiche Anfrage (serverbestätigt)';
  if (GA4.WEITERE_CONVERSIONS.indexOf(name) !== -1) return 'Weitere bestätigte Conversion';
  if (GA4.CTA_EVENTS.indexOf(name) !== -1) return 'CTA-Interaktion (keine Anfrage)';
  if (GA4.SCHRITT_EVENTS.indexOf(name) !== -1) return 'Interaktionsschritt (keine Anfrage)';
  if (GA4.DETAIL_EVENTS[name]) return GA4.DETAIL_EVENTS[name];
  if (GA4.FEHLER_EVENTS.indexOf(name) !== -1) return 'Fehler';
  if (GA4.VERSUCH_EVENTS.indexOf(name) !== -1) return 'Formularversuch (nicht als Anfrage gezählt)';
  if (GA4.AUTO_EVENTS.indexOf(name) !== -1) return 'Automatisch (GA4)';
  return 'Nicht klassifiziert – prüfen';
}

function verbindungTestenGA4() {
  let msg;
  try {
    const end = fmt_(addDays_(new Date(), -1));
    const r = ga4Report_({ dateRanges: [{ startDate: fmt_(addDays_(new Date(), -7)), endDate: end }], metrics: [{ name: 'sessions' }] });
    const sessions = r.rows.length ? r.rows[0].m.sessions : 0;
    msg = 'GA4-Verbindung OK. Property ' + CONFIG.GA4_PROPERTY_ID + ': ' + sessions + ' Sitzungen in den letzten 7 Tagen (bis ' + end + ').';
  } catch (e) {
    msg = 'GA4-Verbindung fehlgeschlagen: ' + safeMessage_(e);
  }
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
  return msg;
}

/** GA4-Lauf. Zeitfenster enden am selben Tag wie die Search-Console-Daten (gleiche Beobachtungsfenster). */
function aktualisierenGA4() {
  if (!CONFIG.GA4_PROPERTY_ID) return;
  const started = new Date();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30 * 1000)) return;
  const prev = readGa4Status_(ss);
  try {
    let gscLatest = readStatus_(ss).latest;
    if (gscLatest instanceof Date) gscLatest = fmt_(gscLatest); // Sheets wandelt ISO-Datumstext ggf. in ein Datum um
    const latest = gscLatest && /^\d{4}-\d{2}-\d{2}$/.test(String(gscLatest)) ? String(gscLatest) : fmt_(addDays_(started, -2));
    const notes = { thresholding: false, otherRow: false, produkt: null, sessionCr: null };
    const pageRows = [], channelRows = [], eventRows = [], comboRows = [];
    const gscPages = readGscPages_(ss);
    const dataStart = ga4DataStart_(latest);
    const ohneVergleich = [], unvollstaendig = [];
    let anfragen28 = null, pagesSeen = new Set();

    CONFIG.PERIODS.forEach((days) => {
      const range = periodRanges_(latest, days);
      const label = days + ' Tage';
      const head = [label, range.current.start, range.current.end];
      // Fehlende Historie ist kein Nullwachstum: Vorzeitraum vor dem ersten Datentag → leer
      const prevMissing = range.previous.start < dataStart;
      const datenbasis = range.current.start < dataStart ? 'unvollständig, GA4-Daten ab ' + dataStart : 'vollständig';
      if (prevMissing) ohneVergleich.push(label);
      if (range.current.start < dataStart) unvollstaendig.push(label);
      const p = ga4Period_(range, notes, prevMissing);
      Object.keys(p.pages).forEach((k) => pagesSeen.add(k));
      const pageKeys = Object.keys(p.pages).sort((a, b) => p.pages[b].cur.sessions - p.pages[a].cur.sessions);
      pageRows.push(head.concat(['Gesamt (alle Landingpages)']).concat(ga4MetricCells_(p.total.cur, p.total.prev, prevMissing)));
      pageKeys.forEach((k) => pageRows.push(head.concat([k]).concat(ga4MetricCells_(p.pages[k].cur, p.pages[k].prev, prevMissing))));
      if (days === 28) anfragen28 = ga4Derived_(p.total.cur).anfragen;
      p.channels.forEach((c) => channelRows.push(head.concat(c)));
      p.events.forEach((e) => eventRows.push(head.concat(e)));
      comboRows.push.apply(comboRows, comboRows_(head, label, gscPages, p, datenbasis));
    });

    const history = updateGa4History_(ss, latest);
    const pctPages = [];
    GA4_METRICS.forEach((m, i) => { if (m[2]) { pctPages.push(5 + i * 3, 6 + i * 3); } });
    writeTable_(ss, GA4.SHEETS.pages, ['Zeitraum', 'Von', 'Bis', 'Landingpage'].concat(ga4MetricHead_()), pageRows, pctPages);
    writeTable_(ss, GA4.SHEETS.channels, ['Zeitraum', 'Von', 'Bis', 'Landingpage', 'Kanal (GA4)', 'Kanal (ElevonIQ)', 'Quelle / Medium',
      'Sitzungen', 'Nutzer', 'Engagement-Rate', 'Anfragen gesamt', 'Anfrage-Ereignisse je Sitzung', 'Sitzungen Vorzeitraum', 'Anfragen Vorzeitraum', 'Δ Sitzungen', 'Δ Anfragen'], channelRows, [10, 12]);
    writeTable_(ss, GA4.SHEETS.events, ['Zeitraum', 'Von', 'Bis', 'Landingpage', 'Ereignis', 'Kategorie', 'Produkt', 'Anzahl', 'Anzahl Vorzeitraum', 'Δ Anzahl'], eventRows, []);
    writeTable_(ss, GA4.SHEETS.combo, ['Zeitraum', 'Von', 'Bis', 'Seite (Pfad)', 'GSC Klicks', 'GSC Impressionen', 'GSC CTR', 'GSC Position',
      'GA4 Sitzungen gesamt', 'GA4 Sitzungen organisch (alle Suchmaschinen)', 'GA4 Sitzungen organisch Google',
      'Engagement-Rate organisch Google', 'Anfragen gesamt', 'Anfragen organisch Google', 'Anfrage-Ereignisse je organischer Google-Sitzung',
      'Organische Google-Sitzungen je GSC-Klick', 'GA4-Datenbasis'], comboRows, [7, 12, 15]);
    writeGa4Docs_(ss);

    const info = { ok: true, started: started, lastSuccess: started, latest: latest, pages: pagesSeen.size, anfragen28: anfragen28,
      historyAdded: history.added, notes: notes, message: 'OK', dataStart: dataStart, ohneVergleich: ohneVergleich, unvollstaendig: unvollstaendig };
    writeGa4Status_(ss, info);
    appendGa4Log_(ss, info);
  } catch (e) {
    const info = { ok: false, started: started, lastSuccess: prev.lastSuccess, latest: prev.latest, notes: {}, message: safeMessage_(e) };
    writeGa4Status_(ss, info);
    appendGa4Log_(ss, info);
    throw e;
  } finally {
    lock.releaseLock();
  }
}

// ── GA4-Abfragen ────────────────────────────────────────────────────────────
/** Erster Tag mit GA4-Sitzungen (frühestes erlaubtes Datum der Data API: 2015-08-14). */
function ga4DataStart_(latest) {
  const r = ga4Report_({ dateRanges: [{ startDate: '2015-08-14', endDate: latest }], dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }] });
  const days = r.rows.filter((x) => x.m.sessions > 0).map((x) => String(x.d.date).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')).sort();
  return days.length ? days[0] : latest;
}

function ga4Report_(body) {
  const url = GA4_API + encodeURIComponent(CONFIG.GA4_PROPERTY_ID) + ':runReport';
  const out = { rows: [], thresholding: false, otherRow: false };
  let offset = 0;
  while (true) {
    const res = ga4Fetch_(url, Object.assign({}, body, { limit: GA4.ROW_LIMIT, offset: offset }));
    const dh = (res.dimensionHeaders || []).map((h) => h.name);
    const mh = (res.metricHeaders || []).map((h) => h.name);
    (res.rows || []).forEach((r) => {
      const d = {}, m = {};
      (r.dimensionValues || []).forEach((v, i) => { d[dh[i]] = v.value; });
      (r.metricValues || []).forEach((v, i) => { m[mh[i]] = Number(v.value) || 0; });
      out.rows.push({ d: d, m: m });
    });
    if (res.metadata) {
      if (res.metadata.subjectToThresholding) out.thresholding = true;
      if (res.metadata.dataLossFromOtherRow) out.otherRow = true;
    }
    offset += GA4.ROW_LIMIT;
    if (offset >= (res.rowCount || 0) || offset >= CONFIG.MAX_ROWS_PER_QUERY) break;
  }
  return out;
}

function ga4Fetch_(url, body) {
  const options = {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true,
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    const resp = UrlFetchApp.fetch(url, options);
    const code = resp.getResponseCode();
    if (code === 200) return JSON.parse(resp.getContentText() || '{}');
    if (code === 429 || code >= 500) { Utilities.sleep(1000 * Math.pow(2, attempt)); continue; }
    throw new Error('GA4 Data API ' + code + ': ' + apiErrorText_(resp.getContentText()));
  }
  throw new Error('GA4 Data API nach mehreren Versuchen nicht erreichbar.');
}

const GA4_BASE_METRICS = ['sessions', 'totalUsers', 'newUsers', 'engagedSessions', 'userEngagementDuration', 'keyEvents'];
function eventFilter_(names) {
  return names.length === 1
    ? { filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: names[0] } } }
    : { filter: { fieldName: 'eventName', inListFilter: { values: names } } };
}
function emptyStats_() {
  return { sessions: 0, users: 0, newUsers: 0, engaged: 0, duration: 0, keyEvents: 0, cta: 0, kontakt: 0, upload: 0, weitere: 0, fehler: 0, crNum: 0, crDen: 0 };
}
/**
 * Einheitliche Pfadnormalisierung für Search Console und GA4 (Join-Schlüssel):
 * ohne Host, Query und Fragment; führender Slash; doppelte Slashes zusammengefasst;
 * /index.html → Verzeichnis; abschließender Slash, außer bei Dateien (z. B. .pdf);
 * Startseite = "/". GA4 liefert /betreiberpflichten, GSC /betreiberpflichten/ → beide /betreiberpflichten/.
 */
function pagePath_(v) {
  if (v == null || v === '' || v === '(not set)') return '(nicht gesetzt)';
  let p = String(v).trim().split('#')[0].split('?')[0];
  p = p.replace(/^https?:\/\/[^\/]*/i, '');
  if (p.charAt(0) !== '/') p = '/' + p;
  p = p.replace(/\/{2,}/g, '/').replace(/\/index\.html?$/i, '/');
  const last = p.slice(p.lastIndexOf('/') + 1);
  if (last && !/\.[a-z0-9]{1,5}$/i.test(last)) p += '/';
  return p.slice(0, 200);
}
function noteMeta_(notes, r) { if (r.thresholding) notes.thresholding = true; if (r.otherRow) notes.otherRow = true; }

/** Alle GA4-Daten eines Zeitraums (aktuell + Vorzeitraum in je einer Anfrage). */
function ga4Period_(range, notes, prevMissing) {
  const dateRanges = [{ startDate: range.current.start, endDate: range.current.end, name: 'cur' },
    { startDate: range.previous.start, endDate: range.previous.end, name: 'prev' }];
  const key = (r) => (r.d.dateRange === 'prev' ? 'prev' : 'cur');
  const total = { cur: emptyStats_(), prev: emptyStats_() };
  const pages = {};
  const page = (p) => (pages[p] = pages[p] || { cur: emptyStats_(), prev: emptyStats_() });
  const addBase = (s, m) => { s.sessions += m.sessions || 0; s.users += m.totalUsers || 0; s.newUsers += m.newUsers || 0;
    s.engaged += m.engagedSessions || 0; s.duration += m.userEngagementDuration || 0; s.keyEvents += m.keyEvents || 0; };
  const metrics = GA4_BASE_METRICS.map((n) => ({ name: n }));

  // 1) Summen und 2) je Landingpage
  let r = ga4Report_({ dateRanges: dateRanges, metrics: metrics });
  noteMeta_(notes, r);
  r.rows.forEach((x) => addBase(total[key(x)], x.m));
  r = ga4Report_({ dateRanges: dateRanges, dimensions: [{ name: 'landingPage' }], metrics: metrics });
  noteMeta_(notes, r);
  r.rows.forEach((x) => addBase(page(pagePath_(x.d.landingPage))[key(x)], x.m));

  // 2b) Sitzungs-Conversion-Rate: Anteil der Sitzungen mit form_submit_kontakt (nur wenn GA4 es als Schlüsselereignis führt)
  // Mit „sessions“ abgefragt: GA4 lässt Zeilen weg, deren Kennzahlen alle 0 sind – sonst fehlte eine Rate von 0.
  // Mehrere GA4-Pfade, die auf denselben normalisierten Pfad fallen, werden nach Sitzungen gewichtet.
  const crName = 'sessionKeyEventRate:' + GA4.SUCCESS_EVENT;
  const crMetrics = [{ name: 'sessions' }, { name: crName }];
  const addCr = (st, m) => { st.crNum += (m[crName] || 0) * (m.sessions || 0); st.crDen += m.sessions || 0; };
  try {
    r = ga4Report_({ dateRanges: dateRanges, metrics: crMetrics });
    r.rows.forEach((x) => addCr(total[key(x)], x.m));
    r = ga4Report_({ dateRanges: dateRanges, dimensions: [{ name: 'landingPage' }], metrics: crMetrics });
    r.rows.forEach((x) => addCr(page(pagePath_(x.d.landingPage))[key(x)], x.m));
    if (notes.sessionCr === null) notes.sessionCr = true;
  } catch (e) {
    notes.sessionCr = false;
  }

  // 3) Ereignisse je Landingpage
  const evCount = {};
  r = ga4Report_({ dateRanges: dateRanges, dimensions: [{ name: 'landingPage' }, { name: 'eventName' }], metrics: [{ name: 'eventCount' }] });
  noteMeta_(notes, r);
  r.rows.forEach((x) => {
    const p = pagePath_(x.d.landingPage), n = x.d.eventName, k = key(x), c = x.m.eventCount;
    const ek = p + '\u0001' + n;
    evCount[ek] = evCount[ek] || { page: p, name: n, cur: 0, prev: 0 };
    evCount[ek][k] += c;
    let field = null;
    if (GA4.CTA_EVENTS.indexOf(n) !== -1) field = 'cta';
    else if (GA4.WEITERE_CONVERSIONS.indexOf(n) !== -1) field = 'weitere';
    else if (GA4.FEHLER_EVENTS.indexOf(n) !== -1) field = 'fehler';
    if (field) { page(p)[k][field] += c; total[k][field] += c; }
  });

  // 4) Erfolgreiche Anfragen: Upload oder Kontakt nach Seite, auf der das Ereignis ausgelöst wurde
  r = ga4Report_({ dateRanges: dateRanges, dimensions: [{ name: 'landingPage' }, { name: 'pagePath' }], metrics: [{ name: 'eventCount' }],
    dimensionFilter: eventFilter_([GA4.SUCCESS_EVENT]) });
  noteMeta_(notes, r);
  r.rows.forEach((x) => {
    const p = pagePath_(x.d.landingPage), k = key(x), c = x.m.eventCount;
    const field = GA4.UPLOAD_PATHS.map(pagePath_).indexOf(pagePath_(x.d.pagePath)) !== -1 ? 'upload' : 'kontakt';
    page(p)[k][field] += c; total[k][field] += c;
  });

  // 5) Produkt-Aufschlüsselung (nur wenn die benutzerdefinierte Dimension „produkt“ in GA4 angelegt ist)
  const produktRows = [];
  try {
    r = ga4Report_({ dateRanges: dateRanges, dimensions: [{ name: 'landingPage' }, { name: 'customEvent:produkt' }], metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter_([GA4.SUCCESS_EVENT]) });
    noteMeta_(notes, r);
    const agg = {};
    r.rows.forEach((x) => {
      const p = pagePath_(x.d.landingPage), prod = x.d['customEvent:produkt'] || '(nicht gesetzt)';
      const ak = p + '\u0001' + prod;
      agg[ak] = agg[ak] || { page: p, prod: prod, cur: 0, prev: 0 };
      agg[ak][key(x)] += x.m.eventCount;
    });
    Object.keys(agg).forEach((ak) => produktRows.push(agg[ak]));
    if (notes.produkt === null) notes.produkt = true;
  } catch (e) {
    notes.produkt = false;
  }

  // 6) Kanäle und Quellen je Landingpage, mit erfolgreichen Anfragen
  const chDims = [{ name: 'landingPage' }, { name: 'sessionDefaultChannelGroup' }, { name: 'sessionSource' }, { name: 'sessionMedium' }];
  const ch = {};
  const chKey = (x) => [pagePath_(x.d.landingPage), x.d.sessionDefaultChannelGroup || '(nicht gesetzt)', x.d.sessionSource || '', x.d.sessionMedium || ''].join('\u0001');
  const chRow = (x) => (ch[chKey(x)] = ch[chKey(x)] || { parts: chKey(x).split('\u0001'), cur: { s: 0, u: 0, e: 0, a: 0 }, prev: { s: 0, u: 0, e: 0, a: 0 } });
  r = ga4Report_({ dateRanges: dateRanges, dimensions: chDims, metrics: [{ name: 'sessions' }, { name: 'totalUsers' }, { name: 'engagedSessions' }] });
  noteMeta_(notes, r);
  r.rows.forEach((x) => { const o = chRow(x)[key(x)]; o.s += x.m.sessions; o.u += x.m.totalUsers; o.e += x.m.engagedSessions; });
  r = ga4Report_({ dateRanges: dateRanges, dimensions: chDims, metrics: [{ name: 'eventCount' }], dimensionFilter: eventFilter_([GA4.SUCCESS_EVENT]) });
  noteMeta_(notes, r);
  r.rows.forEach((x) => { chRow(x)[key(x)].a += x.m.eventCount; });

  const channels = Object.keys(ch).map((k) => {
    const v = ch[k], c = v.cur, pv = v.prev;
    return [v.parts[0], v.parts[1], kiKanal_(v.parts[1], v.parts[2]), v.parts[2] + ' / ' + v.parts[3],
      c.s, c.u, c.s ? round_(c.e / c.s, 4) : 0, c.a, c.s ? round_(c.a / c.s, 4) : 0].concat(
      prevMissing ? ['', '', '', ''] : [pv.s, pv.a, c.s - pv.s, c.a - pv.a]);
  }).sort((a, b) => b[4] - a[4]);

  // Organisch je Landingpage für die SEO-Kombination
  // Organisch je Landingpage: alle Suchmaschinen und – für den direkten GSC-Vergleich – nur Google
  const organic = {};
  Object.keys(ch).forEach((k) => {
    const v = ch[k];
    if (v.parts[1] !== 'Organic Search') return;
    const o = organic[v.parts[0]] = organic[v.parts[0]] || { s: 0, gs: 0, ge: 0, ga: 0 };
    o.s += v.cur.s;
    if (String(v.parts[2]).toLowerCase() === 'google') { o.gs += v.cur.s; o.ge += v.cur.e; o.ga += v.cur.a; }
  });

  const events = Object.keys(evCount).map((k) => {
    const v = evCount[k];
    return [v.page, v.name, ga4Kategorie_(v.name), '', v.cur].concat(prevMissing ? ['', ''] : [v.prev, v.cur - v.prev]);
  });
  produktRows.forEach((v) => events.push([v.page, GA4.SUCCESS_EVENT, 'Erfolgreiche Anfrage – nach Produkt', v.prod, v.cur].concat(prevMissing ? ['', ''] : [v.prev, v.cur - v.prev])));
  events.sort((a, b) => b[4] - a[4]);

  return { total: total, pages: pages, channels: channels, events: events, organic: organic };
}

function kiKanal_(channel, source) {
  const s = String(source || '').toLowerCase();
  return GA4.KI_QUELLEN.some((q) => s.indexOf(q) !== -1) ? 'KI-Assistenten' : channel;
}

/** Abgeleitete Kennzahlen; Raten werden aus Summen berechnet, nie gemittelt. */
function ga4Derived_(s) {
  const anfragen = s.kontakt + s.upload + s.weitere;
  return { sessions: s.sessions, users: s.users, newUsers: s.newUsers,
    engagementRate: s.sessions ? round_(s.engaged / s.sessions, 4) : 0,
    avgEngagement: s.sessions ? round_(s.duration / s.sessions, 1) : 0,
    cta: s.cta, kontakt: s.kontakt, upload: s.upload, weitere: s.weitere, anfragen: anfragen,
    anfragenJeSitzung: s.sessions ? round_(anfragen / s.sessions, 4) : 0,
    sessionCr: s.crDen ? round_(s.crNum / s.crDen, 4) : '', fehler: s.fehler, keyEvents: s.keyEvents };
}
function ga4MetricHead_() {
  const h = [];
  GA4_METRICS.forEach((m) => h.push(m[0], m[0] + ' Vorzeitraum', m[2] ? 'Δ ' + m[0] + ' (Prozentpunkte)' : 'Δ ' + m[0]));
  return h;
}
/** prevMissing: Vorzeitraum liegt vor dem ersten GA4-Datentag → Vorzeitraum und Δ leer statt 0. */
function ga4MetricCells_(cur, prev, prevMissing) {
  const c = ga4Derived_(cur), p = ga4Derived_(prev), out = [];
  GA4_METRICS.forEach((m) => {
    const a = c[m[1]], b = prevMissing ? '' : p[m[1]];
    const d = a === '' || b === '' ? '' : m[2] ? round_((a - b) * 100, 2) : round_(a - b, 1);
    out.push(a, b, d);
  });
  return out;
}

// ── SEO + GA4 je Seite ──────────────────────────────────────────────────────
/** Liest das GSC-Blatt „Seiten“ und fasst Host-Varianten (http/https, www) je Pfad zusammen. */
function readGscPages_(ss) {
  const sh = ss.getSheetByName(SHEETS.pages);
  const out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  const values = sh.getDataRange().getValues();
  values.slice(1).forEach((r) => {
    const label = r[0], url = String(r[3] || '');
    const m = url.match(/^https?:\/\/([^\/]+)(\/[^?#]*)?/i);
    if (!m) return;
    const host = m[1].toLowerCase(), path = pagePath_(m[2] || '/');
    const k = (host === 'elevoniq.de' || host === 'www.elevoniq.de') ? path : host + path;
    const clicks = Number(r[4]) || 0, impr = Number(r[5]) || 0, pos = r[7] === '' ? null : Number(r[7]);
    out[label] = out[label] || {};
    const o = out[label][k] = out[label][k] || { clicks: 0, impr: 0, posW: 0, posImpr: 0 };
    o.clicks += clicks; o.impr += impr;
    if (pos !== null && !isNaN(pos) && impr) { o.posW += pos * impr; o.posImpr += impr; }
  });
  return out;
}

function comboRows_(head, label, gscPages, p, datenbasis) {
  const g = gscPages[label] || {};
  const keys = new Set(Object.keys(g).concat(Object.keys(p.pages)));
  const rows = [];
  keys.forEach((k) => {
    const gs = g[k] || { clicks: 0, impr: 0, posW: 0, posImpr: 0 };
    const ga = p.pages[k] ? ga4Derived_(p.pages[k].cur) : ga4Derived_(emptyStats_());
    const org = p.organic[k] || { s: 0, gs: 0, ge: 0, ga: 0 };
    rows.push(head.concat([k, gs.clicks, gs.impr, gs.impr ? round_(gs.clicks / gs.impr, 4) : 0,
      gs.posImpr ? round_(gs.posW / gs.posImpr, 1) : '', ga.sessions, org.s, org.gs, org.gs ? round_(org.ge / org.gs, 4) : 0,
      ga.anfragen, org.ga, org.gs ? round_(org.ga / org.gs, 4) : 0, gs.clicks ? round_(org.gs / gs.clicks, 2) : '', datenbasis || '']));
  });
  rows.sort((a, b) => b[5] - a[5] || b[8] - a[8]);
  return rows;
}

// ── GA4-Verlauf ─────────────────────────────────────────────────────────────
function updateGa4History_(ss, latest) {
  const head = ['Datum', 'Landingpage', 'Sitzungen', 'Nutzer', 'Engagement-Rate', 'Anfragen gesamt'];
  let sh = ss.getSheetByName(GA4.SHEETS.history);
  if (!sh) {
    sh = ss.insertSheet(GA4.SHEETS.history);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  const last = lastHistoryDate_(sh);
  const start = last ? fmt_(addDays_(parseIso_(last), 1)) : fmt_(addDays_(parseIso_(latest), -(GA4.HISTORY_BACKFILL_DAYS - 1)));
  if (start > latest) return { added: 0 };
  const range = [{ startDate: start, endDate: latest }];
  const iso = (d) => String(d).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const rows = {};
  const row = (x) => { const k = iso(x.d.date) + '\u0001' + pagePath_(x.d.landingPage);
    return (rows[k] = rows[k] || { d: iso(x.d.date), p: pagePath_(x.d.landingPage), s: 0, u: 0, e: 0, a: 0 }); };
  ga4Report_({ dateRanges: range, dimensions: [{ name: 'date' }, { name: 'landingPage' }],
    metrics: [{ name: 'sessions' }, { name: 'totalUsers' }, { name: 'engagedSessions' }] })
    .rows.forEach((x) => { const o = row(x); o.s += x.m.sessions; o.u += x.m.totalUsers; o.e += x.m.engagedSessions; });
  ga4Report_({ dateRanges: range, dimensions: [{ name: 'date' }, { name: 'landingPage' }], metrics: [{ name: 'eventCount' }],
    dimensionFilter: eventFilter_([GA4.SUCCESS_EVENT].concat(GA4.WEITERE_CONVERSIONS)) })
    .rows.forEach((x) => { row(x).a += x.m.eventCount; });
  const out = Object.keys(rows).map((k) => rows[k])
    .map((o) => [o.d, o.p, o.s, o.u, o.s ? round_(o.e / o.s, 4) : 0, o.a])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : b[2] - a[2]));
  if (out.length) {
    const from = sh.getLastRow() + 1;
    ensureSize_(sh, from + out.length - 1, head.length);
    sh.getRange(from, 1, out.length, head.length).setValues(out.map(safeRow_));
    sh.getRange(from, 5, out.length, 1).setNumberFormat('0.00%');
  }
  return { added: out.length };
}

// ── GA4-Status, Protokoll, Datenbeschreibung ────────────────────────────────
function readGa4Status_(ss) {
  const sh = ss.getSheetByName(GA4.SHEETS.status);
  if (!sh || sh.getLastRow() < 2) return {};
  const map = {};
  sh.getRange(1, 1, sh.getLastRow(), 2).getValues().forEach((r) => { map[r[0]] = r[1]; });
  const keep = (v) => (v && v !== '–' ? v : null);
  return { lastSuccess: keep(map['Letzte erfolgreiche Aktualisierung']), latest: keep(map['Daten bis einschließlich']) };
}

function writeGa4Status_(ss, s) {
  const sh = ss.getSheetByName(GA4.SHEETS.status) || ss.insertSheet(GA4.SHEETS.status);
  sh.clearContents();
  const when = (d) => (d instanceof Date ? Utilities.formatDate(d, 'Europe/Berlin', 'dd.MM.yyyy HH:mm') : (d || '–'));
  const n = s.notes || {};
  const rows = [
    ['Feld', 'Wert'],
    ['Status', s.ok ? 'OK' : 'FEHLER'],
    ['Letzter Lauf', when(s.started)],
    ['Letzte erfolgreiche Aktualisierung', when(s.lastSuccess)],
    ['Daten bis einschließlich', s.latest || '–'],
    ['GA4-Property', CONFIG.GA4_PROPERTY_ID],
    ['Zeiträume', CONFIG.PERIODS.join(', ') + ' Tage bis zum letzten Search-Console-Datentag, jeweils mit Vorzeitraum gleicher Länge'],
    ['Landingpages', s.pages != null ? s.pages : '–'],
    ['Erfolgreiche Anfragen (28 Tage)', s.anfragen28 != null ? s.anfragen28 : '–'],
    ['Neue Verlaufszeilen', s.historyAdded != null ? s.historyAdded : '–'],
    ['Daten vorhanden ab', s.dataStart || '–'],
    ['Ohne Vorzeitraum-Vergleich', s.ohneVergleich ? (s.ohneVergleich.length ? s.ohneVergleich.join(', ') + ' (Vorzeitraum vor dem ersten GA4-Datentag; Werte leer statt 0)' : 'keine') : '–'],
    ['Unvollständige Zeiträume', s.unvollstaendig ? (s.unvollstaendig.length ? s.unvollstaendig.join(', ') + ' (beginnen vor dem ersten GA4-Datentag)' : 'keine') : '–'],
    ['Sitzungs-Conversion-Rate', n.sessionCr === true ? 'verfügbar (sessionKeyEventRate:' + GA4.SUCCESS_EVENT + ')' : n.sessionCr === false ? 'nicht verfügbar – ' + GA4.SUCCESS_EVENT + ' ist in GA4 kein Schlüsselereignis; Spalte bleibt leer' : '–'],
    ['Kontakt/Upload-Zuordnung', 'vorläufig: nach Seitenpfad, auf dem form_submit_kontakt ausgelöst wurde'],
    ['Produkt-Aufschlüsselung', n.produkt === true ? 'verfügbar' : n.produkt === false ? 'nicht verfügbar – benutzerdefinierte Dimension „produkt“ (Ereignis) in GA4 fehlt' : '–'],
    ['Datenschwellen / Sammelzeile', (n.thresholding ? 'GA4 hat Schwellenwerte angewendet (kleine Werte ausgeblendet). ' : '') + (n.otherRow ? 'Teile der Daten in „(other)“ zusammengefasst.' : '') || 'keine'],
    ['Meldung', s.message],
    ['Hinweis', 'GA4 zählt nur Besuche mit Analytics-Einwilligung; Werte liegen daher unter den Search-Console-Klicks. Als Anfrage zählt ausschließlich form_submit_kontakt (nach bestätigter Server-Antwort), keine Klicks und keine Formularversuche.'],
  ];
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  sh.getRange(1, 1, 1, 2).setFontWeight('bold');
  sh.getRange(2, 2).setBackground(s.ok ? '#caecc8' : '#f9bebe');
}

function appendGa4Log_(ss, s) {
  let sh = ss.getSheetByName(GA4.SHEETS.log);
  if (!sh) {
    sh = ss.insertSheet(GA4.SHEETS.log);
    sh.getRange(1, 1, 1, 6).setValues([['Zeitpunkt', 'Status', 'Daten bis', 'Landingpages', 'Anfragen (28 Tage)', 'Meldung']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  sh.appendRow([Utilities.formatDate(s.started, 'Europe/Berlin', 'yyyy-MM-dd HH:mm'), s.ok ? 'OK' : 'FEHLER', s.latest || '',
    s.pages != null ? s.pages : '', s.anfragen28 != null ? s.anfragen28 : '', s.message].map((v) => safeRow_([v])[0]));
  const extra = sh.getLastRow() - 1 - CONFIG.LOG_KEEP_ROWS;
  if (extra > 0) sh.deleteRows(2, extra);
}

function writeGa4Docs_(ss) {
  const rows = [
    ['Blatt / Spalte', 'Bedeutung'],
    ['Quelle', 'Google Analytics 4, Property ' + CONFIG.GA4_PROPERTY_ID + ', Data API, nur lesend (analytics.readonly). Keine personenbezogenen Daten: nur Landingpage-Pfade ohne Parameter, Kanäle, Quellen, Ereignisnamen.'],
    ['Zeitfenster', 'Gleiche Fenster wie die Search-Console-Blätter (7, 28, 90 Tage bis zum letzten GSC-Datentag), damit SEO- und GA4-Werte vergleichbar sind.'],
    ['GA4_Status', 'Ergebnis des letzten GA4-Laufs, Hinweise zu Datenschwellen und Produkt-Dimension.'],
    ['GA4_Seiten', 'Je Zeitraum und Landingpage alle Kennzahlen mit Vorzeitraum und Veränderung; erste Zeile je Zeitraum = Gesamt.'],
    ['GA4_Kanaele', 'Je Landingpage Sitzungen, Nutzer, Engagement und Anfragen nach Kanal und Quelle/Medium. „Kanal (ElevonIQ)“ fasst bekannte KI-Assistenten (z. B. chatgpt.com, perplexity) als „KI-Assistenten“ zusammen – das ist eine Untergrenze, viele KI-Besuche kommen als Direkt.'],
    ['GA4_Ereignisse', 'Alle Ereignisse je Landingpage mit Kategorie. Nur „Erfolgreiche Anfrage (serverbestätigt)“ zählt als Anfrage. Zeilen „nach Produkt“ nur, wenn die Dimension „produkt“ in GA4 angelegt ist.'],
    ['GA4_Verlauf_taeglich', 'Tageswerte je Landingpage (Sitzungen, Nutzer, Engagement-Rate, Anfragen), wächst täglich.'],
    ['SEO_GA4_Seiten', 'Search Console und GA4 je Seitenpfad zusammengeführt (www/http-Varianten addiert). Für den direkten Vergleich mit GSC (nur Google) zählen die Spalten „organisch Google“ (Kanal Organic Search, Quelle google); „alle Suchmaschinen“ enthält zusätzlich Bing usw.'],
    ['Sitzungen / Nutzer / Neue Nutzer', 'GA4-Standardkennzahlen der Sitzungen, die auf dieser Landingpage begonnen haben.'],
    ['Engagement-Rate', 'Engagierte Sitzungen / Sitzungen (engagiert = ≥10 s, ≥2 Seitenaufrufe oder ein Schlüsselereignis).'],
    ['Ø Interaktionsdauer je Sitzung (s)', 'Interaktionszeit (Seite im Vordergrund) / Sitzungen, in Sekunden.'],
    ['CTA-Interaktionen', 'Klicks auf erfasste CTAs: ' + GA4.CTA_EVENTS.join(', ') + '. Interesse, keine Anfrage.'],
    ['Kontaktanfragen (vorläufige Zuordnung)', 'form_submit_kontakt, ausgelöst außerhalb der Upload-Seiten (Antwort von /api/contact erfolgreich). VORLÄUFIG: Zuordnung nur nach Seitenpfad des Ereignisses, bis die Produkt-Dimension bzw. eine gemeinsame Anfrage-ID genutzt wird.'],
    ['Dokumentenuploads (vorläufige Zuordnung)', 'form_submit_kontakt, ausgelöst auf ' + GA4.UPLOAD_PATHS.join(', ') + ' (erst nachdem /api/upload die Annahme bestätigt hat, HTTP 2xx). VORLÄUFIG wie oben.'],
    ['Weitere bestätigte Conversions', 'Derzeit keine weiteren serverbestätigten Ereignisse im Website-Code (Liste im Script: GA4.WEITERE_CONVERSIONS).'],
    ['Anfragen gesamt', 'Kontaktanfragen + Dokumentenuploads + weitere bestätigte Conversions. smart_flap_lead_submit ist Teilmenge und wird nicht addiert.'],
    ['Anfrage-Ereignisse je Sitzung', 'Anfragen gesamt / Sitzungen. Zählt Ereignisse: eine Sitzung mit zwei Anfragen zählt doppelt. Keine Sitzungs-Conversion-Rate.'],
    ['Sitzungs-Conversion-Rate (GA4)', 'Anteil der Sitzungen mit mindestens einem form_submit_kontakt (GA4-Kennzahl sessionKeyEventRate:form_submit_kontakt). Leer, wenn GA4 das Ereignis nicht als Schlüsselereignis führt.'],
    ['Leere Vorzeitraum-Werte', 'Liegt ein Vorzeitraum vor dem ersten GA4-Datentag, bleiben Vorzeitraum und Δ leer. Leer heißt „kein Vergleich möglich“, nicht „kein Wachstum“.'],
    ['GA4-Datenbasis (SEO_GA4_Seiten)', '„vollständig“ oder „unvollständig, GA4-Daten ab …“, wenn der Zeitraum vor dem ersten GA4-Datentag beginnt; dann sind GSC- und GA4-Werte nicht direkt vergleichbar.'],
    ['Upload-Fehler', 'form_upload_fehler (abgelehnte oder gescheiterte Uploads).'],
    ['GA4-Schlüsselereignisse (Kontrolle)', 'Wert der GA4-Kennzahl keyEvents. Sollte „Anfragen gesamt“ entsprechen; Abweichung = Schlüsselereignis-Konfiguration in GA4 prüfen.'],
    ['Nicht gezählt', 'form_start und form_submit (automatische Formularversuche), Button-Klicks, Interaktionsschritte und Fehler zählen nie als Anfrage.'],
    ['Grenzen', 'Nur Besuche mit Analytics-Einwilligung; GA4 kann kleine Werte ausblenden (Schwellenwerte); Daten vor Einrichtung der Property fehlen, Vorzeiträume können daher 0 sein.'],
  ];
  writeTable_(ss, GA4.SHEETS.docs, rows[0], rows.slice(1), []);
}
