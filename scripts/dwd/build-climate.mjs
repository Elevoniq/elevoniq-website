#!/usr/bin/env node
// Erzeugt regionale Klimadatensätze für das SMART FLAP Energiemodell aus DWD-Stundenwerten.
//
// Aufruf (beim Build bzw. manuell, NICHT bei jedem Seitenaufruf):
//   node scripts/dwd/build-climate.mjs --station 00433 --year 2024
//   node scripts/dwd/build-climate.mjs --station 00433 --from 2015 --to 2025   (mittleres Jahr)
//   node scripts/dwd/build-climate.mjs --station 00433 --year 2024 --file ./stundenwerte_TU_00433_..._hist.zip
//
// Ablauf: ZIP vom DWD Climate Data Center laden (oder lokale Datei), Produktdatei lesen,
// Jahr filtern, Fehlwerte erkennen (nicht auffüllen), in 0,1-K-Intervalle zusammenfassen,
// assets/data/climate/<id>.json schreiben und assets/js/smart-flap/climate-dwd.js neu erzeugen.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipEntry, parseDwdHourly, toBins, renderClimateJs, meanYearBins } from "./lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BASE = "https://opendata.dwd.de/climate_environment/CDC/observations_germany/climate/hourly/air_temperature/historical/";
const STATIONS = { "00433": "Berlin-Tempelhof", "00427": "Berlin-Brandenburg", "00403": "Berlin-Dahlem (FU)" };

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]] : a), []));
const station = String(args.station || "00433").padStart(5, "0");
const from = Number(args.from || args.year || 2024), to = Number(args.to || args.year || 2024);
if (!Number.isInteger(from) || !Number.isInteger(to) || to < from) throw new Error("--year bzw. --from/--to fehlen");
const year = from;

async function loadZip() {
  if (args.file) return { buf: fs.readFileSync(args.file), url: path.basename(args.file) };
  const listing = await (await fetch(BASE)).text();
  const m = [...listing.matchAll(new RegExp(`stundenwerte_TU_${station}_\\d{8}_\\d{8}_hist\\.zip`, "g"))].map((x) => x[0]);
  if (!m.length) throw new Error(`Keine historische Datei für Station ${station} gefunden`);
  const url = BASE + m.sort().pop();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download fehlgeschlagen: ${res.status} ${url}`);
  return { buf: Buffer.from(await res.arrayBuffer()), url };
}

const { buf, url } = await loadZip();
const entry = unzipEntry(buf, (n) => /^produkt_tu_stunde_.*\.txt$/i.test(n));
const text = entry.data.toString("latin1");
const perYear = [];
for (let y = from; y <= to; y++) perYear.push(parseDwdHourly(text, y));
for (const p of perYear) if (p.station && p.station !== station) throw new Error(`Station in der Datei (${p.station}) passt nicht zu --station ${station}`);
const multi = to > from;
const parsed = multi ? {
  expectedHours: perYear.reduce((a, p) => a + p.expectedHours, 0) / perYear.length,
  presentHours: perYear.reduce((a, p) => a + p.presentHours, 0) / perYear.length,
  missingHours: perYear.reduce((a, p) => a + p.missingHours, 0),
  invalidValues: perYear.reduce((a, p) => a + p.invalidValues, 0),
  missingRanges: perYear.flatMap((p) => p.missingRanges),
  qualityLevels: perYear.reduce((q, p) => { for (const k in p.qualityLevels) q[k] = (q[k] || 0) + p.qualityLevels[k]; return q; }, {}),
  perYear: perYear.map((p) => ({ year: p.year, present: p.presentHours, expected: p.expectedHours, missing: p.missingHours })),
} : perYear[0];

const id = args.id || (multi ? `dwd-${station}-${from}-${to}` : `dwd-${station}-${year}`);
const dataset = {
  id,
  label: `${STATIONS[station] || "DWD-Station " + station} (DWD ${station}), ${multi ? "Mittel " + from + "–" + to : year}`,
  source: `DWD Climate Data Center, stündliche Lufttemperatur 2 m (TT_TU), Station ${station}, Datei ${entry.name}`,
  sourceUrl: url.startsWith("http") ? url : BASE,
  kind: multi ? "multi-year-mean" : "measured-year",
  station, year: multi ? undefined : year, years: multi ? [from, to] : undefined,
  perYear: parsed.perYear,
  expectedHours: parsed.expectedHours,
  presentHours: parsed.presentHours,
  missingHours: parsed.missingHours,
  invalidValues: parsed.invalidValues,
  missingRanges: parsed.missingRanges,
  qualityLevels: parsed.qualityLevels,
  generatedAt: new Date().toISOString(),
  note: multi
    ? "Mittleres Jahr (Stunden je Intervall / Anzahl Jahre). Fehlende Stunden der Einzeljahre werden nicht aufgefüllt."
    : "Fehlende Stunden werden nicht aufgefüllt; das Modell summiert nur gemessene Stunden. Einzeljahr, nicht repräsentativ.",
  bins: multi ? meanYearBins(perYear.map((p) => p.values)) : toBins(parsed.values),
};

const dataDir = path.join(root, "assets/data/climate");
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, `${id}.json`), JSON.stringify(dataset, null, 1) + "\n");

const all = fs.readdirSync(dataDir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), "utf8")));
fs.writeFileSync(path.join(root, "assets/js/smart-flap/climate-dwd.js"), renderClimateJs(all));

console.log(`${id}: ${parsed.presentHours}/${parsed.expectedHours} Stunden (je Jahr), ${parsed.missingHours} fehlend, ${dataset.bins.length} Intervalle`);
for (const r of parsed.missingRanges.slice(0, 20)) console.log(`  fehlt: ${r.from} – ${r.to} (${r.hours} h)`);
