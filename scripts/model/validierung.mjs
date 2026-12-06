#!/usr/bin/env node
// Validierung Energiemodell V2.1 (SMART FLAP): Durchflussbeiwert und Innentemperatur
// einzeln und kombiniert, Vergleich mit empirischen (EBZ 2025, GWH/EBZ 2023, Lufthansa Technik 2011)
// und theoretischen (ifeu 2021, Rechentool 2005, B.A.S.E.-Rechner) Vergleichsgrundlagen.
// und theoretischen (ifeu 2021) Vergleichsgrundlagen, getrennt nach Energieebene.
// KEINE Kalibrierung: Parameter werden variiert und gegenübergestellt, nicht angepasst.
// Aufruf: node scripts/model/validierung.mjs > docs/smart-flap-validierung.md
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { GWH, LUFTHANSA, BASE, ifeuPowerW } from "./referenzfaelle.mjs";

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
  row(["Wärmeverlust offen / mit Klappe (Nutzwärme, Heizperiode)", "GWH/EBZ 2023 Kap. 4.4: BGR 6 8.636 / BGR 4 693 kWh; BGR 26 5.280 / 976 kWh", "Wärmeverlust offen bzw. vermeidbare Nutzwärme", "ja – Schachtebene, Heizperiode 01.10.–30.04. (nicht Kalenderjahr)"]),
  row(["thermische Verlustleistung (kW)", "Lufthansa Technik 2011: 3,67 kW bei 9,85 °C außen, 22 °C innen", "momentane Leistung der ifeu-Formel", "ja – Punktvergleich, keine Jahresenergie"]), "",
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

// ── GWH/EBZ 2023 ──────────────────────────────────────────────
const FFM = JSON.parse(fs.readFileSync(path.join(root, "assets/data/climate/reference/gwh-heizperiode-2022-23.json"), "utf8"));
const GB = GWH.building, A1G = GB.stops * mp.doorGapAreaPerStopM2.valueM2;
const gl = (ti, cd, id = "01424") => E.heatLossKWh({ openingAreaM2: GB.openingM2, cdOpening: cd, doorGapAreaM2: A1G, heightM: GB.shaftHeightM, indoorTempC: ti }, FFM.stations[id].bins, mp);
const B6 = GWH.cases.BGR6, B26 = GWH.cases.BGR26;
p("## 7. GWH/EBZ 2023 – Validierung auf Schachtebene (Kap. 4.4–4.6)", "",
  `Quelle: ${GWH.source}. ${GWH.url}`, "",
  "Gebäude (Kap. 2.3, Abb. 24): baugleiche Mehrfamilienhäuser am Ben-Gurion-Ring, Frankfurt am Main; Aufzug mit 10 Haltestellen und je einem Zugang (Keller, EG, 8 OG); Schacht 1,70 × 2,50 m, Höhe 30 m, 1.000 kg; Entrauchungsöffnung 0,11 m²; Fernwärme; keine Lüftungsanlage. Messung: Luftgeschwindigkeit und Temperatur im Lüftungskanal über zwei Wochen, Hochrechnung auf die Heizperiode 01.10.2022–30.04.2023 mit DWD-Daten und der gemessenen Schachttemperatur. Gegenprobe der Hochrechnung: gemessen 730 kWh, hochgerechnet 731,8 kWh im Versuchszeitraum.", "",
  "### 7.1 Ergebnisse der Studie (Nutzwärme, Heizperiode)", "",
  head(["Gebäude", "Schachttemperatur", "Verlust ohne Klappe bzw. offen", "Verlust mit Klappe (Normalbetrieb)", "vermiedene Nutzwärme", "vermiedener Anteil"]),
  row(["BGR 6 (ohne Klappe) / Vergleich BGR 4 (mit Klappe)", d(B6.shaftTempC, 1) + " °C (Kanal " + d(B6.ductTempC, 1) + " °C)", k(B6.lossOpenKWh) + " kWh", k(B6.lossWithFlapKWh) + " kWh", k(B6.avoidedKWh) + " kWh", Math.round(B6.avoidedKWh / B6.lossOpenKWh * 100) + " %"]),
  row(["BGR 26 (saniert; Klappe für den Versuch geöffnet / Normalbetrieb)", d(B26.shaftTempC, 1) + " °C", k(B26.lossOpenKWh) + " kWh", k(B26.lossWithFlapKWh) + " kWh", k(B26.avoidedKWh) + " kWh (Studie; 5.280 − 976 = 4.304)", Math.round(B26.avoidedKWh / B26.lossOpenKWh * 100) + " %"]), "",
  "Die vermiedenen Anteile von rund 82–92 % stützen die Größenordnung der Schließszenarien 80/90/95 %. Sie belegen aber keine tatsächlichen Schließzeiten: Der Verlust „mit Klappe“ enthält die regelmäßigen Lüftungen im Normalbetrieb und Undichtigkeiten, und bei BGR 6/BGR 4 werden zwei verschiedene Gebäude verglichen.", "",
  "### 7.2 Modell gegen Messung (gleiche Geometrie, DWD-Stundenwerte der Heizperiode)", "",
  `Klima: Frankfurt/Main-Westend (DWD 01424, Mittel ${d(FFM.stations["01424"].meanC)} °C) bzw. Frankfurt/Main Flughafen (01420, ${d(FFM.stations["01420"].meanC)} °C), je 5.088 von 5.088 Stunden. Welche Station die Studie verwendet hat, ist nicht angegeben. Modell: A2 = 0,11 m², A1 = 10 × 0,029 m², H = 30 m.`, "",
  head(["Innentemperatur im Modell", ...CDS.map((v) => `${v.label} (${d(v.cd)})`), "Verhältnis zu BGR 6 (8.636 kWh)"]));
for (const ti of [12, 15, B6.ductTempC, B6.shaftTempC]) p(row([d(ti, 1) + " °C" + (ti === B6.shaftTempC ? " (gemessene Schachttemperatur)" : ti === B6.ductTempC ? " (Kanaltemperatur)" : ""), ...CDS.map((v) => k(gl(ti, v.cd)) + " kWh"), CDS.map((v) => d(gl(ti, v.cd) / B6.lossOpenKWh, 1)).join(" / ")]));
p("", `Flughafen-Station (01420) zum Vergleich, 19,3 °C: ${CDS.map((v) => k(gl(19.3, v.cd, "01420"))).join(" / ")} kWh; 12 °C: ${CDS.map((v) => k(gl(12, v.cd, "01420"))).join(" / ")} kWh.`, "",
  "**Befund:** Mit der gemessenen Schachttemperatur überschätzt die ifeu-Formel den gemessenen Verlust um den Faktor 2,1 (Cd 0,61) bis 3,3 (Cd 1,00). Die Größenordnung der Messung erreicht das Modell nur mit einer niedrigen wirksamen Temperatur von rund 12 °C. Die „Innentemperatur“ im Modell ist damit eine wirksame Antriebsgröße und nicht mit der gemessenen Schachttemperatur gleichzusetzen. Diese Einordnung deckt sich mit Kap. 4.5.", "",
  "Mögliche Gründe (nicht nachgewiesen): Wärmeabgabe der Luft im Schacht und im Kanal (19,3 → 17,8 °C), ungleichmäßige Strömung über den Kanalquerschnitt bei punktueller Anemometermessung (Kap. 3.2), weitere Luftwege über Seildurchführungen und Technikraum, tatsächliche Leckageflächen der Schachttüren.", "",
  "### 7.3 Kap. 4.5: Vergleich mit einem vorhandenen Rechentool (Ingenieurbüro, 2005)", "",
  `Eingaben laut Abb. 24: Schacht 1,70 × 2,50 × 30 m, 9 Zugangsstellen, Türspaltfläche gesamt ${d(GWH.tool2005.doorLeakageM2, 3)} m², Entrauchungsöffnung 0,11 m², 19 °C innen, 10 °C Jahresmittel, Ergebnis ${d(GWH.tool2005.powerKW, 1)} kW bzw. ${k(GWH.tool2005.annualKWh)} kWh/a (8.760 h). Abb. 25 zeigt die Rechenwerte bei gleicher Außentemperatur deutlich über den Messpunkten (bei 5 °C etwa 4.400 W gegenüber rund 2.000 W gemessen). Auch dieses Berechnungsmodell liefert also höhere Werte als die Messung – derselbe Befund wie für die ifeu-Formel in 7.2.`, "");
// ── Lufthansa ─────────────────────────────────────────────────
const LA1 = LUFTHANSA.doors * mp.doorGapAreaPerStopM2.valueM2;
const lp = (cd) => ifeuPowerW({ openingM2: LUFTHANSA.openingM2, doorGapM2: LA1, heightM: LUFTHANSA.shaftHeightM, indoorC: LUFTHANSA.indoorTempC, outdoorC: LUFTHANSA.meanOutdoorC, cd }) / 1000;
p("## 8. Nichtwohngebäude: Referenzfall Lufthansa Technik Hamburg (GWH/EBZ 2023, Kap. 4.6)", "",
  `${LUFTHANSA.label}. Schacht 1,65 × 2,50 × 17,80 m, 5 Teleskoptüren 900 × 2.100 mm, Rauchabzug 0,125 m², Messung 14.–18.04.2011, mittlere Innentemperatur 22 °C. Ergebnis nach Temperaturkorrektur des Autors: ${d(LUFTHANSA.powerKW)} kW bei ${d(LUFTHANSA.meanOutdoorC)} °C mittlerer Außentemperatur; Schwankung etwa 1–5 kW.`, "",
  head(["Variante", "Modell-Verlustleistung", "Abweichung zur Messung"]));
for (const v of CDS) p(row([`${v.label} (Cd ${d(v.cd)})`, d(lp(v.cd)) + " kW", pct(lp(v.cd) / LUFTHANSA.powerKW - 1)]));
p("", "**Befund:** Für ein Bürogebäude mit beheiztem Treppenhaus stimmt die ifeu-Formel mit Cd 0,80–1,00 auf rund ±10 % mit der Messung überein (A1 aus 5 Halten × 0,029 m²). Grundlage ist eine einzelne, viertägige Messung im April mit nachträglicher Temperaturkorrektur. Das stützt für Nichtwohngebäude mit beheizten Zugängen die Profiltemperaturen, ist aber keine allgemeine Validierung.", "");
// ── Gebäudetypisch ────────────────────────────────────────────
const typ = (inp) => E.modelV2(inp, CFG, K);
const TW = typ({ buildingType: "wohnen", floors: 10, elevators: 1, postcode: "60437", capacity: "1000", carrier: "erdgas" });
const TE = typ({ buildingType: "wohnen", floors: 6, elevators: 1, postcode: "12685", carrier: "erdgas" });
p("## 9. Gebäudetypisches Szenario (Kundenergebnis bei großer Bandbreite)", "",
  "Ist die obere Grenze mindestens 1,5-mal so hoch wie die untere, zeigt der Quick Check zusätzlich ein gebäudetypisches Szenario. Es ist **kein Mittelwert der Grenzen**, sondern eine eigene Modellrechnung: Cd 0,80, Klappe 90 % der Zeit geschlossen, Lage der Zugänge laut Angabe oder, ohne Angabe, gebäudetypisch: Wohngebäude unbeheiztes Treppenhaus (12 °C, gestützt durch EBZ 2025 und GWH/EBZ 2023), Nichtwohngebäude beheizte Flure (Profiltemperatur, gestützt durch Lufthansa Technik).", "",
  head(["Vergleich", "Kundenspanne (Nutzwärme)", "gebäudetypisch", "Referenzwert"]),
  row(["GWH-ähnlich: Wohnen, 10 Geschosse, 1.000 kg, PLZ 60437 (Mittel 2015–2025)", k(TW.range.low.usefulSavedKWh) + " – " + k(TW.range.high.usefulSavedKWh) + " kWh", k(TW.range.base.usefulSavedKWh) + " kWh", "BGR 6: 7.943 kWh, BGR 26: 4.306 kWh (Heizperiode 2022/23)"]),
  row(["EBZ-Objekt: Wohnen, 6 Geschosse, PLZ 12685", k(TE.range.low.usefulSavedKWh) + " – " + k(TE.range.high.usefulSavedKWh) + " kWh", k(TE.range.base.usefulSavedKWh) + " kWh", `EBZ-Potenzial × 90 %: ${k(EBZ.usefulLow * 0.9)}–${k(EBZ.usefulHigh * 0.9)} kWh`]), "",
  "BGR 6 liegt innerhalb der Spanne. BGR 26 (saniert) liegt unter der unteren Grenze; die Spanne wurde trotzdem nicht angepasst. Der gebäudetypische Wert liegt in beiden Fällen zwischen den Referenzwerten. Die Spanne ist eine **modellbasierte Orientierung, kein statistisches Konfidenzintervall**.", "");
p("## 10. Durchflussbeiwert", "",
  "Die CIBSE-Quelle (CIBSE Journal 05/2016, S. 40, https://www.cibsejournal.com/archive/PDFs/CIBSE-Journal-2016-05.pdf#page=40) bestätigt 0,61 als üblichen Referenzwert für scharfkantige kreisförmige Öffnungen. Die Modellvarianten 0,61 / 0,80 / 1,00 bleiben unverändert. Für Aufzugsschachtöffnungen (Jalousie- und Rauchabzugsklappen) wird damit **keine allgemeingültige Validierung** behauptet.", "");
p("## 11. Vergleichsgrundlagen (getrennt, nicht vermischt)", "",
  head(["Grundlage", "Art", "Energieebene", "Verwendung"], 4),
  row(["ifeu 2021 (Aufzugsschachtbelüftung)", "theoretisch, Formel + EU-Referenzklima", "Nutzwärme", "Regressionstests 10.310,70 / 13.938,44 / 21.519,20 / 52.571,68 kWh unverändert; im Quick Check nur als Referenzzeile in den Details"]),
  row(["EBZ 2025 (Marzahn)", "empirisch, Messung + Hochrechnung auf 2024", "Nutzwärme und Endenergie", "Abschnitte 1–6, 9"]),
  row(["GWH/EBZ 2023 (Frankfurt, BGR 4/6/26)", "empirisch, Messung + Hochrechnung auf die Heizperiode", "Nutzwärme (Schachtebene)", "Abschnitte 7, 9"]),
  row(["Rechentool Ingenieurbüro 2005 (GWH Kap. 4.5)", "theoretisch", "Nutzwärme", "Abschnitt 7.3"]),
  row(["Lufthansa Technik Hamburg 2011 (GWH Kap. 4.6)", "empirisch, Kurzmessung", "thermische Leistung", "Abschnitt 8 (Nichtwohngebäude)"]),
  row(["B.A.S.E. (Berlin Walter-Schreiber-Platz Einzelaufzug und 2er-Gruppe, Reinbek)", "theoretischer Vergleichsrechner (Excel)", "wird bei Auswertung festgestellt", BASE.status + "; werden separat übergeben"]), "");
p("## 12. Ergebnis", "",
  `- Die ifeu-Formel ohne Durchflussbeiwert liegt für das EBZ-Objekt bei 15 °C ${pct(ref15 / mid - 1)} über der Mitte des EBZ-Potenzials und für GWH BGR 6 mit gemessener Schachttemperatur beim Faktor 3,3. Das 2005er Rechentool liegt ebenfalls deutlich über der GWH-Messung.`,
  "- In beiden Wohngebäude-Messungen erreicht das Modell die gemessene Größenordnung mit einer wirksamen Temperatur von rund 12 °C und Cd 0,80–1,00 (EBZ zusätzlich: Cd 0,61 bei 15 °C). Cd und Temperatur lassen sich aus den Messungen nicht getrennt bestimmen.",
  "- Für das Bürogebäude mit beheiztem Treppenhaus (Lufthansa) stimmt die Formel mit Cd 0,80–1,00 auf rund ±10 %.",
  "- Die vermiedenen Anteile 82–92 % (GWH) stützen die Schließszenarien in der Größenordnung, nicht als Schließzeiten.",
  `- Kundenspanne gegen EBZ (rechnerisch ${k(EBZ.usefulLow * 0.8)}–${k(EBZ.usefulHigh * 0.95)} kWh): untere Grenze ${k(RNG.unk.range.low.usefulSavedKWh)} kWh (${pct(RNG.unk.range.low.usefulSavedKWh / (EBZ.usefulLow * 0.8) - 1)}), obere Grenze bei beheizten Zugängen ${k(RNG.warm.range.high.usefulSavedKWh)} kWh (${pct(RNG.warm.range.high.usefulSavedKWh / (EBZ.usefulHigh * 0.95) - 1)}), bei unbeheiztem Treppenhaus ${k(RNG.cold.range.high.usefulSavedKWh)} kWh (${pct(RNG.cold.range.high.usefulSavedKWh / (EBZ.usefulHigh * 0.95) - 1)}).`,
  "- Alles sind Vergleiche an wenigen Objekten, keine Kalibrierung und keine allgemeingültige Validierung. Für eine fachliche Freigabe fehlen: Auswertung der B.A.S.E.-Rechner, Messungen der Temperaturen an den Schachttüren, wirksame Flächen der verbauten Klappen, weitere Nichtwohngebäude.", "");

process.stdout.write(out.join("\n") + "\n");
