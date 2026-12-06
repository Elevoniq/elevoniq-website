/**
 * smart-flap/climate-data.js — Klimadatensätze für das SMART FLAP Energiemodell V2
 *
 * Format je Datensatz: Temperaturintervalle (bins) mit Außentemperatur t (°C)
 * und Anzahl Stunden h. Das Modell rechnet je Intervall und summiert.
 *
 * - eu813: Europäische Referenzheizperiode "durchschnittlich" nach
 *   Verordnung (EU) Nr. 813/2013, Anhang III, Tabelle 5 (−10 … +15 °C, 1-K-Schritte,
 *   4.910 h). KEINE regionalen Daten; nur Referenz bzw. gekennzeichneter Ersatz.
 *
 * Regionale DWD-Datensätze werden beim Build erzeugt (scripts/dwd/build-climate.mjs)
 * und in climate-dwd.js abgelegt. Beim Seitenaufruf werden nur diese kompakten
 * Intervalle geladen, keine Wetterrohdaten.
 */
(function (root) {
  'use strict';

  var EU_TEMPS = [-10, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  var EU_HOURS = [1, 25, 23, 24, 27, 68, 91, 89, 165, 173, 240, 280, 320, 357, 356, 303, 330, 326, 348, 335, 315, 215, 169, 151, 105, 74];

  var store = root.ElevonIQSmartFlapClimate = root.ElevonIQSmartFlapClimate || { datasets: {} };
  store.datasets = store.datasets || {};
  store.datasets.eu813 = {
    id: 'eu813',
    label: 'Europäische Referenzheizperiode (EU 813/2013)',
    source: 'Verordnung (EU) Nr. 813/2013, Anhang III, Tabelle 5, Klimabedingungen "durchschnittlich"',
    sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2013/813',
    regional: false,
    kind: 'reference',
    totalHours: 4910,
    missingHours: 0,
    bins: EU_TEMPS.map(function (t, i) { return { t: t, h: EU_HOURS[i] }; })
  };
})(typeof window !== 'undefined' ? window : this);
