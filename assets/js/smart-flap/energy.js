/**
 * smart-flap/energy.js — Energetische Modellkomponente des Quick Checks
 *
 * Getrennt von der kaufmännischen Berechnung (commercial.js). Enthält keine
 * eigenen Zahlenwerte; alle Annahmen kommen aus config.js.
 *
 * Grundsätze:
 *  - Alle Energiemengen sind ENDENERGIE in kWh je Jahr. Nutzwärme und
 *    Primärenergie werden hier weder verwendet noch umgerechnet.
 *  - Ohne freigegebenes Modell (config.energy.modelReleased) gibt es keine
 *    objektbezogene Prognose. Es werden keine Koeffizienten geschätzt.
 *  - CO₂ nur mit bekanntem Energieträger und dokumentiertem Emissionsfaktor.
 */
(function (root) {
  'use strict';

  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  /**
   * Objektbezogene Abschätzung der eingesparten Endenergie.
   * Liefert { available: false, reason } solange kein freigegebenes Modell vorliegt.
   */
  function estimate(input, energyCfg) {
    var cfg = energyCfg || {};
    var m = cfg.model;
    if (!cfg.modelReleased || !m || typeof m.estimate !== 'function') {
      return { available: false, reason: 'model_not_released' };
    }
    var out;
    try { out = m.estimate(input); } catch (e) { return { available: false, reason: 'model_error' }; }
    var r = out && out.savedFinalEnergyKWh;
    if (!r || !isNum(r.low) || !isNum(r.high) || r.low < 0 || r.high < r.low) {
      return { available: false, reason: 'model_invalid' };
    }
    return {
      available: true,
      savedFinalEnergyKWh: { low: r.low, high: r.high },
      modelId: m.id || '',
      modelVersion: m.version || ''
    };
  }

  /** Gekennzeichnete Rechenbeispiele (nur gültige Einträge). */
  function scenarios(energyCfg) {
    var list = (energyCfg && energyCfg.exampleScenarios) || [];
    return list.filter(function (s) {
      return s && isNum(s.savedFinalEnergyKWh) && s.savedFinalEnergyKWh > 0;
    }).map(function (s) {
      return { id: s.id, label: s.label, savedFinalEnergyKWh: s.savedFinalEnergyKWh, kind: 'example' };
    });
  }

  /** Nur freigegebene, vollständig dokumentierte Referenzfälle. */
  function referenceCases(energyCfg) {
    var list = (energyCfg && energyCfg.referenceCases) || [];
    return list.filter(function (r) { return r && r.approved === true && r.source; });
  }

  /**
   * CO₂-Einsparung in kg/Jahr aus eingesparter Endenergie.
   * { available: false, reason } bei unbekanntem Träger oder fehlendem Faktor.
   */
  function co2Kg(savedFinalEnergyKWh, carrierKey, co2Cfg) {
    var carriers = (co2Cfg && co2Cfg.carriers) || {};
    var c = carrierKey ? carriers[carrierKey] : null;
    if (!c) return { available: false, reason: 'carrier_unknown' };
    if (!isNum(c.gPerKWh) || c.gPerKWh < 0) return { available: false, reason: 'no_factor', carrierLabel: c.label };
    if (!isNum(savedFinalEnergyKWh) || savedFinalEnergyKWh < 0) return { available: false, reason: 'no_energy' };
    return {
      available: true,
      kg: savedFinalEnergyKWh * c.gPerKWh / 1000,
      gPerKWh: c.gPerKWh,
      carrierLabel: c.label,
      source: co2Cfg.source || ''
    };
  }

  root.ElevonIQSmartFlapEnergy = {
    estimate: estimate,
    scenarios: scenarios,
    referenceCases: referenceCases,
    co2Kg: co2Kg
  };
})(typeof window !== 'undefined' ? window : this);
