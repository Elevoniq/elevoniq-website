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
      installationNet: 7900,            // "ab"-Preis Installation je Anlage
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
      // Solange false: keine objektbezogene Prognose, keine Koeffizienten.
      modelReleased: false,
      // Platzhalter für das spätere, freigegebene Modell. Erwartete Form:
      // { id, version, approvedBy, approvedAt, estimate: function (input) {
      //     return { savedFinalEnergyKWh: { low, high } } } }
      model: null,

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
      shaftsMin: 1, shaftsMax: 200,
      heatingCostsMaxEur: 50000000,
      openingAreaMaxM2: 20
    }
  };
})(typeof window !== 'undefined' ? window : this);
