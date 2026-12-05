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

  function findByKey(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }

  /**
   * Leitet Gebäude- und Schachtparameter aus den Kundenangaben ab
   * (vorläufige ElevonIQ-Modellannahmen aus config.building).
   * Jede Größe trägt ihre Herkunft: 'customer' (Kundenangabe), 'derived'
   * (aus Kundenangabe abgeleitet) oder 'assumption' (Modellannahme mangels Angabe).
   * Ungerundet; gerundet wird nur in der Anzeige.
   */
  function deriveBuilding(input, buildingCfg, energyCfg) {
    var b = buildingCfg || {};
    var sizes = b.shaftSizesByCapacity || [];
    var capKnown = input && input.capacity ? findByKey(sizes, input.capacity) : null;
    var size = capKnown || findByKey(sizes, b.defaultCapacityKey);

    var elevKnown = input && isNum(input.elevators);
    var perElevator = isNum(b.shaftsPerElevator) ? b.shaftsPerElevator : 1;
    var shaftCount = (elevKnown ? input.elevators : 1) * perElevator;

    var area = size ? size.widthM * size.depthM : null;
    var mo = b.minOpening || {};
    var minOpening = area !== null ? Math.max(mo.minAreaM2, area * mo.ratio) : null;

    var profiles = b.profiles || {};
    var profKnown = input && input.buildingType ? profiles[input.buildingType] : null;
    var prof = profKnown || profiles[b.defaultProfileKey] || null;

    var floors = input && isNum(input.floors) ? input.floors : null;
    var stops = floors !== null && b.stopsEqualFloorsAssumption ? floors : null;

    var mp = (energyCfg && energyCfg.modelParameters) || {};
    var gap = mp.doorGapAreaPerStopM2;
    var doorGapStatus = 'unknown';
    var doorGapTotal = null;
    if (stops !== null && size && gap) {
      if (size.maxKg <= gap.upToKg) { doorGapTotal = stops * gap.valueM2; doorGapStatus = 'model'; }
      else doorGapStatus = 'not_validated';
    }

    return {
      capacity: size ? { key: size.key, label: size.label, source: capKnown ? 'customer' : 'assumption' } : null,
      shaft: size ? {
        widthM: size.widthM, depthM: size.depthM, areaM2: area,
        count: shaftCount, countSource: elevKnown ? 'derived' : 'assumption'
      } : null,
      minOpeningPerShaftM2: minOpening,
      minOpeningTotalM2: minOpening !== null ? minOpening * shaftCount : null,
      minOpeningSource: mo.source || '',
      profile: prof ? {
        label: prof.label, floorHeightM: prof.floorHeightM, indoorTempC: prof.indoorTempC,
        tempSource: prof.tempSource, source: profKnown ? 'derived' : 'assumption'
      } : null,
      floors: floors,
      // rechnerisch Geschosse × Geschosshöhe; Schachtkopf, Schachtgrube und
      // wirksame Auftriebshöhe sind NICHT enthalten und separat zu ermitteln
      buildingHeightM: floors !== null && prof ? floors * prof.floorHeightM : null,
      stopsAssumed: stops,
      doorGapTotalM2: doorGapTotal,
      doorGapStatus: doorGapStatus
    };
  }

  root.ElevonIQSmartFlapEnergy = {
    deriveBuilding: deriveBuilding,
    estimate: estimate,
    scenarios: scenarios,
    referenceCases: referenceCases,
    co2Kg: co2Kg
  };
})(typeof window !== 'undefined' ? window : this);
