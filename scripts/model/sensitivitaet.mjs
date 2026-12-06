#!/usr/bin/env node
// Sensitivitätsanalyse Energiemodell V2 für den EBZ-Vergleichsfall (Berliner MFH,
// 5 Etagen zzgl. Keller, Schachtöffnung 0,10 m²). Gleiche Gebäudeparameter für alle Klimadaten.
// Aufruf: node scripts/model/sensitivitaet.mjs > docs/smart-flap-sensitivitaet.md
// Keine Kalibrierung: Es werden nur Parameter variiert und Ergebnisse gegenübergestellt.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ctx = { window: {} };
for (const f of ["config", "climate-data", "climate-dwd", "energy"]) vm.runInNewContext(fs.readFileSync(path.join(root, `assets/js/smart-flap/${f}.js`), "utf8"), ctx);
const CFG = ctx.window.ElevonIQSmartFlapConfig, K = ctx.window.ElevonIQSmartFlapClimate, E = ctx.window.ElevonIQSmartFlapEnergy;
const mp = CFG.energy.modelParameters;
const eff = CFG.energy.modelV2.heatingSystems.konventionell.efficiency;

export const BASE = { stops: 6, floorHeightM: 2.90, indoorTempC: 15, gapPerStopM2: 0.029, openingAreaM2: 0.10, openingShare: 1, cdOpening: 1, cdDoorGap: 1, stackHeightFactor: 1 };
export const CLIMATES = [["eu813", "EU-Referenz"], ["dwd-00433-2024", "Berlin 2024"], ["dwd-00433-2015-2025", "Berlin Ø 2015–2025"]];
export const EBZ = { low: 5398, high: 8247 };

export function lossOpen(over, climateId) {
  const p = { ...BASE, ...over };
  return E.heatLossKWh({
    openingAreaM2: p.openingAreaM2, doorGapAreaM2: p.stops * p.gapPerStopM2, heightM: p.stops * p.floorHeightM, indoorTempC: p.indoorTempC,
    openingShare: p.openingShare, cdOpening: p.cdOpening, cdDoorGap: p.cdDoorGap, stackHeightFactor: p.stackHeightFactor,
  }, K.datasets[climateId].bins, mp);
}
/** vermeidbare Nutzwärme bei Schließanteil s und Restleckage r (Anteil der Öffnungsfläche) */
export function avoidable(over, climateId, s, r) {
  const open = lossOpen(over, climateId);
  const closed = r > 0 ? lossOpen({ ...over, openingShare: (over.openingShare ?? BASE.openingShare) * r }, climateId) : 0;
  return s * (open - closed);
}

const k = (n) => Math.round(n).toLocaleString("de-DE");
const mark = (n) => (n >= EBZ.low && n <= EBZ.high ? " ✓" : "");
const row = (cells) => "| " + cells.join(" | ") + " |";
const head = (cols) => row(cols) + "\n" + row(cols.map((_, i) => (i ? "---:" : "---")));

function table(title, label, values, over) {
  const out = [`### ${title}`, "", head([label, ...CLIMATES.map((c) => c[1])])];
  for (const v of values) out.push(row([v.label, ...CLIMATES.map(([id]) => k(lossOpen(over(v.value), id)) + mark(lossOpen(over(v.value), id)))]));
  return out.join("\n");
}

export function report() {
  const L = [];
  L.push("# SMART FLAP – Sensitivitätsanalyse Energiemodell V2", "");
  L.push("Grundfall (EBZ-Objekt): 6 Halte (5 Etagen zzgl. Keller), Geschosshöhe 2,90 m, H = 17,4 m, Innentemperatur 15 °C, Türspalt 0,029 m²/Halt (A1 = 0,174 m²), Öffnung A2 = 0,10 m², Durchflussbeiwerte 1,0, wirksame Öffnung 100 %, Höhenfaktor 1,0. Identische Gebäudeparameter für alle Klimadaten. Werte in kWh pro Jahr und Schacht; ✓ = innerhalb des EBZ-Bereichs 5.398–8.247 kWh (Bezug: Wärmeverlust bei offener Öffnung).", "");
  L.push("Erzeugt mit `node scripts/model/sensitivitaet.mjs`. Keine Kalibrierung.", "");

  // A: Kette Nutzwärme → vermeidbar → Endenergie
  L.push("## A. Nutzwärmeverlust, vermeidbare Nutzwärme und Endenergie (Grundfall)", "");
  L.push(head(["Größe", ...CLIMATES.map((c) => c[1])]));
  L.push(row(["Nutzwärmeverlust bei dauerhaft offener Öffnung", ...CLIMATES.map(([id]) => k(lossOpen({}, id)))]));
  for (const s of [0.8, 0.9, 0.95]) L.push(row([`vermeidbare Nutzwärme, Schließanteil ${s * 100} %`, ...CLIMATES.map(([id]) => k(avoidable({}, id, s, 0)))]));
  for (const s of [0.8, 0.9, 0.95]) L.push(row([`Endenergieeinsparung (÷ ${eff * 100} %), ${s * 100} %`, ...CLIMATES.map(([id]) => k(avoidable({}, id, s, 0) / eff))]));
  L.push("", "Nutzwärme = Wärme, die über die Schachtöffnung entweicht. Vermeidbare Nutzwärme = Differenz der Verluste vor und nach der Maßnahme. Endenergie = vermeidbare Nutzwärme ÷ Heizungsnutzungsgrad. Primärenergie wird nicht berechnet.", "");

  L.push("## B. Parameter einzeln variiert (Nutzwärmeverlust bei offener Öffnung)", "");
  L.push(table("B1. Innentemperatur", "Innentemperatur", [12, 14, 15, 16, 18, 20].map((t) => ({ label: `${t} °C`, value: t })), (v) => ({ indoorTempC: v })), "");
  L.push(table("B2. Türspaltfläche je Haltestelle", "Türspalt", [0.015, 0.020, 0.029].map((g) => ({ label: `${g.toFixed(3).replace(".", ",")} m²`, value: g })), (v) => ({ gapPerStopM2: v })), "");
  L.push(table("B3. Wirksame Schachtöffnung (Gitter, Lamellen)", "wirksamer Anteil von 0,10 m²", [1, 0.8, 0.6, 0.5].map((x) => ({ label: `${x * 100} %`, value: x })), (v) => ({ openingShare: v })), "");
  L.push(table("B4. Durchflussbeiwerte (Strömungswiderstände)", "Cd Öffnung / Cd Türspalt", [[1, 1], [0.65, 1], [0.61, 1], [0.65, 0.65], [0.61, 0.61]].map(([a, b]) => ({ label: `${String(a).replace(".", ",")} / ${String(b).replace(".", ",")}`, value: [a, b] })), (v) => ({ cdOpening: v[0], cdDoorGap: v[1] })), "");
  L.push(table("B5. Wirksame Höhe für den thermischen Auftrieb", "Höhe", [
    { label: "H = 6 × 2,90 = 17,4 m (ifeu)", value: { stackHeightFactor: 1 } },
    { label: "H = 5 × 2,90 = 14,5 m (ohne Keller)", value: { stops: 5 } },
    { label: "Faktor 0,75 (13,1 m)", value: { stackHeightFactor: 0.75 } },
    { label: "Faktor 0,5 (8,7 m, neutrale Ebene mittig)", value: { stackHeightFactor: 0.5 } },
  ], (v) => v), "");

  L.push("### B6. Klappenöffnungszeiten und Restleckage (vermeidbare Nutzwärme, Berlin Ø 2015–2025)", "");
  const res = [0, 0.05, 0.1, 0.2];
  L.push(head(["wirksamer Schließanteil", ...res.map((r) => `Restleckage ${r * 100} %`)]));
  for (const s of [0.8, 0.9, 0.95, 0.98]) L.push(row([`${s * 100} % (Klappe in ${Math.round((1 - s) * 100)} % der Verluststunden offen)`, ...res.map((r) => k(avoidable({}, "dwd-00433-2015-2025", s, r)))]));
  L.push("", "Restleckage als Anteil der Öffnungsfläche bei geschlossener Klappe. Öffnungszeiten sind Szenarioannahmen, keine Vorgaben für die sicherheitstechnische Steuerung.", "");

  L.push("## C. Kombinationen (Nutzwärmeverlust bei offener Öffnung)", "");
  const combos = [
    ["Grundfall ifeu (alle Korrekturen 1,0)", {}],
    ["Cd 0,61 für Öffnung und Türspalte", { cdOpening: 0.61, cdDoorGap: 0.61 }],
    ["Cd 0,61 + 5 Halte", { cdOpening: 0.61, cdDoorGap: 0.61, stops: 5 }],
    ["Cd 0,61 + Türspalt 0,020 m²", { cdOpening: 0.61, cdDoorGap: 0.61, gapPerStopM2: 0.020 }],
    ["Cd 0,61 + Höhenfaktor 0,75", { cdOpening: 0.61, cdDoorGap: 0.61, stackHeightFactor: 0.75 }],
    ["Innentemperatur 12 °C (sonst Grundfall)", { indoorTempC: 12 }],
  ];
  L.push(head(["Kombination", ...CLIMATES.map((c) => c[1])]));
  for (const [label, over] of combos) L.push(row([label, ...CLIMATES.map(([id]) => k(lossOpen(over, id)) + mark(lossOpen(over, id)))]));
  L.push("");
  return L.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(report());
