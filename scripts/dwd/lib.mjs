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
