// Empirische Referenzfälle für das SMART FLAP Energiemodell (Vergleichsgrundlagen, keine Kalibrierung).
// Werte aus den Originalquellen; Seitenangaben beziehen sich auf die PDF-Seitenzahl.

/** GWH/EBZ/SIMPLIFA 2023: „Signifikante Vermeidung von CO2 und Energieverlusten über den Aufzugschacht“,
 * Ben-Gurion-Ring, Frankfurt am Main. Kap. 2.3 (S. 8), 4.4 (S. 24–26), 4.5 (S. 26–29), 4.6 (S. 30). */
export const GWH = {
  source: "GWH / EBZ Business School / SIMPLIFA (2023): Signifikante Vermeidung von CO2 und Energieverlusten über den Aufzugschacht – Ergebnisse der empirischen Untersuchung",
  url: "https://cms.gwh.de/fileadmin/News/2023/Untersuchungsergebnisse_zur_Signifikanten_Vermeidung_von_CO2_und_Energieverlusten_ueber_den_Aufzugschacht.pdf",
  heatingPeriod: "01.10.2022–30.04.2023 (5.088 h)",
  // baugleiche Mehrfamilienhäuser: 10 Haltestellen mit je einem Zugang (Keller, EG, 8 OG), Fernwärme, keine Lüftungsanlage (Kap. 2.3)
  building: { stops: 10, accessPointsInTool: 9, shaftWidthM: 1.70, shaftDepthM: 2.50, shaftHeightM: 30, capacityKg: 1000, openingM2: 0.11 },
  energyLevel: "Nutzwärme (thermische Verluste über den Lüftungskanal, hochgerechnet mit DWD-Daten und Schachttemperatur)",
  cases: {
    BGR6: { label: "BGR 6 (ohne Klappe)", shaftTempC: 19.3, ductTempC: 17.8, lossOpenKWh: 8636, comparison: "BGR 4 mit Klappe im Normalbetrieb", lossWithFlapKWh: 693, avoidedKWh: 7943 },
    BGR26: { label: "BGR 26 (saniert, Klappe für den Versuch geöffnet)", shaftTempC: 19.1, lossOpenKWh: 5280, lossWithFlapKWh: 976, avoidedKWh: 4306 },
  },
  extrapolationCheck: { measuredKWh: 730, extrapolatedKWh: 731.8 },
  // Kap. 4.5: Rechentool eines Ingenieurbüros (2005), Innentemperatur 19 °C, Jahresmittel 10 °C, 8.760 h
  tool2005: { indoorTempC: 19, meanOutdoorC: 10, doorLeakageM2: 0.648, openingM2: 0.11, flowM3s: 0.208, powerKW: 2.2, annualKWh: 19662,
    finding: "liegt deutlich über den gemessenen Leistungen (Abb. 25, etwa Faktor 2 bei 5 °C Außentemperatur); Grund laut Studie nicht eindeutig, möglicher Beitrag: Wärmeabgabe im Schacht (19,3 °C) vor dem Austritt (17,8 °C)" },
};

/** Kap. 4.6: Referenzprojekt Lufthansa Technik Hamburg (Messung Dipl.-Ing. Gerhard Nickel, 14.–18.04.2011). */
export const LUFTHANSA = {
  label: "Lufthansa Technik Hamburg, Gebäude 221 (Bürogebäude, beheiztes Treppenhaus)",
  shaftWidthM: 1.65, shaftDepthM: 2.50, shaftHeightM: 17.8, doors: 5, openingM2: 0.125,
  indoorTempC: 22, meanOutdoorC: 9.85, powerKW: 3.67, powerRangeKW: [1, 5],
  energyLevel: "thermische Verlustleistung (Nutzwärme), temperaturkorrigiert durch den Autor",
};

/** EBZ 2025: Referenzobjekte Berlin-Marzahn (Klappe offen / geschlossen). */
export const EBZ2025 = { usefulLowKWh: 5398, usefulHighKWh: 8247, finalLowKWh: 6351, finalHighKWh: 9703, efficiency: 0.85 };

/** B.A.S.E.: Original-Excel-Rechner (Berlin Walter-Schreiber-Platz Einzelaufzug und 2er-Gruppe, Reinbek).
 * Theoretische Vergleichsrechner, keine Messungen. Dateien werden separat übergeben. */
export const BASE = { status: "Dateien angekündigt, noch nicht ausgewertet", kind: "theoretischer Vergleichsrechner", cases: ["Berlin Walter-Schreiber-Platz, Einzelaufzug", "Berlin Walter-Schreiber-Platz, 2er-Gruppe", "Reinbek"] };

/** Momentane Verlustleistung nach ifeu-Formel (W) – für Punktvergleiche (Lufthansa, Abb. 25). */
export function ifeuPowerW({ openingM2, doorGapM2, heightM, indoorC, outdoorC, cd = 1 }) {
  const a2 = openingM2 * cd, dT = indoorC - outdoorC;
  if (dT <= 0) return 0;
  const flow = a2 * Math.sqrt((9.81 * heightM * dT) / (273.15 + outdoorC) / (1 + (a2 / doorGapM2) ** 2));
  return flow * 1.23 * dT * 1000;
}
