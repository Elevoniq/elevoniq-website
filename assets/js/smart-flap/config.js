/**
 * smart-flap/config.js — Zentrale Annahmen des SMART FLAP Quick Checks (V1)
 * Seite: /laufende-betreuung/smart-flap/
 *
 * ALLE Zahlen, mit denen der Quick Check rechnet, stehen ausschließlich hier.
 * Änderungen an Preisen, Energiepreis, Szenarien oder Emissionsfaktoren
 * erfolgen nur in dieser Datei. Rechenlogik: energy.js (energetisch) und
 * commercial.js (kaufmännisch), beide ohne eigene Zahlenwerte.
 *
 * Status V1: Das physikalische Energiemodell ist NICHT freigegeben
 * (energy.modelReleased = false). Der Quick Check zeigt deshalb keine
 * objektbezogene Einsparprognose, sondern eine Amortisations-Schwelle und
 * ausdrücklich gekennzeichnete Rechenbeispiele.
 *
 * Fachliche Erläuterung und Freigabestatus: docs/smart-flap-quick-check.md
 */
(function (root) {
  'use strict';

  root.ElevonIQSmartFlapConfig = {
    version: '2026-12-v1',

    // ── Kaufmännische Parameter (VORLÄUFIGE Rechenannahmen, netto, je Anlage)
    // Werden im Rechner ausdrücklich als vorläufig gekennzeichnet.
    commercial: {
      assumptionsProvisional: true,     // Kennzeichnung "vorläufige Rechenannahme" im Rechner
      installationNet: 6490,            // "ab"-Preis Installation je Anlage (seit 05.12.2026, vorher 7.900 €)
      feasibilityStudyNet: 1499,        // Machbarkeitsstudie
      feasibilityCreditedOnInstallation: true, // Anrechnung bei Installationsauftrag
      // Laufende Betreuung je Jahr. Kaufmännisch NICHT bestätigt (F-13): Website
      // bisher 399 €, interne Wartungsvertragsvorlage 08/2026 Beispielkalkulation
      // 449 €. Leistungsumfang (ELEVATOR LIVE, CO₂-Reporting) offen. Wird auf der
      // Seite nicht als Preis veröffentlicht, nur im Rechner als vorläufige Annahme.
      annualServiceNet: 399,
      annualMaintenanceSavingsNet: 0,   // zusätzliche Wartungseinsparungen (Standard 0)
      defaultEnergyPriceEurPerKWh: 0.16,// Beispiel-Energiepreis, vom Nutzer änderbar
      energyPriceMinEurPerKWh: 0.01,    // Plausibilitätsgrenzen für Eingaben
      energyPriceMaxEurPerKWh: 1.5,
      paybackHorizonsYears: [3, 4, 5, 10, 15], // Horizonte für die Schwellenberechnung
      targetPaybackYears: [3, 4],       // wirtschaftliches Zielszenario (keine Garantie)
      paybackDisplayCapYears: 30        // darüber: "mehr als 30 Jahre"
    },

    // ── Energetische Modellkomponente ─────────────────────────────────
    energy: {
      // Freigabe der objektbezogenen Prognose auf der PRODUKTIONSSEITE.
      // false: Prognose nur in Preview-Umgebungen (previewHosts), nicht auf elevoniq.de.
      // Erst nach fachlicher Freigabe auf true setzen.
      modelReleased: false,
      previewHostSuffixes: ['.vercel.app'],
      previewHosts: ['localhost', '127.0.0.1'],
      // Platzhalter für das spätere, freigegebene Modell. Erwartete Form:
      // { id, version, approvedBy, approvedAt, estimate: function (input) {
      //     return { savedFinalEnergyKWh: { low, high } } } }
      model: null,

      // Parameter für das zukünftige Energiemodell (zentral, noch NICHT genutzt).
      // Schachtkopf, Schachtgrube und wirksame Auftriebshöhe sind getrennt zu
      // behandeln; Klappenöffnungszeiten sind unvalidierte Szenarioannahmen und
      // keine Vorgaben für die sicherheitstechnische Steuerung.
      modelParameters: {
        doorGapAreaPerStopM2: { upToKg: 1000, valueM2: 0.029, source: 'ifeu-Modellansatz' },
        doorGapAreaAboveLimitM2: null,          // > 1.000 kg: noch nicht validiert
        gravityMS2: 9.81,
        airVolumetricHeatCapacityKJm3K: 1.23,
        referenceDeltaTK: 10,                   // interne Vergleichsberechnungen
        flapClosedShare: { conservative: 0.80, base: 0.90, optimistic: 0.95 },
        heatingEfficiencyExample: 0.85,         // konventionelle Heizsysteme
        climateData: { source: 'DWD, regionale stündliche Klimadaten', released: false },
        kelvinOffset: 273.15,
        // Restleckage der geschlossenen Klappe als Anteil der freien Öffnungsfläche.
        // Vorläufig 0 (nicht validiert); separat konfigurierbar.
        residualLeakageShare: 0,

        // ── Strömungstechnische Korrekturen (separat, NICHT kalibriert) ──
        // Standard 1,0 = ifeu-Ansatz ohne Korrektur (Referenztests unverändert).
        // Physikalische Richtwerte (fachlich zu bestätigen, siehe docs):
        //   scharfkantige Öffnung/Blende Cd ≈ 0,60–0,65 (z. B. ASHRAE Fundamentals: 0,65;
        //   CIBSE AM10: 0,61); Türspalte als Leckage oft mit Cd ≈ 0,6–0,7 bzw. Potenzansatz.
        dischargeCoefficients: { opening: 1, doorGap: 1 },
        dischargeCoefficientReference: [
          { label: 'scharfkantige Öffnung (CIBSE AM10)', value: 0.61 },
          { label: 'große Öffnung (ASHRAE Fundamentals)', value: 0.65 }
        ],
        // Wirksamer Anteil der freien Öffnungsfläche (Gitter, Lamellen, Wetterschutz).
        effectiveOpeningShare: 1,
        // Faktor auf die Modellhöhe H (wirksame Höhe für den thermischen Auftrieb,
        // z. B. Lage der neutralen Ebene bei über die Höhe verteilten Türspalten).
        stackHeightFactor: 1
      },

      // ── Energiemodell V2 (ifeu-Modellansatz, Studie 30.06.2021, S. 9) ──
      // Wärmeverlust je Temperaturintervall bei offener Schachtöffnung:
      //   ΔT = max(0, Ti − Ta); A1 = Halte × Türspalt; A2 = max(0,10; B × T × 0,025)
      //   H = Halte × Geschosshöhe (vereinfachte Modellhöhe, nicht vermessen)
      //   V̇ = A2 · √(g · H · ΔT / (273,15 + Ta) / (1 + (A2/A1)²))   [m³/s]
      //   P = V̇ · 1,23 · ΔT   [kW];  Q = Σ P · h   [kWh Nutzwärme]
      modelV2: {
        id: 'ifeu-v2',
        version: '2026-12-v2.1',
        source: 'ifeu, Aufzugsschachtbelüftung – Handlungsoptionen, 30.06.2021, S. 9',
        sourceUrl: 'https://www.grw-partner.de/downloads/210629-Aufzugsschachtbelueftung_Handlungoptionen.pdf',
        scenarios: [                          // wirksamer Schließanteil (vorläufig)
          { key: 'conservative', label: 'konservativ', closedShare: 0.80 },
          { key: 'base', label: 'Basis', closedShare: 0.90 },
          { key: 'optimistic', label: 'optimistisch', closedShare: 0.95 }
        ],
        // Heizsystem nach Energieträger. efficiency = Heizungsnutzungsgrad
        // (Endenergie = Nutzwärme / efficiency). null = nicht ohne weitere
        // Angaben bewertbar → nur Nutzwärme, keine Euro-/Amortisationsangabe.
        heatingSystems: {
          konventionell: { label: 'konventionelle Heizung', efficiency: 0.85, carriers: ['erdgas', 'heizoel', 'fluessiggas', 'sonstige', 'unbekannt', ''] },
          fernwaerme:    { label: 'Fernwärme', efficiency: null, carriers: ['fernwaerme'] },
          waermepumpe:   { label: 'Wärmepumpe / Strom', efficiency: null, carriers: ['strom'] }
        },
        defaultHeatingSystem: 'konventionell', // ohne Angabe zum Energieträger

        // ── Modellvarianten Durchflussbeiwert Cd der Schachtöffnung ──
        // Cd wird NUR auf die freie Öffnungsfläche angewendet (A2,wirk = A2,frei · Cd).
        // Ist eine aerodynamisch wirksame Fläche bekannt (z. B. Herstellerangabe der
        // Klappe), wird sie direkt verwendet und Cd NICHT zusätzlich angesetzt.
        // Türspalte: Cd separat in modelParameters.dischargeCoefficients.doorGap (1,0).
        // Keine Kalibrierung auf Messwerte oder Amortisationsziele.
        dischargeVariants: [
          { key: 'conservative', label: 'Konservativ', cd: 0.61, source: 'scharfkantige Öffnung, CIBSE AM10 (vgl. CIBSE Journal 05/2016, S. 40)' },
          { key: 'medium', label: 'Mittel', cd: 0.80, source: 'Modellannahme zwischen scharfkantiger Öffnung und ifeu-Ansatz' },
          { key: 'ifeu', label: 'ifeu-Referenz', cd: 1.00, source: 'ifeu 2021, Formel ohne Durchflussbeiwert' }
        ],
        referenceVariant: 'ifeu',             // nur in den Berechnungsdetails ausgewiesen
        wideRangeFactor: 1.5,                 // ab oben/unten ≥ 1,5 zusätzlich gebäudetypisches Szenario anzeigen
        // Kundenspanne: Kombination aus Cd-Variante, Schließszenario und Innentemperatur.
        // temp 'low'/'high' = untere/obere Temperatur der Spanne aus der Zugangsfrage.
        customerRange: {
          low:  { cd: 'conservative', closure: 'conservative', temp: 'low' },
          // Basis = gebäudetypisches mittleres Szenario (kein Mittelwert der Grenzen):
          // mittlerer Cd, mittlerer Schließanteil, gebäudetypische bzw. angegebene Zugänge
          base: { cd: 'medium', closure: 'base', temp: 'typical' },
          high: { cd: 'medium', closure: 'optimistic', temp: 'high' }
        }
      },

      // Rechenbeispiele: frei gewählte, runde Einsparmengen an ENDENERGIE
      // je Anlage und Jahr. Keine Mess- oder Prognosewerte. Sie zeigen nur,
      // wie sich unterschiedliche Einsparungen kaufmännisch auswirken würden.
      exampleScenarios: [
        { id: 'S1', label: 'Rechenbeispiel A', savedFinalEnergyKWh: 4000 },
        { id: 'S2', label: 'Rechenbeispiel B', savedFinalEnergyKWh: 8000 },
        { id: 'S3', label: 'Rechenbeispiel C', savedFinalEnergyKWh: 12000 },
        { id: 'S4', label: 'Rechenbeispiel D', savedFinalEnergyKWh: 16000 },
        { id: 'S5', label: 'Rechenbeispiel E', savedFinalEnergyKWh: 25000 }
      ],

      // Dokumentierte Referenzfälle. Angezeigt werden nur Einträge mit
      // approved: true. Pflichtangaben: Quelle, Objektart, Messzeitraum,
      // Bezugsgröße (Endenergie) und Messmethode.
      referenceCases: [
        {
          id: 'R1',
          approved: false, // Freigabe offen, siehe docs (F-01)
          label: 'Feldstudie GWH / EBZ Business School (2023)',
          summary: 'Reduktion des Gesamtenergiebedarfs um 7,5 % im untersuchten Objekt',
          quantity: 'Gesamtenergiebedarf (Bezugsgröße zu klären)',
          source: 'Studie GWH, Simplifa, EBZ Business School, 2023'
        }
      ]
    },

    // ── Gebäude- und Schachtparameter (vorläufige ElevonIQ-Modellannahmen) ──
    // Spezifikation vom 05.12.2026. Werden aus den Kundenangaben automatisch
    // abgeleitet und mit der Anfrage übermittelt (getrennt von Kundenangaben).
    // Keine statistisch validierten Durchschnittswerte des deutschen Bestands.
    building: {
      // Referenz-Schachtmaße nach Tragfähigkeit (m). Abgeleitet aus
      // Herstellerplanungsunterlagen und AMEV-Planungsempfehlungen.
      // Grundfläche = Breite × Tiefe (wird berechnet, nicht gespeichert).
      shaftSizesByCapacity: [
        { key: '300_320', label: '300–320 kg', maxKg: 320, widthM: 1.40, depthM: 1.35 },
        { key: '450', label: '450 kg', maxKg: 450, widthM: 1.55, depthM: 1.55 },
        { key: '630', label: '630 kg', maxKg: 630, widthM: 1.65, depthM: 1.75 },
        { key: '800', label: '800 kg', maxKg: 800, widthM: 1.90, depthM: 1.80 },
        { key: '1000', label: '1.000 kg', maxKg: 1000, widthM: 1.80, depthM: 2.35 },
        { key: '1250_1275', label: '1.250–1.275 kg', maxKg: 1275, widthM: 1.90, depthM: 2.65 },
        { key: '1600', label: '1.600 kg', maxKg: 1600, widthM: 2.15, depthM: 2.70 },
        { key: '2000', label: '2.000 kg', maxKg: 2000, widthM: 2.40, depthM: 3.20 },
        { key: '2500', label: '2.500 kg', maxKg: 2500, widthM: 2.80, depthM: 3.20 },
        { key: '3000', label: '3.000 kg', maxKg: 3000, widthM: 2.96, depthM: 3.15 },
        { key: '3500', label: '3.500 kg', maxKg: 3500, widthM: 3.01, depthM: 3.40 }
      ],
      defaultCapacityKey: '630',        // Modellannahme bei unbekannter Tragfähigkeit
      shaftsPerElevator: 1,             // Standard: Schächte = Aufzüge (gemeinsame Schächte in der Detailberatung)
      // Freier Mindestöffnungsquerschnitt je Schacht = max(minAreaM2, Grundfläche × ratio)
      minOpening: {
        ratio: 0.025,
        minAreaM2: 0.10,
        source: '§ 39 Abs. 3 Musterbauordnung; maßgeblich sind die jeweilige Landesbauordnung und die konkreten baulichen Anforderungen'
      },
      // Geschosshöhe (m) und Modell-Innentemperatur (°C) der für den Wärmeverlust
      // relevanten Gebäudebereiche. Temperaturen Wohnen/Büro/Krankenhaus nach
      // ifeu-Studie Aufzugsschachtbelüftung (30.06.2021), übrige ergänzende Annahmen.
      profiles: {
        wohnen:   { label: 'Wohngebäude', floorHeightM: 2.90, indoorTempC: 15, tempSource: 'ifeu 2021', typicalAccess: 'unheated' },
        buero:    { label: 'Bürogebäude', floorHeightM: 3.50, indoorTempC: 17.5, tempSource: 'ifeu 2021', typicalAccess: 'profile' },
        hotel:    { label: 'Hotel', floorHeightM: 3.20, indoorTempC: 20, tempSource: 'Modellannahme', typicalAccess: 'profile' },
        klinik:   { label: 'Krankenhaus', floorHeightM: 4.00, indoorTempC: 22, tempSource: 'ifeu 2021', typicalAccess: 'profile' },
        handel:   { label: 'Handel/Einkaufszentrum', floorHeightM: 4.50, indoorTempC: 19, tempSource: 'Modellannahme', typicalAccess: 'profile' },
        sonstige: { label: 'Sonstige', floorHeightM: 3.50, indoorTempC: 17.5, tempSource: 'Modellannahme', typicalAccess: 'unheated' }
      },
      // typicalAccess: gebäudetypische Lage der Aufzugszugänge für das mittlere Szenario,
      // wenn die Zugangsfrage nicht oder mit „nicht bekannt“ beantwortet ist.
      // Wohnen: unbeheiztes Treppenhaus (gestützt durch EBZ 2025 und GWH/EBZ 2023);
      // Nichtwohngebäude: beheizte Zugänge (Referenz Lufthansa Technik, beheiztes Treppenhaus 22 °C).
      defaultProfileKey: 'sonstige',    // bei unbekanntem Gebäudetyp
      // Optionale Kundenfrage „Wo befinden sich die Zugänge zu Ihren Aufzügen?“
      // mode: 'unheated' → unheatedTempC; 'profile' → Innentemperatur des Gebäudetyps;
      // 'range' (auch ohne Angabe) → Spanne von unheatedTempC bis Profilwert.
      access: {
        unheatedTempC: 12,
        unheatedTempSource: 'vorläufige Modellannahme (unbeheiztes Treppenhaus)',
        defaultMode: 'range',
        options: [
          { value: 'treppenhaus', label: 'Überwiegend unbeheiztes Treppenhaus', mode: 'unheated' },
          { value: 'beheizt', label: 'Beheizte Flure und Lobby', mode: 'profile' },
          { value: 'unbekannt', label: 'Nicht bekannt / gemischt', mode: 'range' }
        ]
      },
      // Haltestellen werden mangels Angabe den Geschossen gleichgesetzt (dokumentierte Annahme).
      stopsEqualFloorsAssumption: true
    },

    // ── Klimadaten-Zuordnung (PLZ → Datensatz) ─────────────────────
    // Reihenfolge: 1. explizite PLZ-Bereiche (postcodeRules), 2. PLZ-Leitregion
    // (erste zwei Ziffern) → DWD-Station aus climate-dwd-de.js (Build-Zeit,
    // wird nur in der Preview nachgeladen), 3. gekennzeichneter Ersatz durch
    // die europäische Referenzheizperiode. Berlin-Tempelhof 0,1-K-Datensätze
    // (climate-dwd.js) dienen nur Vergleichsrechnungen und Tests.
    climate: {
      fallbackDataset: 'eu813',
      postcodeRules: [],
      regionKeyDigits: 2,
      regionalScript: '/assets/js/smart-flap/climate-dwd-de.js',
      regionalLoadTimeoutMs: 4000
    },

    // ── CO₂ (nur bei bekanntem Energieträger) ─────────────────────────
    // Emissionsfaktoren in g CO₂-Äquivalent je kWh ENDENERGIE.
    // Quelle: Gebäudeenergiegesetz (GEG), Anlage 9. Fachliche Bestätigung
    // vor Livegang: siehe docs (F-14). null = kein Faktor → keine CO₂-Angabe.
    co2: {
      source: 'GEG, Anlage 9 (Emissionsfaktoren bezogen auf Endenergie)',
      carriers: {
        erdgas:     { label: 'Erdgas', gPerKWh: 240 },
        heizoel:    { label: 'Heizöl', gPerKWh: 310 },
        fluessiggas:{ label: 'Flüssiggas', gPerKWh: 270 },
        strom:      { label: 'Strom (Netzbezug, z. B. Wärmepumpe)', gPerKWh: 560 },
        fernwaerme: { label: 'Fernwärme', gPerKWh: null }, // objektabhängig
        sonstige:   { label: 'Sonstiger Energieträger', gPerKWh: null },
        unbekannt:  { label: 'Weiß ich nicht', gPerKWh: null }
      }
    },

    // ── Eingabegrenzen ────────────────────────────────────────────────
    limits: {
      floorsMin: 1, floorsMax: 80,
      elevatorsMin: 1, elevatorsMax: 200,
      stopsMin: 2, stopsMax: 80,        // Haltestellen des repräsentativen Aufzugs (optional)
      heatingCostsMaxEur: 50000000
    }
  };
})(typeof window !== 'undefined' ? window : this);
