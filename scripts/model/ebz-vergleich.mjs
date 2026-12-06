#!/usr/bin/env node
// Vergleich des Energiemodells V2 mit der EBZ-Studie (12.09.2025):
// Berliner Mehrfamilienhaus, 5 Etagen zzgl. Keller, Schachtöffnung 0,10 m²,
// Wärmeverlustpotenzial 2024: 5.398 – 8.247 kWh.
//
// Unbekannte Objektparameter werden als Varianten gerechnet (keine Anpassung des
// Modells an das Ergebnis). Aufruf: node scripts/model/ebz-vergleich.mjs [--markdown]
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ctx = { window: {} };
for (const f of ["config", "climate-data", "climate-dwd", "energy"]) vm.runInNewContext(fs.readFileSync(path.join(root, `assets/js/smart-flap/${f}.js`), "utf8"), ctx);
const CFG = ctx.window.ElevonIQSmartFlapConfig, CLIMATE = ctx.window.ElevonIQSmartFlapClimate, E = ctx.window.ElevonIQSmartFlapEnergy;
const mp = CFG.energy.modelParameters;

export const EBZ = { label: "EBZ-Studie 12.09.2025, Berliner MFH", lowKWh: 5398, highKWh: 8247, openingM2: 0.10 };
export const VARIANTS = {
  stops: [5, 6],                 // 5 Etagen; mit Keller-Halt 6
  floorHeightM: [2.75, 2.90, 3.00],
  indoorTempC: [15, 18, 20],     // 15 °C Modellwert Wohnen (ifeu); höhere Werte für beheizte Treppenhäuser
};

export function runComparison(datasetIds) {
  const rows = [];
  for (const id of datasetIds) {
    const ds = CLIMATE.datasets[id];
    if (!ds) { rows.push({ dataset: id, missing: true }); continue; }
    for (const stops of VARIANTS.stops) for (const fh of VARIANTS.floorHeightM) for (const ti of VARIANTS.indoorTempC) {
      const kWh = E.heatLossKWh({ openingAreaM2: EBZ.openingM2, doorGapAreaM2: stops * mp.doorGapAreaPerStopM2.valueM2, heightM: stops * fh, indoorTempC: ti }, ds.bins, mp);
      rows.push({ dataset: id, stops, floorHeightM: fh, indoorTempC: ti, kWh, inRange: kWh >= EBZ.lowKWh && kWh <= EBZ.highKWh, deviationToMidPct: (kWh / ((EBZ.lowKWh + EBZ.highKWh) / 2) - 1) * 100 });
    }
  }
  return rows;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rows = runComparison(["dwd-00433-2024", "eu813"]);
  const fmt = (n) => n.toLocaleString("de-DE", { maximumFractionDigits: 0 });
  console.log(`| Klimadaten | Halte | Geschosshöhe | Innentemp. | Wärmeverlust offen | im EBZ-Bereich (${fmt(EBZ.lowKWh)}–${fmt(EBZ.highKWh)}) | Abw. zur Mitte |`);
  console.log("|---|---:|---:|---:|---:|---|---:|");
  for (const r of rows) {
    if (r.missing) { console.log(`| ${r.dataset} | – | – | – | Datensatz noch nicht erzeugt | – | – |`); continue; }
    console.log(`| ${r.dataset} | ${r.stops} | ${r.floorHeightM.toFixed(2).replace(".", ",")} m | ${String(r.indoorTempC).replace(".", ",")} °C | ${fmt(r.kWh)} kWh | ${r.inRange ? "ja" : "nein"} | ${r.deviationToMidPct > 0 ? "+" : ""}${r.deviationToMidPct.toFixed(0)} % |`);
  }
}
