#!/usr/bin/env node
// Validierung Energiemodell V2.1 (SMART FLAP): Durchflussbeiwert und Innentemperatur
// einzeln und kombiniert, Vergleich mit empirischen (EBZ 2025, GWH/EBZ 2023, B.A.S.E.)
// und theoretischen (ifeu 2021) Vergleichsgrundlagen, getrennt nach Energieebene.
// KEINE Kalibrierung: Parameter werden variiert und gegenübergestellt, nicht angepasst.
// Aufruf: node scripts/model/validierung.mjs > docs/smart-flap-validierung.md
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ctx = { window: {} };
for (const f of ["config", "climate-data", "climate-dwd", "climate-dwd-de", "energy"]) vm.runInNewContext(fs.readFileSync(path.join(root, `assets/js/smart-flap/${f}.js`), "utf8"), ctx);
const CFG = ctx.window.ElevonIQSmartFlapConfig, K = ctx.window.ElevonIQSmartFlapClimate, E = ctx.window.ElevonIQSmartFlapEnergy;
const mp = CFG.energy.modelParameters, M = CFG.energy.modelV2;
const eff = M.heatingSystems.konventionell.efficiency;

// EBZ 2025: Referenzobjekte Berlin-Marzahn (12685), baugleich, MFH, 5 Etagen + Keller, ein Schacht,
// Öffnung 250 × 400 mm = 0,10 m², Jalousieklappen. Messzeitraum 28.11.2024–21.07.2025,
// mit stündlichen DWD-Temperaturen auf das Kalenderjahr 2024 hochgerechnet.
export const EBZ = {
  open: "Krummenseer Straße 18, 12685 Berlin (Klappe offen)",
  closed: "Zinndorfer Straße 9, 12685 Berlin (Klappe geschlossen)",
  usefulLow: 5398, usefulHigh: 8247, finalLow: 6351, finalHigh: 9703, efficiency: 0.85,
  openingGeomM2: 0.25 * 0.40,
};
const STOPS = [5, 6], FLOOR_H = [2.75, 2.90, 3.00], TEMPS = [12, 15], CDS = M.dischargeVariants;
const k = (n) => Math.round(n).toLocaleString("de-DE");
const d = (n, x = 2) => n.toLocaleString("de-DE", { minimumFractionDigits: x, maximumFractionDigits: x });
const pct = (n) => (n > 0 ? "+" : "") + Math.round(n * 100) + " %";
const row = (c) => "| " + c.join(" | ") + " |";
const head = (c, text = 1) => row(c) + "\n" + row(c.map((_, i) => (i < text ? "---" : "---:")));
const inEbz = (n) => (n >= EBZ.usefulLow && n <= EBZ.usefulHigh ? "im Bereich" : n < EBZ.usefulLow ? "darunter" : "darüber");
const mid = (EBZ.usefulLow + EBZ.usefulHigh) / 2;

function loss({ stops = 6, fh = 2.90, ti = 15, cd = 1, share = 1, ds = "dwd-00433-2024" }) {
  return E.heatLossKWh({ openingAreaM2: EBZ.openingGeomM2, openingShare: share, cdOpening: cd, doorGapAreaM2: stops * mp.doorGapAreaPerStopM2.valueM2, heightM: stops * fh, indoorTempC: ti }, K.datasets[ds].bins, mp);
}

const out = [];
const p = (...l) => out.push(...l);
p("# SMART FLAP – Validierung Energiemodell V2.1", "",
  "_Generiert mit `node scripts/model/validierung.mjs`. Alle Zahlen sind Modellrechnungen; es wurde nichts auf Messwerte oder Amortisationsziele kalibriert._", "",
  "## 1. Vergleichsobjekte EBZ 2025", "",
  `- Klappe offen: ${EBZ.open}`, `- Klappe geschlossen: ${EBZ.closed}`,
  "- Baugleich: MFH, 5 Etagen + Keller, ein Schacht, Öffnung 250 × 400 mm = 0,10 m² (geometrisch), Jalousieklappen",
  "- Messzeitraum 28.11.2024–21.07.2025, mit stündlichen DWD-Temperaturen auf das Kalenderjahr 2024 hochgerechnet",
  `- Ergebnis: Nutzwärmepotenzial ${k(EBZ.usefulLow)}–${k(EBZ.usefulHigh)} kWh/a, Endenergie ${k(EBZ.finalLow)}–${k(EBZ.finalHigh)} kWh/a (Nutzungsgrad 85 %); die beiden Werte stammen aus unterschiedlichen Volumenstrom-Messpunkten`,
  "- Unbekannt: Haltestellen (5 oder 6), Schachthöhe, Temperaturverläufe im Gebäude, verwendete DWD-Station, aerodynamisch wirksame Fläche der Jalousieklappe", "",
  "Modellgrößen: geometrische Fläche 0,10 m², freier Anteil 1,0 (unbekannt; Sensitivität in Abschnitt 4), Türspalt 0,029 m² je Halt, Höhe = Halte × Geschosshöhe, Klima Berlin-Tempelhof 2024 (DWD 00433, 0,1 K, 4 fehlende Stunden). Nächstgelegene Station Marzahn (00420, 1,7 km) hat 2024 keine Daten; Tempelhof entspricht Marzahn klimatologisch (Abschnitt 6).", "");

p("## 2. Energieebenen – was wird womit verglichen", "",
  head(["Größe", "EBZ 2025", "Modell", "Vergleichbar?"], 4),
  row(["Wärmeverlust bei offener Öffnung (Nutzwärme)", `Nutzwärmepotenzial ${k(EBZ.usefulLow)}–${k(EBZ.usefulHigh)} kWh`, "Wärmeverlust offen (Q, ifeu-Formel)", "ja – gleiche Ebene"]),
  row(["vermeidbare Nutzwärme", "Potenzial × wirksamer Schließanteil (nicht gemessen)", "Schließanteil × (offen − geschlossen)", "nur rechnerisch"]),
  row(["Endenergie", `${k(EBZ.finalLow)}–${k(EBZ.finalHigh)} kWh (= Nutzwärme ÷ 0,85)`, "vermeidbare Nutzwärme ÷ 0,85", "ja – gleiche Umrechnung"]),
  row(["Gesamtenergiebedarf Gebäude", "GWH/EBZ 2023: −7,5 %", "nicht modelliert", "nein – Bezugsgröße fehlt"]), "",
  `Prüfung Umrechnung EBZ: ${k(EBZ.usefulLow)} ÷ 0,85 = ${k(EBZ.usefulLow / 0.85)}; ${k(EBZ.usefulHigh)} ÷ 0,85 = ${k(EBZ.usefulHigh / 0.85)} → konsistent mit den angegebenen Endenergiewerten.`, "");

p("## 3. Einzelwirkung der Parameter (6 Halte, 2,90 m, Berlin 2024)", "", "### 3.1 Nur Durchflussbeiwert (Innentemperatur 15 °C)", "",
  head(["Variante", "Cd", "Wärmeverlust offen", "Abw. zur EBZ-Mitte", "EBZ-Bereich"]));
const ref15 = loss({});
for (const v of CDS) { const x = loss({ cd: v.cd }); p(row([v.label, d(v.cd), k(x) + " kWh", pct(x / mid - 1), inEbz(x)])); }
p("", "### 3.2 Nur Innentemperatur (ifeu-Referenz, Cd 1,00)", "", head(["Innentemperatur", "Wärmeverlust offen", "gegenüber 15 °C", "EBZ-Bereich"]));
for (const ti of [12, 14, 15, 16, 18]) { const x = loss({ ti }); p(row([d(ti, 0) + " °C", k(x) + " kWh", pct(x / ref15 - 1), inEbz(x)])); }
p("", "### 3.3 Kombiniert: Cd × Innentemperatur × Haltestellen (Geschosshöhe 2,90 m)", "", head(["Halte", "Innentemp.", ...CDS.map((v) => `${v.label} (${d(v.cd)})`)]));
for (const st of STOPS) for (const ti of TEMPS) p(row([String(st), ti + " °C", ...CDS.map((v) => { const x = loss({ stops: st, ti, cd: v.cd }); return k(x) + (inEbz(x) === "im Bereich" ? " ✓" : ""); })]));
p("", "✓ = innerhalb des EBZ-Nutzwärmepotenzials. Geschosshöhe 2,75 / 3,00 m verändert die Werte um rund −3 / +2 % (Wurzel der Höhe).", "");

p("## 4. Unsicherheit der Flächenbegriffe (6 Halte, 15 °C)", "",
  "Geometrische Fläche 0,10 m². Für die Jalousieklappe ist weder der freie Querschnitt noch die aerodynamisch wirksame Fläche bekannt. Cd wird nur auf den freien Querschnitt angewendet; eine bekannte aerodynamische Fläche wird ohne zusätzlichen Cd verwendet (kein doppelter Abzug).", "",
  head(["freier Anteil", ...CDS.map((v) => `Cd ${d(v.cd)}`)]));
for (const share of [1, 0.9, 0.8]) p(row([d(share, 1), ...CDS.map((v) => k(loss({ share, cd: v.cd })) + " kWh")]));
p("");

p("## 5. Kundenspanne im Quick Check für das EBZ-Objekt (PLZ 12685, Wohnen, 6 Geschosse, Mittel 2015–2025)", "");
const IN = { buildingType: "wohnen", floors: 6, elevators: 1, postcode: "12685", carrier: "erdgas" };
p(head(["Zugänge", "unten (Nutzwärme)", "oben (Nutzwärme)", "unten (Endenergie)", "oben (Endenergie)"]));
for (const [label, access] of [["unbeheiztes Treppenhaus", "treppenhaus"], ["beheizte Flure/Lobby", "beheizt"], ["nicht bekannt / keine Angabe", undefined]]) {
  const r = E.modelV2({ ...IN, access }, CFG, K);
  p(row([label, k(r.range.low.usefulSavedKWh), k(r.range.high.usefulSavedKWh), k(r.range.low.finalSavedKWh), k(r.range.high.finalSavedKWh)]));
}
const RNG = { cold: E.modelV2({ ...IN, access: "treppenhaus" }, CFG, K), warm: E.modelV2({ ...IN, access: "beheizt" }, CFG, K), unk: E.modelV2(IN, CFG, K) };
p("", `Zum Vergleich: EBZ-Potenzial × wirksamer Schließanteil 80–95 % = ${k(EBZ.usefulLow * 0.8)}–${k(EBZ.usefulHigh * 0.95)} kWh vermeidbare Nutzwärme (${k(EBZ.usefulLow * 0.8 / eff)}–${k(EBZ.usefulHigh * 0.95 / eff)} kWh Endenergie). Der Schließanteil ist dabei eine Modellannahme, kein Messwert.`, "",
  "Die Kundenspanne wurde nicht an diesen Vergleich angepasst. Unterschiede am oberen Ende ergeben sich aus der angesetzten Innentemperatur (15 °C bei beheizten Zugängen) und dem mittleren Durchflussbeiwert; das Klimajahr (Mittel 2015–2025 statt 2024) wirkt zusätzlich.", "");

p("## 6. Stationsvergleich für die Adresse (EBZ-Objekte, 12685 Berlin-Marzahn)", "",
  "Gerechnet mit 6 Halten, 2,90 m, 0,10 m² im eingebauten Browser direkt aus den DWD-ZIP-Dateien (Jahr 2024), dokumentiert, nicht in dieser Datei neu berechnet:", "",
  head(["Station", "Entfernung zur Adresse", "Cd 1,00", "Cd 0,80", "Cd 0,61", "Bemerkung"], 2),
  row(["Berlin-Marzahn (00420)", "1,7 km", "–", "–", "–", "2024 keine Daten (8.784 h fehlen), 2023 3.528 h fehlend"]),
  row(["Berlin-Tempelhof (00433)", "nicht erfasst", "11.310", "9.482", "7.509", "klimatologisch ≈ Marzahn (2018–2022: Verlustverhältnis 1,015 bei 15 °C, Temperatur −0,14 K, 43.528 gemeinsame Stunden)"]),
  row(["Berlin-Buch (00400)", "8,8 km", "12.277", "10.293", "8.151", "kälter als Marzahn (Marzahn = 0,93–0,94 × Buch, +0,46 K)"]),
  row(["Berlin-Dahlem (00403)", "nicht erfasst", "11.976", "10.040", "7.952", ""]),
  row(["Berlin-Brandenburg/BER (00427)", "nicht erfasst", "12.311", "10.321", "8.174", ""]),
  row(["Potsdam (03987)", "nicht erfasst", "12.263", "10.280", "8.142", ""]),
  row(["Heckelberg-Brunow (07389)", "nicht erfasst", "12.911", "10.824", "8.572", ""]),
  row(["Müncheberg", "nicht erfasst", "13.069", "10.956", "8.677", ""]), "",
  `Gegenprobe in dieser Datei (Tempelhof 2024, 6 Halte, 15 °C): ${CDS.map((v) => d(v.cd) + " → " + k(loss({ cd: v.cd }))).join(", ")} kWh.`,
  "Folgerung: Tempelhof ist der beste klimatologische Ersatz für Marzahn; Buch würde die Verluste um rund 8–9 % höher ansetzen. Die bundesweite Zuordnung (PLZ-Leitregion 12 → Tempelhof, 3,3 km zum Regionsmittelpunkt) ist damit konsistent.", "");

p("## 7. Weitere Vergleichsgrundlagen (getrennt, nicht vermischt)", "",
  head(["Grundlage", "Art", "Energieebene", "Verwendung"], 4),
  row(["ifeu 2021 (Aufzugsschachtbelüftung)", "theoretisch, Formel + EU-Referenzklima", "Nutzwärme", "Regressionstests 10.310,70 / 13.938,44 / 21.519,20 / 52.571,68 kWh unverändert; im Quick Check nur als Referenzzeile in den Details"]),
  row(["EBZ 2025 (Marzahn)", "empirisch, Messung + Hochrechnung", "Nutzwärme und Endenergie", "Abschnitte 1–6"]),
  row(["GWH/EBZ 2023", "empirisch", "Gesamtenergiebedarf des Gebäudes (Endenergie, −7,5 %)", "nicht direkt vergleichbar: Gesamtverbrauch des Objekts fehlt; als Referenzfall weiter nicht freigegeben (F-01)"]),
  row(["B.A.S.E.-Referenzfälle", "empirisch", "offen", "Daten liegen nicht vor – bitte bereitstellen (Objektdaten, Messzeitraum, Energieebene)"]), "");

p("## 8. Ergebnis", "",
  `- Die ifeu-Formel ohne Durchflussbeiwert liegt für das EBZ-Objekt bei 15 °C ${pct(ref15 / mid - 1)} über der Mitte des EBZ-Potenzials und oberhalb des Bereichs.`,
  "- Innerhalb des EBZ-Bereichs liegen (6 Halte): Cd 0,61 bei 15 °C, Cd 0,80 bei 12 °C und die ifeu-Referenz bei 12 °C. Cd 0,61 bei 12 °C liegt darunter.",
  "- Durchflussbeiwert und Temperatur an den Schachttüren wirken ähnlich stark und sind für das Objekt beide nicht gemessen. Das EBZ-Ergebnis lässt sich daher keinem einzelnen Cd zuordnen; es bestätigt nur, dass die ifeu-Referenz bei 15 °C für dieses Objekt zu hoch liegt und die Varianten Konservativ/Mittel mit 12–15 °C den gemessenen Bereich abdecken.",
  `- Kundenspanne (Abschnitt 5) gegenüber dem rechnerischen EBZ-Bereich ${k(EBZ.usefulLow * 0.8)}–${k(EBZ.usefulHigh * 0.95)} kWh: untere Grenze ${k(RNG.unk.range.low.usefulSavedKWh)} kWh (${pct(RNG.unk.range.low.usefulSavedKWh / (EBZ.usefulLow * 0.8) - 1)}), obere Grenze bei beheizten Zugängen ${k(RNG.warm.range.high.usefulSavedKWh)} kWh (${pct(RNG.warm.range.high.usefulSavedKWh / (EBZ.usefulHigh * 0.95) - 1)}), bei unbeheiztem Treppenhaus ${k(RNG.cold.range.high.usefulSavedKWh)} kWh (${pct(RNG.cold.range.high.usefulSavedKWh / (EBZ.usefulHigh * 0.95) - 1)}).`,
  "- Dieses Ergebnis ist ein Vergleich an einem Objektpaar, keine Kalibrierung und keine Validierung für andere Gebäudetypen. Für eine fachliche Freigabe fehlen weitere Messobjekte (B.A.S.E.), die Restleckage geschlossener Klappen und die tatsächlichen Temperaturen an den Schachttüren.", "");

process.stdout.write(out.join("\n") + "\n");
