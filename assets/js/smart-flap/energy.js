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
  /**
   * Aerodynamisch wirksame Öffnungsfläche (m²). Flächenbegriffe getrennt:
   *   geometrische Fläche (openingAreaM2) · freier Anteil (openingShare) = freier Querschnitt;
   *   freier Querschnitt · Cd = aerodynamisch wirksame Fläche.
   * Ist aerodynamicAreaM2 angegeben, enthält sie den Strömungsverlust bereits:
   * dann werden weder freier Anteil noch Cd zusätzlich angewendet.
   */
  function effectiveOpeningM2(p, mp) {
    if (isNum(p.aerodynamicAreaM2)) return p.aerodynamicAreaM2;
    var cd = mp.dischargeCoefficients || {};
    return p.openingAreaM2 * pick(p.openingShare, mp.effectiveOpeningShare) * pick(p.cdOpening, cd.opening);
  }

  function heatLossKWh(p, bins, mp) {
    if (!p || !(isNum(p.openingAreaM2) || isNum(p.aerodynamicAreaM2)) || !isNum(p.doorGapAreaM2) || !isNum(p.heightM) || !isNum(p.indoorTempC)) return null;
    var cd = mp.dischargeCoefficients || {};
    var a2 = effectiveOpeningM2(p, mp);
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
    var regions = (store && store.regions) || {};
    var s = postcode ? String(postcode) : '';
    var n = s ? Number(s) : NaN;
    var rules = cc.postcodeRules || [];
    var matchedRule = null;
    for (var i = 0; i < rules.length; i++) {
      if (isNum(n) && n >= rules[i].from && n <= rules[i].to) { matchedRule = rules[i]; break; }
    }
    if (matchedRule && ds[matchedRule.dataset]) {
      return { dataset: ds[matchedRule.dataset], fallback: false, rule: matchedRule };
    }
    // PLZ-Leitregion → Station (Zuordnung aus dem Build, inkl. Entfernung zum Regionsmittelpunkt)
    var digits = cc.regionKeyDigits;
    var region = !matchedRule && digits && s.length >= digits ? regions[s.slice(0, digits)] : null;
    if (region && ds[region.dataset]) {
      return { dataset: ds[region.dataset], fallback: false, region: region,
        rule: { label: region.label + ' → ' + ds[region.dataset].label } };
    }
    var fb = ds[cc.fallbackDataset];
    // Zuordnung konfiguriert, aber regionale Datei (noch) nicht geladen → regional_missing
    var notLoaded = !!digits && !(store && store.regionalLoaded) && s.length >= digits;
    var reason = matchedRule || region || notLoaded ? 'regional_missing' : 'no_rule';
    return fb ? { dataset: fb, fallback: true, rule: matchedRule, region: region, reason: reason } : null;
  }

  /**
   * Innentemperatur(en) aus der optionalen Zugangsfrage.
   * Liefert { mode, low, high, source } in °C; ohne Angabe gilt defaultMode.
   */
  function indoorTemperatures(access, profile, buildingCfg) {
    var a = (buildingCfg && buildingCfg.access) || {};
    var opt = null;
    (a.options || []).forEach(function (o) { if (o.value === access) opt = o; });
    var mode = opt ? opt.mode : (a.defaultMode || 'profile');
    var prof = profile.indoorTempC;
    var cold = isNum(a.unheatedTempC) ? a.unheatedTempC : prof;
    // gebäudetypische Temperatur für das mittlere Szenario
    var typicalMode = profile.typicalAccess === 'profile' ? 'profile' : 'unheated';
    if (mode === 'unheated') return { mode: mode, low: cold, high: cold, typical: cold, typicalSource: 'answer', answered: !!opt };
    if (mode === 'range') return { mode: mode, low: Math.min(cold, prof), high: Math.max(cold, prof),
      typical: typicalMode === 'profile' ? prof : cold, typicalSource: 'building_type', typicalMode: typicalMode, answered: !!opt };
    return { mode: 'profile', low: prof, high: prof, typical: prof, typicalSource: 'answer', answered: !!opt };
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
    var bins = climate.dataset.bins;

    var temps = indoorTemperatures(input && input.access, bd.profile, config.building);
    var tempList = temps.low === temps.high ? [temps.low] : [temps.low, temps.high];
    if (tempList.indexOf(temps.typical) < 0) tempList.push(temps.typical);
    var cdDefault = pick((mp.dischargeCoefficients || {}).opening);
    var variants = (m.dischargeVariants && m.dischargeVariants.length) ? m.dischargeVariants
      : [{ key: 'ifeu', label: 'ifeu-Referenz', cd: cdDefault }];
    var r = isNum(mp.residualLeakageShare) ? mp.residualLeakageShare : 0;
    var closures = (m.scenarios || []).slice().sort(function (a, b) { return a.closedShare - b.closedShare; });

    var heating = heatingSystemFor(input && input.carrier, m);
    var eff = heating && isNum(heating.efficiency) && heating.efficiency > 0 ? heating.efficiency : null;
    var n = bd.shaft.count;

    function loss(cd, ti, area) {
      return heatLossKWh({ openingAreaM2: area, cdOpening: cd, doorGapAreaM2: bd.doorGapTotalM2,
        heightM: bd.buildingHeightM, indoorTempC: ti }, bins, mp);
    }

    // Matrix: Innentemperatur × Cd-Variante × Schließszenario (je Schacht)
    var matrix = [];
    var invalid = false;
    tempList.forEach(function (ti) {
      variants.forEach(function (v) {
        var open = loss(v.cd, ti, bd.minOpeningPerShaftM2);
        var closed = r > 0 ? loss(v.cd, ti, bd.minOpeningPerShaftM2 * r) : 0;
        if (!isNum(open) || !isNum(closed)) { invalid = true; return; }
        matrix.push({
          cdKey: v.key, cdLabel: v.label, cd: v.cd, indoorTempC: ti,
          lossOpenKWh: open, lossClosedKWh: closed,
          scenarios: closures.map(function (sc) {
            var lossAfter = (1 - sc.closedShare) * open + sc.closedShare * closed;
            var useful = open - lossAfter;
            return { key: sc.key, label: sc.label, closedShare: sc.closedShare, lossAfterKWh: lossAfter,
              usefulSavedKWh: useful, finalSavedKWh: eff ? useful / eff : null };
          })
        });
      });
    });
    if (invalid || !matrix.length || !closures.length) return { available: false, reason: 'model_invalid', building: bd };

    function row(cdKey, ti) {
      for (var i = 0; i < matrix.length; i++) if (matrix[i].cdKey === cdKey && matrix[i].indoorTempC === ti) return matrix[i];
      return null;
    }
    function point(spec) {
      var ti = spec && spec.temp === 'high' ? temps.high : spec && spec.temp === 'typical' ? temps.typical : temps.low;
      var rw = spec ? row(spec.cd, ti) : null;
      var sc = rw ? rw.scenarios.filter(function (x) { return x.key === spec.closure; })[0] : null;
      if (!sc) return null;
      return { cdKey: rw.cdKey, cdLabel: rw.cdLabel, cd: rw.cd, closureKey: sc.key, closureLabel: sc.label,
        closedShare: sc.closedShare, indoorTempC: ti, lossOpenKWh: rw.lossOpenKWh,
        usefulSavedKWh: sc.usefulSavedKWh, finalSavedKWh: sc.finalSavedKWh };
    }
    var cr = m.customerRange || {
      low: { cd: variants[0].key, closure: closures[0].key, temp: 'low' },
      base: { cd: variants[0].key, closure: closures[0].key, temp: 'low' },
      high: { cd: variants[variants.length - 1].key, closure: closures[closures.length - 1].key, temp: 'high' }
    };
    var range = { low: point(cr.low), base: point(cr.base), high: point(cr.high) };
    if (!range.low || !range.base || !range.high) return { available: false, reason: 'model_invalid', building: bd };
    var wf = m.wideRangeFactor;
    range.wide = isNum(wf) && range.low.usefulSavedKWh > 0 ? range.high.usefulSavedKWh / range.low.usefulSavedKWh >= wf : false;

    // ifeu-Referenz (nur Berechnungsdetails) bei der oberen Temperatur
    var ref = row(m.referenceVariant, temps.high) || row(variants[variants.length - 1].key, temps.high);

    return {
      available: true,
      modelId: m.id, modelVersion: m.version, source: m.source,
      building: bd,
      climate: {
        id: climate.dataset.id, label: climate.dataset.label, source: climate.dataset.source,
        regional: !!climate.dataset.regional, fallback: climate.fallback, reason: climate.reason || null,
        ruleLabel: climate.rule ? climate.rule.label : null,
        region: climate.region || null,
        totalHours: climate.dataset.totalHours, missingHours: climate.dataset.missingHours || 0,
        period: climate.dataset.period || null
      },
      params: {
        A2: bd.minOpeningPerShaftM2, A2Kind: 'free', A1: bd.doorGapTotalM2, H: bd.buildingHeightM,
        indoorTempC: temps.high, indoorTemps: temps, stops: bd.stopsAssumed, residualLeakageShare: r,
        cdVariants: variants.map(function (v) { return { key: v.key, label: v.label, cd: v.cd, source: v.source }; })
      },
      heating: heating,
      finalEnergyAvailable: !!eff,
      shafts: n,
      matrix: matrix,
      range: range,
      reference: ref,
      // Kompatibilität: perShaft/total = ifeu-Referenz (Berechnungsdetails)
      perShaft: { lossOpenKWh: ref.lossOpenKWh, lossClosedKWh: ref.lossClosedKWh, scenarios: ref.scenarios },
      total: {
        lossOpenKWh: ref.lossOpenKWh * n,
        scenarios: ref.scenarios.map(function (x) {
          return { key: x.key, label: x.label, closedShare: x.closedShare,
            usefulSavedKWh: x.usefulSavedKWh * n, finalSavedKWh: x.finalSavedKWh === null ? null : x.finalSavedKWh * n };
        })
      },
      // Kundenspanne je Schacht (für die Wirtschaftlichkeit je Anlage)
      savedFinalEnergyKWh: eff ? { low: range.low.finalSavedKWh, base: range.base.finalSavedKWh, high: range.high.finalSavedKWh } : null,
      savedUsefulHeatKWh: { low: range.low.usefulSavedKWh, base: range.base.usefulSavedKWh, high: range.high.usefulSavedKWh }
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
    // Haltestellen des repräsentativen Aufzugs: Kundenangabe, sonst aus den Geschossen abgeleitet
    var stopsKnown = input && isNum(input.stops);
    var stops = stopsKnown ? input.stops : floors !== null && b.stopsEqualFloorsAssumption ? floors : null;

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
        tempSource: prof.tempSource, typicalAccess: prof.typicalAccess, source: profKnown ? 'derived' : 'assumption'
      } : null,
      floors: floors,
      // rechnerisch Haltestellen × Geschosshöhe; Schachtkopf, Schachtgrube und
      // wirksame Auftriebshöhe sind NICHT enthalten und separat zu ermitteln
      buildingHeightM: stops !== null && prof ? stops * prof.floorHeightM : null,
      stopsAssumed: stops,
      stopsSource: stopsKnown ? 'customer' : stops !== null ? 'derived' : null,
      doorGapTotalM2: doorGapTotal,
      doorGapStatus: doorGapStatus
    };
  }

  root.ElevonIQSmartFlapEnergy = {
    deriveBuilding: deriveBuilding,
    heatLossKWh: heatLossKWh,
    effectiveOpeningM2: effectiveOpeningM2,
    resolveClimate: resolveClimate,
    indoorTemperatures: indoorTemperatures,
    modelV2: modelV2,
    modelActiveForHost: modelActiveForHost,
    estimate: estimate,
    scenarios: scenarios,
    referenceCases: referenceCases,
    co2Kg: co2Kg
  };
})(typeof window !== 'undefined' ? window : this);
