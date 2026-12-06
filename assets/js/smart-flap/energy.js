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

  // ──────────────────────────────────────────────────────────────
  // Energiemodell V2 (ifeu-Modellansatz)
  // ──────────────────────────────────────────────────────────────

  /**
   * Wärmeverlust (kWh Nutzwärme) über die Schachtöffnung bei OFFENER Öffnung,
   * summiert über alle Temperaturintervalle des Klimadatensatzes.
   * p: { openingAreaM2 (A2), doorGapAreaM2 (A1), heightM (H), indoorTempC }
   */
  function pick(v, fallback) { return isNum(v) ? v : (isNum(fallback) ? fallback : 1); }

  /**
   * Wärmeverlust (kWh Nutzwärme) über die Schachtöffnung bei OFFENER Öffnung.
   * Optionale strömungstechnische Korrekturen (Standard 1,0 = ifeu):
   *   A2,wirk = A2 · Anteil wirksame Öffnung · Cd,Öffnung;  A1,wirk = A1 · Cd,Türspalt;
   *   H,wirk = H · Höhenfaktor. Werte aus p (Sensitivität) oder mp (Konfiguration).
   */
  function heatLossKWh(p, bins, mp) {
    if (!p || !isNum(p.openingAreaM2) || !isNum(p.doorGapAreaM2) || !isNum(p.heightM) || !isNum(p.indoorTempC)) return null;
    var cd = mp.dischargeCoefficients || {};
    var a2 = p.openingAreaM2 * pick(p.openingShare, mp.effectiveOpeningShare) * pick(p.cdOpening, cd.opening);
    var a1 = p.doorGapAreaM2 * pick(p.cdDoorGap, cd.doorGap);
    var hEff = p.heightM * pick(p.stackHeightFactor, mp.stackHeightFactor);
    if (a2 <= 0) return 0;
    if (a1 <= 0 || hEff <= 0) return null;
    var ratio = a2 / a1;
    var sum = 0;
    for (var i = 0; i < bins.length; i++) {
      var ta = bins[i].t, h = bins[i].h;
      var dT = Math.max(0, p.indoorTempC - ta);
      if (dT === 0 || !(h > 0)) continue;
      var flow = a2 * Math.sqrt(mp.gravityMS2 * hEff * dT / (mp.kelvinOffset + ta) / (1 + ratio * ratio));
      sum += flow * mp.airVolumetricHeatCapacityKJm3K * dT * h;
    }
    return sum;
  }

  /** Klimadatensatz zur PLZ; Ersatz durch EU-Referenz, wenn kein regionaler Datensatz vorliegt. */
  function resolveClimate(postcode, climateCfg, store) {
    var cc = climateCfg || {};
    var ds = (store && store.datasets) || {};
    var n = postcode ? Number(postcode) : NaN;
    var rules = cc.postcodeRules || [];
    var matchedRule = null;
    for (var i = 0; i < rules.length; i++) {
      if (isNum(n) && n >= rules[i].from && n <= rules[i].to) { matchedRule = rules[i]; break; }
    }
    if (matchedRule && ds[matchedRule.dataset]) {
      return { dataset: ds[matchedRule.dataset], fallback: false, rule: matchedRule };
    }
    var fb = ds[cc.fallbackDataset];
    return fb ? { dataset: fb, fallback: true, rule: matchedRule, reason: matchedRule ? 'regional_missing' : 'no_rule' } : null;
  }

  function heatingSystemFor(carrier, m) {
    var systems = m.heatingSystems || {};
    var key = carrier || '';
    for (var k in systems) {
      if (Object.prototype.hasOwnProperty.call(systems, k) && (systems[k].carriers || []).indexOf(key) !== -1) {
        return { key: k, label: systems[k].label, efficiency: systems[k].efficiency };
      }
    }
    var d = systems[m.defaultHeatingSystem];
    return d ? { key: m.defaultHeatingSystem, label: d.label, efficiency: d.efficiency } : null;
  }

  /**
   * Gebäudebezogene Abschätzung nach ifeu-Modellansatz.
   * Liefert Wärmeverluste vorher/nachher je Schacht und gesamt sowie die
   * Einsparung je Szenario (Nutzwärme und, falls bewertbar, Endenergie).
   */
  function modelV2(input, config, store) {
    var e = config.energy || {}, m = e.modelV2 || {}, mp = e.modelParameters || {};
    var bd = deriveBuilding(input, config.building, e);
    if (!bd.profile || !bd.shaft) return { available: false, reason: 'no_building_profile' };
    if (bd.floors === null) return { available: false, reason: 'floors_unknown', building: bd };
    if (bd.doorGapStatus === 'not_validated') return { available: false, reason: 'door_gap_not_validated', building: bd };
    if (bd.doorGapStatus !== 'model' || !isNum(bd.doorGapTotalM2)) return { available: false, reason: 'door_gap_unknown', building: bd };
    if (input && input.ventilation === 'ja') return { available: false, reason: 'existing_closable', building: bd };

    var climate = resolveClimate(input && input.postcode, config.climate, store);
    if (!climate || !climate.dataset || !(climate.dataset.bins || []).length) return { available: false, reason: 'no_climate', building: bd };

    var params = {
      openingAreaM2: bd.minOpeningPerShaftM2,
      doorGapAreaM2: bd.doorGapTotalM2,
      heightM: bd.buildingHeightM,
      indoorTempC: bd.profile.indoorTempC
    };
    var lossOpen = heatLossKWh(params, climate.dataset.bins, mp);
    var r = isNum(mp.residualLeakageShare) ? mp.residualLeakageShare : 0;
    var lossClosed = r > 0 ? heatLossKWh({
      openingAreaM2: params.openingAreaM2 * r, doorGapAreaM2: params.doorGapAreaM2,
      heightM: params.heightM, indoorTempC: params.indoorTempC
    }, climate.dataset.bins, mp) : 0;
    if (!isNum(lossOpen) || !isNum(lossClosed)) return { available: false, reason: 'model_invalid', building: bd };

    var heating = heatingSystemFor(input && input.carrier, m);
    var eff = heating && isNum(heating.efficiency) && heating.efficiency > 0 ? heating.efficiency : null;
    var n = bd.shaft.count;

    var scenarios = (m.scenarios || []).map(function (sc) {
      var lossAfter = (1 - sc.closedShare) * lossOpen + sc.closedShare * lossClosed;
      var usefulSaved = lossOpen - lossAfter;
      return {
        key: sc.key, label: sc.label, closedShare: sc.closedShare,
        lossAfterKWh: lossAfter,
        usefulSavedKWh: usefulSaved,
        finalSavedKWh: eff ? usefulSaved / eff : null
      };
    }).sort(function (a, b) { return a.closedShare - b.closedShare; });

    var low = scenarios[0], high = scenarios[scenarios.length - 1];
    var base = scenarios.filter(function (x) { return x.key === 'base'; })[0] || low;

    return {
      available: true,
      modelId: m.id, modelVersion: m.version, source: m.source,
      building: bd,
      climate: {
        id: climate.dataset.id, label: climate.dataset.label, source: climate.dataset.source,
        regional: !!climate.dataset.regional, fallback: climate.fallback,
        ruleLabel: climate.rule ? climate.rule.label : null,
        totalHours: climate.dataset.totalHours, missingHours: climate.dataset.missingHours || 0
      },
      params: { A1: params.doorGapAreaM2, A2: params.openingAreaM2, H: params.heightM, indoorTempC: params.indoorTempC,
        stops: bd.stopsAssumed, residualLeakageShare: r },
      heating: heating,
      finalEnergyAvailable: !!eff,
      shafts: n,
      perShaft: { lossOpenKWh: lossOpen, lossClosedKWh: lossClosed, scenarios: scenarios },
      total: {
        lossOpenKWh: lossOpen * n,
        scenarios: scenarios.map(function (x) {
          return { key: x.key, label: x.label, closedShare: x.closedShare,
            usefulSavedKWh: x.usefulSavedKWh * n, finalSavedKWh: x.finalSavedKWh === null ? null : x.finalSavedKWh * n };
        })
      },
      // Spanne je Schacht (für die Wirtschaftlichkeit je Anlage)
      savedFinalEnergyKWh: eff ? { low: low.finalSavedKWh, base: base.finalSavedKWh, high: high.finalSavedKWh } : null,
      savedUsefulHeatKWh: { low: low.usefulSavedKWh, base: base.usefulSavedKWh, high: high.usefulSavedKWh }
    };
  }

  /** Ist die objektbezogene Prognose für diesen Host aktiv? (Produktion nur nach Freigabe) */
  function modelActiveForHost(hostname, energyCfg) {
    var e = energyCfg || {};
    if (e.modelReleased) return true;
    var h = String(hostname || '').toLowerCase();
    if ((e.previewHosts || []).indexOf(h) !== -1) return true;
    return (e.previewHostSuffixes || []).some(function (sfx) { return h.length > sfx.length && h.slice(-sfx.length) === sfx; });
  }

  /**
   * Objektbezogene Abschätzung der eingesparten Endenergie.
   * opts.active: Prognose aktiv (freigegeben oder Preview); opts.config, opts.climate: für Modell V2.
   * Liefert { available: false, reason } solange das Modell nicht aktiv ist.
   */
  function estimate(input, energyCfg, opts) {
    var cfg = energyCfg || {};
    var o = opts || {};
    var active = cfg.modelReleased || o.active === true;
    var m = cfg.model;
    if (active && !m && o.config) {
      var v2 = modelV2(input, o.config, o.climate);
      if (!v2.available) return { available: false, reason: v2.reason, details: v2 };
      return {
        available: true,
        savedFinalEnergyKWh: v2.savedFinalEnergyKWh,
        modelId: v2.modelId, modelVersion: v2.modelVersion,
        details: v2
      };
    }
    if (!active || !m || typeof m.estimate !== 'function') {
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
    heatLossKWh: heatLossKWh,
    resolveClimate: resolveClimate,
    modelV2: modelV2,
    modelActiveForHost: modelActiveForHost,
    estimate: estimate,
    scenarios: scenarios,
    referenceCases: referenceCases,
    co2Kg: co2Kg
  };
})(typeof window !== 'undefined' ? window : this);
