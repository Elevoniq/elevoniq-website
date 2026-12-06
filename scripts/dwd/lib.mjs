// Hilfsfunktionen für die Aufbereitung stündlicher DWD-Lufttemperaturen
// (Climate Data Center, observations_germany/climate/hourly/air_temperature).
// Ohne externe Abhängigkeiten; getestet in tests/smart-flap-dwd.test.mjs.
import zlib from "node:zlib";

/** Liest eine Datei aus einem ZIP-Archiv (Methoden 0 = stored, 8 = deflate). */
export function unzipEntry(buf, predicate) {
  const sig = 0x06054b50;
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === sig) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Kein gültiges ZIP-Archiv (Endsatz fehlt)");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const names = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("ZIP-Verzeichnis beschädigt");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("latin1", p + 46, p + 46 + nameLen);
    names.push(name);
    if (predicate(name)) {
      const lNameLen = buf.readUInt16LE(local + 26), lExtraLen = buf.readUInt16LE(local + 28);
      const start = local + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + csize);
      if (method === 0) return { name, data: Buffer.from(data) };
      if (method === 8) return { name, data: zlib.inflateRawSync(data) };
      throw new Error(`ZIP-Methode ${method} nicht unterstützt`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error("Datei nicht im Archiv gefunden. Enthalten: " + names.join(", "));
}

/** Anzahl Stunden eines Jahres (UTC). */
export function hoursInYear(year) {
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 3600000;
}

/**
 * Liest eine DWD-Produktdatei (produkt_tu_stunde_*.txt, Semikolon-getrennt) und
 * liefert die Stundenwerte eines Jahres. MESS_DATUM = JJJJMMTTHH (UTC).
 * Fehlwerte (-999) und fehlende Zeitstempel werden erkannt, nicht aufgefüllt.
 */
export function parseDwdHourly(text, year) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const head = lines[0].split(";").map((h) => h.trim().toUpperCase());
  const iDate = head.indexOf("MESS_DATUM"), iTemp = head.indexOf("TT_TU"), iStation = head.indexOf("STATIONS_ID"), iQn = head.indexOf("QN_9");
  if (iDate < 0 || iTemp < 0) throw new Error("Spalten MESS_DATUM/TT_TU fehlen");
  const values = new Map();
  let station = null, invalid = 0;
  const qualities = {};
  for (let k = 1; k < lines.length; k++) {
    const c = lines[k].split(";").map((x) => x.trim());
    const d = c[iDate];
    if (!d || d.slice(0, 4) !== String(year)) continue;
    if (station === null && iStation >= 0) station = c[iStation].padStart(5, "0");
    const t = Number(c[iTemp]);
    if (!Number.isFinite(t) || t <= -999) { invalid++; continue; }
    const ts = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10));
    values.set(ts, t);
    if (iQn >= 0) qualities[c[iQn]] = (qualities[c[iQn]] || 0) + 1;
  }
  const expected = hoursInYear(year);
  const missing = [];
  const start = Date.UTC(year, 0, 1);
  for (let h = 0; h < expected; h++) {
    const ts = start + h * 3600000;
    if (!values.has(ts)) missing.push(ts);
  }
  return { station, year, expectedHours: expected, presentHours: values.size, invalidValues: invalid,
    missingHours: missing.length, missingRanges: toRanges(missing), qualityLevels: qualities, values };
}

function toRanges(list) {
  const out = [];
  for (const ts of list) {
    const last = out[out.length - 1];
    if (last && ts - last.toTs === 3600000) last.toTs = ts;
    else out.push({ fromTs: ts, toTs: ts });
  }
  return out.map((r) => ({ from: new Date(r.fromTs).toISOString().slice(0, 13) + ":00Z", to: new Date(r.toTs).toISOString().slice(0, 13) + ":00Z", hours: (r.toTs - r.fromTs) / 3600000 + 1 }));
}

/** Fasst Stundenwerte verlustfrei in 0,1-K-Intervalle zusammen (DWD-Auflösung 0,1 °C). */
export function toBins(values) {
  const m = new Map();
  for (const t of values.values()) {
    const key = Math.round(t * 10);
    m.set(key, (m.get(key) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, h]) => ({ t: k / 10, h }));
}

/** Erzeugt den Inhalt von assets/js/smart-flap/climate-dwd.js aus Datensatz-Objekten. */
// Für die Website werden nur Intervalle unterhalb von maxTempC ausgeliefert: bei höheren
// Außentemperaturen ist ΔT = max(0, Ti − Ta) für alle Modell-Innentemperaturen (≤ 22 °C) null.
export function renderClimateJs(datasets, maxTempC = 25) {
  const body = datasets.map((d) => `  store.datasets[${JSON.stringify(d.id)}] = ${JSON.stringify({
    id: d.id, label: d.label, source: d.source, sourceUrl: d.sourceUrl, regional: true, kind: d.kind,
    station: d.station, year: d.year, years: d.years, totalHours: d.presentHours, expectedHours: d.expectedHours,
    missingHours: d.missingHours, binsMaxTempC: maxTempC, bins: d.bins.filter((b) => b.t < maxTempC),
  })};`).join("\n");
  return `/**
 * smart-flap/climate-dwd.js — GENERIERT durch scripts/dwd/build-climate.mjs
 * Regionale Klimadatensätze (DWD Climate Data Center, stündliche Lufttemperatur).
 * Nicht von Hand bearbeiten. Quelle der Wahrheit: assets/data/climate/*.json
 */
(function (root) {
  'use strict';
  var store = root.ElevonIQSmartFlapClimate = root.ElevonIQSmartFlapClimate || { datasets: {} };
  store.datasets = store.datasets || {};
${body}
})(typeof window !== 'undefined' ? window : this);
`;
}

/**
 * Mittleres Jahr aus mehreren Jahren: Stunden je 0,1-K-Intervall / Anzahl Jahre.
 * Fehlende Stunden der Einzeljahre werden nicht aufgefüllt (dokumentiert).
 */
export function meanYearBins(perYearValues) {
  const m = new Map();
  for (const values of perYearValues) for (const t of values.values()) {
    const key = Math.round(t * 10);
    m.set(key, (m.get(key) || 0) + 1);
  }
  const n = perYearValues.length;
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, h]) => ({ t: k / 10, h: Math.round((h / n) * 10000) / 10000 }));
}

// ──────────────────────────────────────────────────────────────
// Bundesweite Klimadaten (PLZ-Leitregion → DWD-Station, mittleres Jahr)
// ──────────────────────────────────────────────────────────────

/** Prüfsumme (31er-Polynom, uint32) über einen String – identisch zur Browser-Extraktion. */
export function textChecksum(s) {
  let c = 0;
  for (let i = 0; i < s.length; i++) c = (c * 31 + s.charCodeAt(i)) >>> 0;
  return c;
}

/** Großkreisentfernung in km. */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180, R = 6371;
  const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Mittleres Jahr in 1-K-Intervallen [k, k+1): stundengewichtete Mitteltemperatur
 * und mittlere Stunden je Jahr. Intervalle ab maxTempC entfallen (ΔT = 0 für alle
 * Modell-Innentemperaturen). Fehlende Stunden werden nicht aufgefüllt.
 */
export function weightedBins1K(perYearValues, maxTempC = 22, digits = 2) {
  const sum = new Map(), cnt = new Map();
  for (const values of perYearValues) for (const t of values.values()) {
    if (t >= maxTempC) continue;
    const k = Math.floor(t);
    sum.set(k, (sum.get(k) || 0) + t);
    cnt.set(k, (cnt.get(k) || 0) + 1);
  }
  const n = perYearValues.length, f = 10 ** digits;
  return [...cnt.keys()].sort((a, b) => a - b).map((k) => ({
    t: Math.round((sum.get(k) / cnt.get(k)) * f) / f,
    h: Math.round((cnt.get(k) / n) * f) / f,
  }));
}

/**
 * Stationsliste des DWD (TU_Stundenwerte_Beschreibung_Stationen.txt, feste Spalten):
 * Stations_id von_datum bis_datum Stationshoehe geoBreite geoLaenge Stationsname Bundesland Abgabe
 */
export function parseStationList(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(\d{1,5})\s+(\d{8})\s+(\d{8})\s+(-?\d+)\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)\s+(.+?)\s{2,}(\S.*?)\s{2,}\S+\s*$/);
    if (!m) continue;
    out.push({ id: m[1].padStart(5, "0"), from: m[2], to: m[3], alt: Number(m[4]), lat: Number(m[5]), lon: Number(m[6]), name: m[7].trim(), state: m[8].trim() });
  }
  return out;
}

/**
 * Stationsauswahl je PLZ-Leitregion: nächstgelegene Kandidatin, die die Kriterien erfüllt.
 * candidates: [{ id, lat, lon, alt, from, fileTo }]; quality(id) → { missingTotal, expectedTotal, missingPerYear }
 */
export function selectStations(regions, candidates, quality, rule) {
  const assign = {}, rejected = new Map();
  const ok = candidates.filter((c) => c.alt <= rule.maxAltM && c.from <= rule.fromDate && c.fileTo >= rule.toDate);
  for (const [key, reg] of Object.entries(regions)) {
    const sorted = ok.map((c) => ({ c, km: haversineKm(reg.centroid[0], reg.centroid[1], c.lat, c.lon) })).sort((a, b) => a.km - b.km);
    for (const { c, km } of sorted) {
      const q = quality(c.id);
      if (!q) continue;
      const maxYear = Math.max(...Object.values(q.missingPerYear));
      if (q.missingTotal <= q.expectedTotal * rule.maxMissingShare && maxYear <= rule.maxMissingPerYear) {
        assign[key] = { station: c.id, km: Math.round(km * 10) / 10 };
        break;
      }
      rejected.set(c.id, { id: c.id, name: c.name, missingTotal: q.missingTotal });
    }
  }
  return { assign, rejected: [...rejected.values()] };
}

/**
 * Liest die bundesweite Quelldatei (Zeilen R|…, S|…, B|…).
 *   R|PLZ2|Station|km|Bezeichnung|Breite|Länge
 *   S|Station|Name|Bundesland|Breite|Länge|Höhe|Beginn der Datei|Fehlstunden je Jahr (kommagetrennt)
 *   B|Station|t,h;t,h;…   (t = gewichtete Mitteltemperatur des 1-K-Intervalls, h = Stunden je Jahr)
 */
export function parseDeText(text, years) {
  const regions = {}, stations = {};
  for (const line of text.split("\n")) {
    if (!line) continue;
    const c = line.split("|");
    if (c[0] === "R") regions[c[1]] = { station: c[2], km: Number(c[3]), label: c[4], centroid: [Number(c[5]), Number(c[6])] };
    else if (c[0] === "S") {
      const missing = c[8].split(",").map(Number);
      stations[c[1]] = { id: c[1], name: c[2], state: c[3], lat: Number(c[4]), lon: Number(c[5]), alt: Number(c[6]), fileFrom: c[7],
        missingPerYear: Object.fromEntries(years.map((y, i) => [y, missing[i]])) };
    } else if (c[0] === "B") {
      if (!stations[c[1]]) throw new Error(`Intervalle ohne Stationszeile: ${c[1]}`);
      stations[c[1]].bins = c[2].split(";").map((p) => { const [t, h] = p.split(",").map(Number); return { t, h }; });
    } else throw new Error(`Unbekannte Zeile: ${line.slice(0, 20)}`);
  }
  for (const [k, r] of Object.entries(regions)) if (!stations[r.station] || !stations[r.station].bins) throw new Error(`Region ${k}: Station ${r.station} fehlt`);
  return { regions, stations };
}

/** Schreibt die Quelldatei aus Regionen, Stationen und Intervallen (Gegenstück zu parseDeText). */
export function renderDeText({ regions, stations }, years) {
  const lines = [];
  for (const k of Object.keys(regions).sort()) { const r = regions[k]; lines.push(["R", k, r.station, r.km, r.label, r.centroid[0], r.centroid[1]].join("|")); }
  const ids = Object.keys(stations).sort();
  for (const id of ids) { const s = stations[id]; lines.push(["S", id, s.name, s.state, s.lat, s.lon, s.alt, s.fileFrom, years.map((y) => s.missingPerYear[y]).join(",")].join("|")); }
  for (const id of ids) lines.push(["B", id, stations[id].bins.map((b) => b.t + "," + b.h).join(";")].join("|"));
  return lines.join("\n") + "\n";
}

/** Erzeugt assets/js/smart-flap/climate-dwd-de.js (kompakt; Intervalle als Zeichenkette, Dekodierung beim Laden). */
export function renderClimateDeJs({ regions, stations }, meta) {
  const years = meta.period[1] - meta.period[0] + 1;
  const ds = {}, packed = {};
  for (const id of Object.keys(stations).sort()) {
    const s = stations[id];
    const missingTotal = Object.values(s.missingPerYear).reduce((a, b) => a + b, 0);
    ds[id] = {
      n: s.name, st: s.state, alt: s.alt, mt: missingTotal,
      my: Math.max(...Object.values(s.missingPerYear)),
      th: Math.round(s.bins.reduce((a, b) => a + b.h, 0)), mh: Math.round(missingTotal / years),
    };
    packed[id] = s.bins.map((b) => b.t + "," + b.h).join(";");
  }
  const reg = Object.fromEntries(Object.keys(regions).sort().map((k) => [k, [regions[k].station, regions[k].km, regions[k].label]]));
  return `/**
 * smart-flap/climate-dwd-de.js — GENERIERT durch scripts/dwd/build-climate-de.mjs
 * Bundesweite Klimadaten: PLZ-Leitregion → DWD-Station, mittleres Jahr ${meta.period[0]}–${meta.period[1]}.
 * ${meta.binning}
 * Quelle: ${meta.source}. Quelldatei-Prüfsumme ${meta.checksum}.
 * Wird nur nachgeladen, wenn die gebäudebezogene Abschätzung aktiv ist (Preview).
 * Nicht von Hand bearbeiten. Quelle der Wahrheit: assets/data/climate/de/
 */
(function (root) {
  'use strict';
  var store = root.ElevonIQSmartFlapClimate = root.ElevonIQSmartFlapClimate || { datasets: {} };
  store.datasets = store.datasets || {};
  store.regions = store.regions || {};
  var P = ${JSON.stringify(meta.period)}, MAXT = ${meta.maxTempC};
  var S = ${JSON.stringify(ds)};
  var B = ${JSON.stringify(packed)};
  var R = ${JSON.stringify(reg)};
  Object.keys(S).forEach(function (id) {
    var s = S[id];
    store.datasets['dwd-de-' + id] = {
      id: 'dwd-de-' + id,
      label: s.n + ' (DWD ' + id + '), Mittel ' + P[0] + '\\u2013' + P[1],
      source: 'DWD Climate Data Center, stündliche Lufttemperatur 2 m (TT_TU), Station ' + id + ', mittleres Jahr ' + P[0] + '\\u2013' + P[1],
      sourceUrl: ${JSON.stringify(meta.sourceUrl)},
      regional: true, kind: 'multi-year-mean-1k', station: id, state: s.st, altitudeM: s.alt, period: P,
      totalHours: s.th, missingHours: s.mh, missingTotal: s.mt, missingMaxPerYear: s.my, binsMaxTempC: MAXT,
      bins: B[id].split(';').map(function (p) { var x = p.split(','); return { t: +x[0], h: +x[1] }; })
    };
  });
  Object.keys(R).forEach(function (k) {
    store.regions[k] = { dataset: 'dwd-de-' + R[k][0], station: R[k][0], km: R[k][1], label: 'PLZ ' + k + 'xxx (' + R[k][2] + ')' };
  });
  store.regionalLoaded = true;
})(typeof window !== 'undefined' ? window : this);
`;
}
