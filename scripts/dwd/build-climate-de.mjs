#!/usr/bin/env node
// Bundesweite Klimadaten für das SMART FLAP Energiemodell (Build-Zeit, nicht bei Seitenaufruf).
//
// 1) Aus der geprüften Quelldatei (Standard):
//      node scripts/dwd/build-climate-de.mjs
//    liest assets/data/climate/de/dwd-de-2015-2025.txt + meta.json, prüft die Prüfsumme
//    und erzeugt assets/js/smart-flap/climate-dwd-de.js.
//
// 2) Vollständig aus DWD-Rohdaten (z. B. nach Download in einer Umgebung mit DWD-Zugang):
//      node scripts/dwd/build-climate-de.mjs --zips ./dwd-zips --stations ./TU_Stundenwerte_Beschreibung_Stationen.txt
//    ./dwd-zips enthält stundenwerte_TU_<id>_<von>_<bis>_hist.zip. Die Regionsmittelpunkte
//    werden aus der bestehenden Quelldatei übernommen. Ergebnis: neue Quelldatei + meta.json
//    (Prüfsumme aktualisiert) und climate-dwd-de.js.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipEntry, parseDwdHourly, weightedBins1K, parseStationList, selectStations, parseDeText, renderDeText, renderClimateDeJs, textChecksum } from "./lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const dir = path.join(root, "assets/data/climate/de");
const srcFile = path.join(dir, "dwd-de-2015-2025.txt");
const metaFile = path.join(dir, "meta.json");
const outFile = path.join(root, "assets/js/smart-flap/climate-dwd-de.js");

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]] : a), []));
const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
const years = Array.from({ length: meta.period[1] - meta.period[0] + 1 }, (_, i) => meta.period[0] + i);

if (args.zips) {
  const existing = parseDeText(fs.readFileSync(srcFile, "utf8"), years);
  const regionCentroids = Object.fromEntries(Object.entries(existing.regions).map(([k, r]) => [k, { label: r.label, centroid: r.centroid }]));
  const list = parseStationList(fs.readFileSync(args.stations, "latin1"));
  const files = fs.readdirSync(args.zips).filter((f) => /^stundenwerte_TU_\d{5}_\d{8}_\d{8}_hist\.zip$/.test(f));
  const fileOf = Object.fromEntries(files.map((f) => [f.split("_")[2], f]));
  const candidates = list.filter((s) => fileOf[s.id]).map((s) => ({ ...s, fileFrom: fileOf[s.id].split("_")[3], fileTo: fileOf[s.id].split("_")[4] }));
  const cache = new Map();
  const load = (id) => {
    if (cache.has(id)) return cache.get(id);
    const e = unzipEntry(fs.readFileSync(path.join(args.zips, fileOf[id])), (n) => /^produkt_tu_stunde_.*\.txt$/i.test(n));
    const text = e.data.toString("latin1");
    const per = years.map((y) => parseDwdHourly(text, y));
    const q = { per, missingTotal: per.reduce((a, p) => a + p.missingHours, 0), expectedTotal: per.reduce((a, p) => a + p.expectedHours, 0),
      missingPerYear: Object.fromEntries(per.map((p) => [p.year, p.missingHours])) };
    cache.set(id, q);
    return q;
  };
  const sel = meta.selection;
  const { assign, rejected } = selectStations(regionCentroids, candidates, load,
    { maxAltM: sel.maxAltM, fromDate: sel.fromDate, toDate: sel.fileToDate, maxMissingShare: sel.maxMissingShare, maxMissingPerYear: sel.maxMissingPerYear });
  const regions = {}, stations = {};
  for (const [k, a] of Object.entries(assign)) {
    regions[k] = { station: a.station, km: a.km, label: regionCentroids[k].label, centroid: regionCentroids[k].centroid };
    if (!stations[a.station]) {
      const c = candidates.find((x) => x.id === a.station), q = load(a.station);
      stations[a.station] = { name: c.name, state: c.state, lat: c.lat, lon: c.lon, alt: c.alt, fileFrom: c.fileFrom,
        missingPerYear: q.missingPerYear, bins: weightedBins1K(q.per.map((p) => p.values), meta.maxTempC) };
    }
  }
  const missingRegions = Object.keys(regionCentroids).filter((k) => !regions[k]);
  if (missingRegions.length) console.warn("Ohne Station (EU-Ersatz):", missingRegions.join(", "));
  const text = renderDeText({ regions, stations }, years);
  fs.writeFileSync(srcFile, text);
  Object.assign(meta, { checksum: textChecksum(text), chars: text.length, regions: Object.keys(regions).length,
    stations: Object.keys(stations).length, rejected, extraction: `Aus DWD-Rohdaten erzeugt am ${new Date().toISOString().slice(0, 10)} (scripts/dwd/build-climate-de.mjs --zips).` });
  fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2) + "\n");
}

const text = fs.readFileSync(srcFile, "utf8");
const cs = textChecksum(text);
if (cs !== meta.checksum || text.length !== meta.chars) throw new Error(`Prüfsumme der Quelldatei stimmt nicht (${cs}/${text.length} statt ${meta.checksum}/${meta.chars})`);
const parsed = parseDeText(text, years);
for (const s of Object.values(parsed.stations)) {
  if (s.bins.some((b) => b.t >= meta.maxTempC)) throw new Error(`Station ${s.id}: Intervall ≥ ${meta.maxTempC} °C`);
}
fs.writeFileSync(outFile, renderClimateDeJs(parsed, meta));
console.log(`climate-dwd-de.js: ${Object.keys(parsed.regions).length} Regionen, ${Object.keys(parsed.stations).length} Stationen, ${fs.statSync(outFile).size} Bytes`);
