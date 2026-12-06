/**
 * smart-flap/quick-check.js — SMART FLAP Quick Check V1 (Oberfläche + Ergebnis)
 * Seite: /laufende-betreuung/smart-flap/  ·  Abschnitt #quick-check
 *
 * Benötigt (vorher geladen): config.js, energy.js, commercial.js
 *
 * - Fünf Einstiegsfragen, eine pro Schritt, mit Fortschritt und Zurück
 * - Danach optionale Angaben; alles überspringbar, nichts blockiert
 * - Keine Registrierung vor dem Ergebnis
 * - Ergebnis: Amortisations-Schwelle und gekennzeichnete Rechenbeispiele,
 *   solange das Energiemodell nicht freigegeben ist
 * - "Jetzt kostenlos Potenzial besprechen" übernimmt Angaben und Annahmen in
 *   das bestehende Anfrageformular (#anfragen, Feld quick_check). Es wird
 *   nichts automatisch gesendet.
 * - Tracking nur mit Analytics-Consent, keine personenbezogenen Daten,
 *   keine Postleitzahl.
 *
 * Die reine Logik ist als window.ElevonIQSmartFlapCheck verfügbar
 * (tests/smart-flap-quick-check.test.mjs).
 */
(function (root) {
  'use strict';

  var CFG = root.ElevonIQSmartFlapConfig;
  var Energy = root.ElevonIQSmartFlapEnergy;
  var Commercial = root.ElevonIQSmartFlapCommercial;
  var Charts = root.ElevonIQSmartFlapCharts;
  if (!CFG || !Energy || !Commercial) return;

  // ──────────────────────────────────────────────────────────────
  // Fragen
  // ──────────────────────────────────────────────────────────────
  var BUILDING_TYPES = [
    { value: 'wohnen', label: 'Wohnen' },
    { value: 'buero', label: 'Büro' },
    { value: 'hotel', label: 'Hotel' },
    { value: 'klinik', label: 'Klinik' },
    { value: 'handel', label: 'Handel' },
    { value: 'sonstige', label: 'Sonstige' }
  ];
  var USAGES = [
    { value: 'eigen', label: 'Eigennutzung' },
    { value: 'vermietung', label: 'Vermietung' },
    { value: 'gemischt', label: 'Gemischte Nutzung' }
  ];
  var VENTILATION = [
    { value: 'ja', label: 'Ja' },
    { value: 'nein', label: 'Nein' },
    { value: 'unbekannt', label: 'Unbekannt' }
  ];
  var CAPACITIES = (CFG.building.shaftSizesByCapacity || []).map(function (c) { return { value: c.key, label: c.label }; });
  var ACCESS = ((CFG.building.access || {}).options || []).map(function (o) { return { value: o.value, label: o.label }; });
  // Nur bei mehreren Aufzügen: Ist eine energetische Hochrechnung auf alle Aufzüge vertretbar?
  var IDENTICAL = [
    { value: 'ja', label: 'Ja, weitgehend identisch' },
    { value: 'nein', label: 'Nein, unterschiedlich' },
    { value: 'unbekannt', label: 'Nicht bekannt' }
  ];
  var CTA_SINGLE = 'Jetzt kostenlos Potenzial besprechen';
  var CTA_MULTI = 'Jetzt Gesamtpotenzial kostenlos besprechen';
  var MULTI_NOTE = 'Ihre weiteren Aufzüge können zusätzliches Einsparpotenzial bieten. Gemeinsam ermitteln wir die Wirtschaftlichkeit für die gesamte Immobilie.';
  function ctaText(input) { return input && input.elevators > 1 ? CTA_MULTI : CTA_SINGLE; }

  var QUESTIONS = [
    { key: 'buildingType', type: 'choice', text: 'Um welchen Gebäudetyp handelt es sich?', options: BUILDING_TYPES },
    { key: 'floors', type: 'number', text: 'Wie viele Geschosse hat das Gebäude?',
      hint: 'Oberirdische Geschosse inklusive Erdgeschoss. Ein ungefährer Wert genügt.',
      min: CFG.limits.floorsMin, max: CFG.limits.floorsMax, placeholder: 'z. B. 6', unit: 'Geschosse' },
    { key: 'elevators', type: 'number', text: 'Wie viele Aufzüge hat die Immobilie?',
      min: CFG.limits.elevatorsMin, max: CFG.limits.elevatorsMax, placeholder: 'z. B. 1', unit: 'Aufzüge' },
    { key: 'postcode', type: 'postcode', text: 'Wie lautet die Postleitzahl der Immobilie?',
      hint: 'Wir nutzen sie nur für die Vorbereitung Ihres Beratungsgesprächs. Sie wird nicht an Analysedienste übertragen.',
      placeholder: 'z. B. 10115' },
    { key: 'usage', type: 'choice', text: 'Wie wird die Immobilie genutzt?', options: USAGES }
  ];

  // ──────────────────────────────────────────────────────────────
  // Hilfsfunktionen (rein)
  // ──────────────────────────────────────────────────────────────
  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  function parseIntInRange(value, min, max) {
    var s = String(value == null ? '' : value).trim();
    if (s === '') return { value: null, error: null };
    if (!/^\d+$/.test(s)) return { value: null, error: 'Bitte geben Sie eine ganze Zahl ein.' };
    var n = parseInt(s, 10);
    if (n < min || n > max) return { value: null, error: 'Bitte geben Sie einen Wert zwischen ' + min + ' und ' + max + ' ein.' };
    return { value: n, error: null };
  }

  function parseDecimal(value, min, max) {
    var s = String(value == null ? '' : value).trim().replace(/\s/g, '');
    if (s === '') return { value: null, error: null };
    // deutsches Format: Tausenderpunkte entfernen, Komma als Dezimaltrenner
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(s)) return { value: null, error: 'Bitte geben Sie eine Zahl ein.' };
    var n = parseFloat(s);
    if (!isNum(n) || n < min || n > max) return { value: null, error: 'Bitte prüfen Sie den Wert.' };
    return { value: n, error: null };
  }

  function validatePostcode(value) {
    var s = String(value == null ? '' : value).trim();
    if (s === '') return { value: null, error: null };
    if (!/^(0[1-9]|[1-9]\d)\d{3}$/.test(s)) return { value: null, error: 'Bitte geben Sie eine gültige fünfstellige Postleitzahl ein.' };
    return { value: s, error: null };
  }

  function labelOf(list, value) {
    for (var i = 0; i < list.length; i++) if (list[i].value === value) return list[i].label;
    return null;
  }

  var nfCache = {};
  function fmt(n, digits) {
    if (!isNum(n)) return '–';
    var d = digits || 0;
    try {
      if (!nfCache[d]) nfCache[d] = new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
      return nfCache[d].format(n);
    } catch (e) {
      return n.toFixed(d).replace('.', ',');
    }
  }
  function eur(n) { return fmt(Math.round(n)) + ' €'; }
  function kwh(n) { return fmt(Math.round(n / 10) * 10) + ' kWh'; }
  function years(p) {
    if (p.status === 'not_positive') return 'keine Amortisation';
    if (p.status === 'over_cap') return 'mehr als ' + CFG.commercial.paybackDisplayCapYears + ' Jahre';
    if (p.status !== 'ok') return '–';
    return 'ca. ' + fmt(p.years, 1) + ' Jahre';
  }

  // ──────────────────────────────────────────────────────────────
  // Eingaben normalisieren
  // ──────────────────────────────────────────────────────────────
  function normalizeInput(raw) {
    raw = raw || {};
    var L = CFG.limits;
    function int(v, min, max) { return isNum(v) && v % 1 === 0 && v >= min && v <= max ? v : null; }
    function dec(v, min, max) { return isNum(v) && v >= min && v <= max ? v : null; }
    return {
      buildingType: labelOf(BUILDING_TYPES, raw.buildingType) ? raw.buildingType : null,
      floors: int(raw.floors, L.floorsMin, L.floorsMax),
      elevators: int(raw.elevators, L.elevatorsMin, L.elevatorsMax),
      postcode: validatePostcode(raw.postcode).value,
      usage: labelOf(USAGES, raw.usage) ? raw.usage : null,
      heatingCostsEur: dec(raw.heatingCostsEur, 1, L.heatingCostsMaxEur),
      energyPrice: raw.energyPrice === undefined ? null : raw.energyPrice,
      carrier: raw.carrier && CFG.co2.carriers[raw.carrier] ? raw.carrier : null,
      ventilation: labelOf(VENTILATION, raw.ventilation) ? raw.ventilation : null,
      capacity: labelOf(CAPACITIES, raw.capacity) ? raw.capacity : null,
      access: labelOf(ACCESS, raw.access) ? raw.access : null,
      // Haltestellen des repräsentativen Aufzugs (optional, sonst aus den Geschossen)
      stops: int(raw.stops, L.stopsMin, L.stopsMax),
      // nur bei mehreren Aufzügen relevant
      identical: labelOf(IDENTICAL, raw.identical) && int(raw.elevators, L.elevatorsMin, L.elevatorsMax) > 1 ? raw.identical : null
    };
  }

  // ──────────────────────────────────────────────────────────────
  // Ergebnis berechnen (rein)
  // ──────────────────────────────────────────────────────────────
  function compute(rawInput, opts) {
    var o = opts || {};
    var input = normalizeInput(rawInput);
    var c = CFG.commercial;
    var priceInfo = Commercial.sanitizePrice(input.energyPrice, c);
    var price = priceInfo.price;
    var inv = Commercial.investment(c);
    var extra = Commercial.annualExtraCosts(c);
    var building = Energy.deriveBuilding(input, CFG.building, CFG.energy);
    var units = building.shaft ? building.shaft.count : (input.elevators || 1);
    var multiUnit = units > 1;

    // Energetische Komponente
    var energy = Energy.estimate(input, CFG.energy, {
      active: o.modelActive === true, config: CFG, climate: root.ElevonIQSmartFlapClimate
    });

    // Individuelle Prognose: Modell V2 (auch mehrere Schächte, Wirtschaftlichkeit je Anlage)
    // oder ein extern gesetztes Modell (nur eine Anlage)
    var individual = null;
    if (energy.available && energy.details && energy.details.available) {
      individual = v2Individual(energy.details, input, inv, extra, price, c);
    } else if (energy.available && !multiUnit) {
      var lo = energy.savedFinalEnergyKWh.low, hi = energy.savedFinalEnergyKWh.high;
      var gLo = Commercial.grossSavings(lo, price), gHi = Commercial.grossSavings(hi, price);
      individual = {
        savedFinalEnergyKWh: { low: lo, high: hi },
        gross: { low: gLo, high: gHi },
        net: { low: Commercial.netSavings(gLo, extra), high: Commercial.netSavings(gHi, extra) },
        payback: {
          best: Commercial.staticPayback(inv.total, Commercial.netSavings(gHi, extra), c.paybackDisplayCapYears),
          worst: Commercial.staticPayback(inv.total, Commercial.netSavings(gLo, extra), c.paybackDisplayCapYears)
        },
        co2: { low: Energy.co2Kg(lo, input.carrier, CFG.co2), high: Energy.co2Kg(hi, input.carrier, CFG.co2) }
      };
    }
    var modelHint = o.modelActive && !individual ? modelReasonHint(energy.reason) : null;

    // Amortisations-Schwelle (immer, je Anlage)
    var thresholds = c.paybackHorizonsYears.map(function (y) {
      var t = Commercial.threshold(inv.total, y, extra, price);
      if (t && input.heatingCostsEur && !multiUnit) t.shareOfHeatingCosts = t.requiredGross / input.heatingCostsEur;
      if (t) t.isTarget = (c.targetPaybackYears || []).indexOf(y) !== -1;
      return t;
    }).filter(Boolean);

    // Gekennzeichnete Rechenbeispiele (je Anlage)
    var scenarios = Energy.scenarios(CFG.energy).map(function (s) {
      var gross = Commercial.grossSavings(s.savedFinalEnergyKWh, price);
      var net = Commercial.netSavings(gross, extra);
      return {
        id: s.id, label: s.label, savedFinalEnergyKWh: s.savedFinalEnergyKWh,
        gross: gross, net: net,
        payback: Commercial.staticPayback(inv.total, net, c.paybackDisplayCapYears),
        co2: Energy.co2Kg(s.savedFinalEnergyKWh, input.carrier, CFG.co2)
      };
    });

    return {
      configVersion: CFG.version,
      input: input,
      price: price,
      priceUsedDefault: priceInfo.usedDefault,
      priceError: priceInfo.error,
      investment: inv,
      annualExtraCosts: extra,
      building: building,
      energy: energy,
      individual: individual,
      thresholds: thresholds,
      scenarios: scenarios,
      references: Energy.referenceCases(CFG.energy),
      multiUnit: multiUnit,
      units: units,
      beneficiaries: beneficiaries(input),
      modelActive: o.modelActive === true,
      // Mehranlagen-Hinweis entfällt bei Modell V2 (Schächte einzeln modelliert, Erläuterung im Ergebnis)
      hints: hints(input, multiUnit && !(individual && individual.kind === 'v2'), priceInfo).concat(modelHint ? [modelHint] : []),
      furtherOptions: furtherOptions(input)
    };
  }

  /** Wirtschaftlichkeit aus Modell V2: Einsparung je Schacht, Amortisation aus Investition und Betreuung aller Anlagen gegen die Gesamteinsparung. */
  /**
   * Individuelles Ergebnis für EINEN repräsentativen Aufzug (Werte unter „total“ = je Aufzug).
   * Wirtschaftlichkeit immer je Aufzug (Investition und Betreuung einer Anlage).
   * Bei mehreren weitgehend baugleichen Aufzügen mit angenommenen getrennten Schächten
   * zusätzlich eine gekennzeichnete energetische Hochrechnung – ohne Gesamtinvestition
   * und ohne Gesamtamortisation.
   */
  function v2Individual(d, input, inv, extra, price, c) {
    var ps = d.savedFinalEnergyKWh; // je Schacht, null wenn Heizsystem nicht bewertbar
    var n = isNum(input.elevators) ? input.elevators : 1;
    var res = {
      kind: 'v2', details: d, basis: 'per_elevator', elevators: n, units: 1,
      usefulHeat: { perShaft: d.savedUsefulHeatKWh, total: d.savedUsefulHeatKWh },
      finalEnergy: null, gross: null, net: null, payback: null, co2: null, projection: null
    };
    if (ps) {
      res.finalEnergy = { perShaft: ps, total: ps };
      var g = { low: Commercial.grossSavings(ps.low, price), base: Commercial.grossSavings(ps.base, price), high: Commercial.grossSavings(ps.high, price) };
      var nt = { low: Commercial.netSavings(g.low, extra), base: Commercial.netSavings(g.base, extra), high: Commercial.netSavings(g.high, extra) };
      res.gross = { perShaft: g, total: g };
      res.net = { perShaft: nt, total: nt };
      res.investmentTotal = inv.total;
      res.payback = {
        best: Commercial.staticPayback(inv.total, nt.high, c.paybackDisplayCapYears),
        base: Commercial.staticPayback(inv.total, nt.base, c.paybackDisplayCapYears),
        worst: Commercial.staticPayback(inv.total, nt.low, c.paybackDisplayCapYears)
      };
      var lo = Energy.co2Kg(ps.low, input.carrier, CFG.co2), hi = Energy.co2Kg(ps.high, input.carrier, CFG.co2);
      res.co2 = lo.available ? { low: lo, high: hi } : null;
    }
    if (n > 1 && input.identical === 'ja') {
      res.projection = {
        elevators: n, assumption: 'weitgehend baugleiche Aufzüge mit getrennten Schächten',
        usefulHeat: scale(d.savedUsefulHeatKWh, n),
        finalEnergy: ps ? scale(ps, n) : null,
        gross: res.gross ? scale(res.gross.total, n) : null
      };
    }
    return res;
  }
  function scale(o, k) { return { low: o.low * k, base: o.base * k, high: o.high * k }; }

  function modelReasonHint(reason) {
    switch (reason) {
      case 'floors_unknown': return 'Für eine gebäudebezogene Abschätzung benötigen wir die Anzahl der Geschosse. Ohne diese Angabe zeigen wir die allgemeine Wirtschaftlichkeitsbetrachtung.';
      case 'door_gap_not_validated': return 'Für Aufzüge mit mehr als 1.000 kg Tragfähigkeit ist der Modellansatz noch nicht validiert. Das Potenzial ermitteln wir in diesem Fall individuell.';
      case 'existing_closable': return 'Da bereits eine verschließbare Schachtentrauchung vorhanden ist, setzen wir keine erneute vollständige Einsparung an. Sinnvoll ist zunächst eine Prüfung von Funktion und Steuerung.';
      default: return null;
    }
  }

  function beneficiaries(input) {
    var out = [];
    if (input.usage === 'eigen' || input.usage === 'gemischt') {
      out.push('Selbst genutzte Flächen: Sie tragen die Energiekosten selbst. Geringere Wärmeverluste über den Aufzugsschacht wirken sich unmittelbar auf Ihre Heizkosten aus.');
    }
    if (input.usage === 'vermietung' || input.usage === 'gemischt') {
      out.push('Vermietete Flächen: Heizkosten tragen häufig die Mieter über die Betriebskostenabrechnung. Sie profitieren dann direkt. Für Eigentümer können ESG-Ziele, Vermietbarkeit und die Gestaltung der Mietverträge relevant sein. Das bewerten wir im Beratungsgespräch.');
    }
    if (input.buildingType === 'buero' || input.buildingType === 'handel') {
      out.push('Gewerbeflächen: Wer Kosten und Nutzen trägt, hängt vom Mietvertrag ab, etwa bei Double-Net-, Triple-Net- oder Green-Lease-Regelungen.');
    }
    if (input.buildingType === 'wohnen') {
      out.push('Wohnungseigentum: In einer Eigentümergemeinschaft ist für die Nachrüstung in der Regel ein Beschluss der Eigentümerversammlung erforderlich. Wir unterstützen bei der Vorbereitung.');
    }
    if (input.buildingType === 'hotel' || input.buildingType === 'klinik') {
      out.push('Betrieb rund um die Uhr: Bei Hotels und Kliniken zählt eine Montage mit wenig Beeinträchtigung des laufenden Betriebs. Den Ablauf stimmen wir vorab mit Ihnen ab.');
    }
    if (!out.length) out.push('Eigentümer, Nutzer und Verwaltung können profitieren. Wer welchen Vorteil hat, klären wir gemeinsam anhand Ihrer Nutzung und Verträge.');
    return out;
  }

  function hints(input, multiUnit, priceInfo) {
    var out = [];
    if (multiUnit) {
      out.push('Sie haben mehrere Aufzüge angegeben. Investition und Einsparung lassen sich nicht pauschal mit der Anzahl multiplizieren. Alle Werte unten gelten je Anlage; für Ihr Objekt erstellen wir eine individuelle Kalkulation.');
    }
    if (input.floors !== null && input.floors <= 2) {
      out.push('Bei niedrigen Gebäuden ist der Kamineffekt im Aufzugsschacht geringer. Ob sich die Maßnahme lohnt, sollte besonders sorgfältig geprüft werden.');
    }
    if (input.ventilation === 'ja') {
      out.push('Eine verschließbare Schachtentrauchung ist bereits vorhanden. Sinnvoll kann dann vor allem eine Prüfung von Funktion, Steuerung, Wartungszustand und digitaler Überwachung sein.');
    }
    if (priceInfo.error) {
      out.push('Der eingegebene Energiepreis liegt außerhalb des plausiblen Bereichs. Wir rechnen daher mit dem Beispielpreis von ' + fmt(CFG.commercial.defaultEnergyPriceEurPerKWh, 2) + ' €/kWh.');
    }
    return out;
  }

  function furtherOptions(input) {
    var out = [
      { title: 'ELEVATOR HUB®', text: 'Alle Aufzugsdaten, Prüfberichte und Mängel im digitalen Cockpit.', href: '/laufende-betreuung/elevator-hub/' },
      { title: 'ELEVATOR LIVE', text: 'Status und Betriebsbereitschaft digital überwachen.', href: '/laufende-betreuung/iot-monitoring/' },
      { title: 'Vertragscheck', text: 'Kostenlose Prüfung Ihres Aufzugswartungsvertrags.', href: '/einzelleistungen/vertragscheck/' }
    ];
    if (input.ventilation === 'ja') {
      out.unshift({ title: 'Wartung von Schachtentrauchungsklappen', text: 'Bedarfsorientierte Wartung vorhandener Klappen.', href: '/laufende-betreuung/wartung-klappen/' });
    }
    return out;
  }

  // ──────────────────────────────────────────────────────────────
  // Übergabetext für Formular und interne Anfrage-E-Mail
  // ──────────────────────────────────────────────────────────────
  function m2(n) { return isNum(n) ? fmt(n, 3) + ' m²' : 'nicht ableitbar'; }
  function srcLabel(src) { return src === 'customer' ? 'Kundenangabe' : src === 'derived' ? 'abgeleitet' : 'Modellannahme'; }

  var ENTRY_LABELS = { hero: 'Schnellstart unter dem Hero', calculator: 'Rechner im Abschnitt Quick Check' };

  function summaryLines(r, entryPoint) {
    var i = r.input, c = CFG.commercial, bd = r.building;
    var ka = 'keine Angabe';
    var carrier = i.carrier ? CFG.co2.carriers[i.carrier].label : ka;
    var lines = [
      'Quelle: SMART FLAP Quick Check (Konfiguration ' + r.configVersion + ')',
      'Einstieg: ' + (ENTRY_LABELS[entryPoint] || 'nicht erfasst'),
      '',
      '[A] KUNDENANGABEN',
      'Gebäudetyp: ' + (labelOf(BUILDING_TYPES, i.buildingType) || ka),
      'Geschosse: ' + (i.floors !== null ? i.floors : ka),
      'Aufzüge: ' + (i.elevators !== null ? i.elevators : ka),
      'Aufzüge baugleich / gleiche Geschosse: ' + (i.elevators > 1 ? (labelOf(IDENTICAL, i.identical) || ka) : 'entfällt (ein Aufzug)'),
      'Haltestellen (repräsentativer Aufzug): ' + (i.stops !== null ? i.stops + ' (Kundenangabe)' : i.floors !== null ? i.floors + ' (aus Geschossen abgeleitet)' : ka),
      'PLZ: ' + (i.postcode || ka),
      'Nutzung: ' + (labelOf(USAGES, i.usage) || ka),
      'Tragfähigkeit: ' + (labelOf(CAPACITIES, i.capacity) || 'nicht bekannt'),
      'Verschließbare Schachtentrauchung vorhanden: ' + (labelOf(VENTILATION, i.ventilation) || ka),
      'Zugänge zu den Aufzügen: ' + (labelOf(ACCESS, i.access) || ka),
      'Jährliche Energiekosten: ' + (i.heatingCostsEur ? eur(i.heatingCostsEur) : ka),
      'Energieträger: ' + carrier,
      'Energiepreis: ' + (r.priceUsedDefault ? ka : fmt(r.price, 2) + ' €/kWh'),
      '',
      '[B] MODELLANNAHMEN (automatisch abgeleitet, vorläufig, nicht validiert)'
    ];
    if (bd.capacity) lines.push('Tragfähigkeit für Modell: ' + bd.capacity.label + ' (' + srcLabel(bd.capacity.source) + ')');
    if (bd.shaft) {
      lines.push('Anzahl Schächte: ' + bd.shaft.count + ' (' + (bd.shaft.countSource === 'derived' ? 'Annahme: Schächte = Aufzüge' : 'Annahme: 1, Anzahl Aufzüge unbekannt') + ')');
      lines.push('Referenz-Schachtmaß: ' + fmt(bd.shaft.widthM, 2) + ' × ' + fmt(bd.shaft.depthM, 2) + ' m, Grundfläche ' + m2(bd.shaft.areaM2));
    }
    lines.push('Freier Mindestöffnungsquerschnitt je Schacht: ' + m2(bd.minOpeningPerShaftM2) + ' (2,5 % der Grundfläche, mindestens 0,10 m², § 39 Abs. 3 MBO)');
    lines.push('Mindestöffnungsquerschnitt gesamt: ' + m2(bd.minOpeningTotalM2));
    if (bd.profile) {
      lines.push('Geschosshöhe: ' + fmt(bd.profile.floorHeightM, 2) + ' m (' + bd.profile.label + ', ' + srcLabel(bd.profile.source) + ')');
      lines.push('Modell-Innentemperatur Gebäudetyp: ' + fmt(bd.profile.indoorTempC, 1) + ' °C (' + bd.profile.tempSource + ')');
      var tmp = Energy.indoorTemperatures(i.access, bd.profile, CFG.building);
      lines.push('Innentemperatur im Modell: ' + (tmp.low === tmp.high ? fmt(tmp.low, 1) + ' °C' : fmt(tmp.low, 1) + ' bis ' + fmt(tmp.high, 1) + ' °C')
        + ' (' + (tmp.mode === 'unheated' ? 'unbeheiztes Treppenhaus, ' + CFG.building.access.unheatedTempSource
          : tmp.mode === 'profile' ? 'beheizte Zugänge, Wert des Gebäudetyps' : 'Zugänge nicht bekannt: Spanne') + ')');
    }
    lines.push('Gebäudehöhe rechnerisch: ' + (isNum(bd.buildingHeightM) ? fmt(bd.buildingHeightM, 1) + ' m (Geschosse × Geschosshöhe, ohne Schachtkopf/-grube)' : 'nicht ableitbar'));
    lines.push('Haltestellen: ' + (bd.stopsAssumed !== null ? bd.stopsAssumed + ' (Annahme: = Geschosse, nicht geprüft)' : 'nicht ableitbar'));
    lines.push('Türspaltfläche gesamt: ' + (bd.doorGapStatus === 'model' ? m2(bd.doorGapTotalM2) + ' (ifeu-Modellansatz)' : bd.doorGapStatus === 'not_validated' ? 'nicht validiert (> 1.000 kg)' : 'nicht ableitbar'));
    lines.push('Energiepreis für Berechnung: ' + fmt(r.price, 2) + ' €/kWh' + (r.priceUsedDefault ? ' (Beispielwert)' : ' (Kundenangabe)'));
    lines.push('Energiemodell: ' + (r.energy.available ? (CFG.energy.modelReleased ? 'freigegeben' : 'aktiv in der Preview, nicht fachlich freigegeben') + ' (' + r.energy.modelId + ')' : 'nicht freigegeben, keine objektbezogene Prognose ausgegeben'));
    lines.push('Vorläufige Rechenannahmen je Anlage (netto): Installation ab ' + eur(r.investment.installation)
      + ', Machbarkeitsstudie ' + eur(r.investment.study)
      + (r.investment.studyCredit ? ' (wird bei Installationsauftrag angerechnet)' : '')
      + ', Gesamtinvestition ' + eur(r.investment.total)
      + ', Betreuung ' + eur(c.annualServiceNet) + '/Jahr (vorläufig, nicht bestätigt)'
      + ', Wartungseinsparung ' + eur(c.annualMaintenanceSavingsNet) + '/Jahr');
    r.thresholds.forEach(function (t) {
      lines.push('Schwelle Amortisation ' + t.years + ' Jahre' + (t.isTarget ? ' (Zielszenario)' : '') + ': Bruttoeinsparung ' + eur(t.requiredGross)
        + '/Jahr, entspricht ca. ' + kwh(t.requiredFinalEnergyKWh) + ' Endenergie/Jahr');
    });
    if (r.multiUnit && !(r.individual && r.individual.kind === 'v2')) lines.push('Hinweis: mehrere Anlagen, Werte je Anlage, keine Hochrechnung');
    if (r.individual && r.individual.kind === 'v2') {
      var ind = r.individual, d = ind.details;
      lines.push('', '[C] MODELLERGEBNIS (ifeu-Modellansatz ' + d.modelVersion + ', Preview, nicht fachlich freigegeben)');
      lines.push('Klimadaten: ' + d.climate.label + (d.climate.fallback ? ' (Ersatz, keine regionalen Daten)' : d.climate.region ? ' (' + d.climate.region.label + ', ' + fmt(d.climate.region.km, 1) + ' km)' : ''));
      lines.push('Parameter je Schacht: freier Querschnitt A2 ' + m2(d.params.A2) + ', A1 ' + m2(d.params.A1) + ', H ' + fmt(d.params.H, 1) + ' m, Restleckage ' + fmt(d.params.residualLeakageShare * 100) + ' %');
      lines.push('Durchflussbeiwert Cd (Varianten): ' + d.params.cdVariants.map(function (v) { return v.label + ' ' + fmt(v.cd, 2); }).join(', '));
      ['low', 'base', 'high'].forEach(function (k) {
        var p = d.range[k];
        lines.push('Kundenspanne ' + { low: 'unten', base: 'gebäudetypisch', high: 'oben' }[k] + ' je Schacht: Cd ' + fmt(p.cd, 2) + ', ' + fmt(p.closedShare * 100) + ' % geschlossen, '
          + fmt(p.indoorTempC, 1) + ' °C → Nutzwärme ' + kwh(p.usefulSavedKWh) + (p.finalSavedKWh === null ? '' : ', Endenergie ' + kwh(p.finalSavedKWh)));
      });
      d.matrix.forEach(function (row) {
        lines.push('Wärmeverlust offen je Schacht, ' + row.cdLabel + ' (Cd ' + fmt(row.cd, 2) + '), ' + fmt(row.indoorTempC, 1) + ' °C: ' + kwh(row.lossOpenKWh) + ' Nutzwärme/Jahr');
      });
      lines.push('Heizsystem: ' + (d.heating ? d.heating.label + (d.finalEnergyAvailable ? ', Nutzungsgrad ' + fmt(d.heating.efficiency * 100) + ' %' : ', kein Nutzungsgrad angesetzt') : 'keine Angabe'));
      if (ind.gross) {
        lines.push('Heizkostenersparnis je Aufzug: ' + eur(ind.gross.total.low) + ' – ' + eur(ind.gross.total.high) + '/Jahr');
        lines.push('Nettoeinsparung nach Betreuung je Aufzug: ' + eur(ind.net.total.low) + ' – ' + eur(ind.net.total.high) + '/Jahr (gebäudetypisch ' + eur(ind.net.total.base) + ')');
        if (ind.co2 && ind.co2.low.available) lines.push('CO₂-Einsparpotenzial: ' + fmt(ind.co2.low.kg / 1000, 1) + ' – ' + fmt(ind.co2.high.kg / 1000, 1) + ' t/Jahr (' + ind.co2.low.carrierLabel + ', ' + fmt(ind.co2.low.gPerKWh) + ' g/kWh, ' + ind.co2.low.source + ')');
        lines.push('Amortisation je Anlage: ' + years(ind.payback.best) + ' bis ' + years(ind.payback.worst) + ' (gebäudetypisch: ' + years(ind.payback.base) + '; repräsentativer Aufzug)');
        lines.push('Hinweis: Spanne = modellbasierte Orientierung, kein statistisches Konfidenzintervall');
      }
      if (ind.elevators > 1) {
        lines.push('Bezug: Ergebnis je repräsentativem Aufzug; Immobilie mit ' + ind.elevators + ' Aufzügen');
        if (ind.projection && ind.projection.finalEnergy) lines.push('Energetische Hochrechnung gesamte Immobilie (' + ind.projection.elevators + ' baugleiche Aufzüge, getrennte Schächte angenommen): Endenergie ' + kwh(ind.projection.finalEnergy.low) + ' – ' + kwh(ind.projection.finalEnergy.high) + '/Jahr'
          + (ind.projection.gross ? ', Heizkosten ' + eur(ind.projection.gross.low) + ' – ' + eur(ind.projection.gross.high) + '/Jahr' : '') + '; keine Gesamtinvestition/-amortisation');
        else lines.push('Keine Hochrechnung auf alle Aufzüge (Aufzüge ' + (i.identical === 'nein' ? 'unterschiedlich' : 'Baugleichheit nicht bekannt') + ')');
        lines.push('Mehrere Anlagen: Wirtschaftlichkeit der gesamten Immobilie, Projektkosten und gemeinsame Schächte individuell in der Projektberatung klären');
      }
    }
    return lines;
  }

  root.ElevonIQSmartFlapCheck = {
    QUESTIONS: QUESTIONS,
    VENTILATION: VENTILATION,
    ACCESS: ACCESS,
    IDENTICAL: IDENTICAL,
    CTA_MULTI: CTA_MULTI,
    MULTI_NOTE: MULTI_NOTE,
    CAPACITIES: CAPACITIES,
    parseIntInRange: parseIntInRange,
    parseDecimal: parseDecimal,
    validatePostcode: validatePostcode,
    normalizeInput: normalizeInput,
    compute: compute,
    summaryLines: summaryLines,
    format: { eur: eur, kwh: kwh, years: years, num: fmt }
  };

  if (typeof document === 'undefined') return;

  // ──────────────────────────────────────────────────────────────
  // Tracking — nur mit Analytics-Consent, keine personenbezogenen Daten
  // ──────────────────────────────────────────────────────────────
  function track(name, params) {
    try {
      if (!root.elevoniqConsent || !root.elevoniqConsent.hasAnalytics()) return;
      root.dataLayer = root.dataLayer || [];
      (function () { root.dataLayer.push(arguments); })('event', name, params || {});
    } catch (e) { /* ignorieren */ }
  }
  function elevatorClass(n) { return n === null ? 'k_a' : n === 1 ? '1' : n <= 5 ? '2_5' : '6_plus'; }
  function trackParams(i, entryPoint) {
    return { gebaeudetyp: i.buildingType || 'k_a', nutzung: i.usage || 'k_a', aufzuege: elevatorClass(i.elevators), entry_point: entryPoint || 'calculator' };
  }

  // ──────────────────────────────────────────────────────────────
  // UI
  // ──────────────────────────────────────────────────────────────
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k) || attrs[k] === null || attrs[k] === undefined) continue;
        if (k === 'text') n.textContent = attrs[k];
        else if (k === 'className') n.className = attrs[k];
        else n.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  function reducedMotion() {
    return root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  var uid = 0;
  function nextId(p) { uid += 1; return 'sf-' + p + '-' + uid; }

  function init(section) {
    var MODEL_ACTIVE = Energy.modelActiveForHost(root.location && root.location.hostname, CFG.energy);
    var startBtn = section.querySelector('.js-sf-check-start');
    var intro = section.querySelector('.js-sf-check-intro');
    var panel = section.querySelector('.js-sf-check-panel');
    if (!startBtn || !panel) return;

    var answers = {};
    var history = [];

    // Regionale Klimadaten (bundesweit) nur bei aktiver Abschätzung und erst beim Start des
    // Checks nachladen – nicht bei jedem Seitenaufruf. Bei Fehler/Zeitüberschreitung: gekennzeichneter EU-Ersatz.
    var climateReady = null;
    function loadRegionalClimate() {
      if (climateReady) return climateReady;
      climateReady = new Promise(function (resolve) {
        var store = root.ElevonIQSmartFlapClimate;
        var cc = CFG.climate || {};
        if ((store && store.regionalLoaded) || !cc.regionalScript) { resolve(true); return; }
        var done = false;
        function fin(ok) { if (!done) { done = true; resolve(ok); } }
        var s = document.createElement('script');
        s.src = cc.regionalScript;
        s.async = true;
        s.onload = function () { fin(true); };
        s.onerror = function () { fin(false); };
        setTimeout(function () { fin(false); }, cc.regionalLoadTimeoutMs || 4000);
        document.head.appendChild(s);
      });
      return climateReady;
    }
    var lastResult = null;
    var completedTracked = false;
    var startTracked = false;     // smart_flap_check_start höchstens einmal je Seitenaufruf
    var entryPoint = null;        // 'hero' | 'calculator' (Einstieg, der den Check gestartet hat)

    function show(node, focusSel) {
      panel.innerHTML = '';
      panel.appendChild(node);
      if (!reducedMotion()) {
        node.classList.add('sf-check__step--enter');
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { node.classList.remove('sf-check__step--enter'); });
        });
      }
      var f = focusSel && panel.querySelector(focusSel);
      if (f) f.focus({ preventScroll: true });
      // Nur korrigieren, wenn der Anfang des Rechners nach dem Wechsel nicht mehr
      // sichtbar ist (z. B. vom langen Ergebnis zurück zu einer Frage). Sonst bleibt
      // die Seite ruhig stehen. Sprung ohne Animation, damit sich nichts "bewegt".
      var offset = navOffset();
      var top = panel.getBoundingClientRect().top;
      if (top < offset) root.scrollTo(0, root.pageYOffset + top - offset);
    }

    function navOffset() {
      var nav = document.querySelector('.site-nav');
      var h = nav && root.getComputedStyle(nav).position !== 'static' ? nav.getBoundingClientRect().height : 0;
      return h + 16;
    }

    function progress(label, pct) {
      return el('div', { className: 'sf-check__progress' }, [
        el('p', { className: 'sf-check__progress-text', text: label }),
        el('div', {
          className: 'sf-check__progress-bar', role: 'progressbar',
          'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct),
          'aria-label': 'Fortschritt des Quick Checks'
        }, [el('span', { className: 'sf-check__progress-fill', style: 'width:' + pct + '%' })])
      ]);
    }

    function backButton() {
      if (!history.length) return null;
      var b = el('button', { type: 'button', className: 'sf-check__back', text: '← Zurück' });
      b.addEventListener('click', goBack);
      return b;
    }

    // Schritt: Einstiegsfrage i (0–4)
    function renderQuestion(i) {
      var q = QUESTIONS[i];
      var headingId = nextId('q');
      var pct = Math.round((i / (QUESTIONS.length + 1)) * 100);
      var body;

      if (q.type === 'choice') {
        body = el('div', { className: 'sf-check__options sf-check__options--grid', role: 'group', 'aria-labelledby': headingId });
        q.options.forEach(function (o) {
          var sel = answers[q.key] === o.value;
          var b = el('button', {
            type: 'button', className: 'sf-check__option' + (sel ? ' is-selected' : ''),
            'aria-pressed': sel ? 'true' : 'false', 'data-value': o.value
          }, [
            el('span', { className: 'sf-check__option-marker', 'aria-hidden': 'true', text: sel ? '✓' : '' }),
            el('span', { text: o.label })
          ]);
          b.addEventListener('click', function () {
            answers[q.key] = o.value;
            history.push(i);
            next(i);
          });
          body.appendChild(b);
        });
      } else {
        var inputId = nextId('in'), errId = nextId('err');
        var val = answers[q.key];
        var input = el('input', {
          className: 'sf-check__input', id: inputId, type: 'text',
          inputmode: 'numeric', autocomplete: q.type === 'postcode' ? 'postal-code' : 'off',
          maxlength: q.type === 'postcode' ? '5' : '4',
          placeholder: q.placeholder, 'aria-describedby': errId,
          value: val !== undefined && val !== null ? String(val) : null
        });
        var err = el('p', { className: 'sf-check__error', id: errId, hidden: 'hidden' });
        var form = el('form', { className: 'sf-check__field', novalidate: 'novalidate' }, [
          el('label', { className: 'sf-check__label', 'for': inputId, text: q.unit ? 'Anzahl ' + q.unit : 'Postleitzahl' }),
          el('div', { className: 'sf-check__field-row' }, [
            input,
            el('button', { type: 'submit', className: 'btn-primary sf-check__next', text: 'Weiter' })
          ]),
          err
        ]);
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var res = q.type === 'postcode' ? validatePostcode(input.value) : parseIntInRange(input.value, q.min, q.max);
          if (res.error) {
            err.textContent = res.error; err.hidden = false; err.setAttribute('role', 'alert');
            input.setAttribute('aria-invalid', 'true'); input.focus();
            return;
          }
          if (res.value === null) {
            err.textContent = 'Bitte geben Sie einen Wert ein oder wählen Sie „Überspringen“.';
            err.hidden = false; err.setAttribute('role', 'alert'); input.focus();
            return;
          }
          answers[q.key] = res.value;
          history.push(i);
          next(i);
        });
        input.addEventListener('input', function () {
          if (input.getAttribute('aria-invalid')) { input.removeAttribute('aria-invalid'); err.hidden = true; }
        });
        var skip = el('button', { type: 'button', className: 'sf-check__skip', text: q.type === 'postcode' ? 'Überspringen' : 'Weiß ich nicht, überspringen' });
        skip.addEventListener('click', function () {
          answers[q.key] = null;
          history.push(i);
          next(i);
        });
        body = el('div', null, [form, skip]);
      }

      show(el('div', { className: 'sf-check__step' }, [
        progress('Frage ' + (i + 1) + ' von ' + QUESTIONS.length, pct),
        el('h3', { className: 'sf-check__question', id: headingId, tabindex: '-1', text: q.text }),
        q.hint ? el('p', { className: 'sf-check__hint', text: q.hint }) : null,
        body,
        el('div', { className: 'sf-check__nav' }, [backButton()])
      ]), q.type === 'choice' ? '.sf-check__question' : '.sf-check__input');
    }

    function next(i) {
      if (i + 1 < QUESTIONS.length) renderQuestion(i + 1);
      else renderOptional();
    }

    // Schritt: optionale Angaben
    function renderOptional() {
      var headingId = nextId('q');
      var fields = [];
      function textField(key, label, hint, opts) {
        var id = nextId('opt'), errId = nextId('err');
        var v = answers[key];
        var input = el('input', {
          className: 'sf-check__input', id: id, type: 'text', inputmode: opts.inputmode || 'decimal',
          placeholder: opts.placeholder || '', 'aria-describedby': errId + (hint ? ' ' + errId + '-h' : ''),
          value: v !== undefined && v !== null ? String(v).replace('.', ',') : null
        });
        var err = el('p', { className: 'sf-check__error', id: errId, hidden: 'hidden' });
        fields.push({ key: key, input: input, err: err, parse: opts.parse });
        return el('div', { className: 'sf-check__opt' }, [
          el('label', { className: 'sf-check__label', 'for': id, text: label, title: label }),
          input,
          hint ? el('p', { className: 'sf-check__opt-hint', id: errId + '-h', text: hint }) : null,
          err
        ]);
      }
      function selectField(key, label, options, emptyLabel) {
        var id = nextId('opt');
        var sel = el('select', { className: 'sf-check__select', id: id, name: key });
        sel.appendChild(el('option', { value: '', text: emptyLabel || 'Keine Angabe' }));
        options.forEach(function (o) {
          var opt = el('option', { value: o.value, text: o.label });
          if (answers[key] === o.value) opt.selected = true;
          sel.appendChild(opt);
        });
        fields.push({ key: key, input: sel, select: true });
        return el('div', { className: 'sf-check__opt' }, [el('label', { className: 'sf-check__label', 'for': id, text: label, title: label }), sel]);
      }
      var carriers = Object.keys(CFG.co2.carriers).map(function (k) { return { value: k, label: CFG.co2.carriers[k].label }; });
      var c = CFG.commercial, L = CFG.limits;

      var grid = el('div', { className: 'sf-check__opt-grid' }, [
        textField('heatingCostsEur', 'Energiekosten pro Jahr (€)', null,
          { placeholder: 'z. B. 40.000', parse: function (v) { return parseDecimal(v, 1, L.heatingCostsMaxEur); } }),
        textField('energyPrice', 'Energiepreis (€/kWh)', 'Leer lassen für Beispielwert ' + fmt(c.defaultEnergyPriceEurPerKWh, 2) + ' €/kWh.',
          { placeholder: fmt(c.defaultEnergyPriceEurPerKWh, 2), parse: function (v) { return parseDecimal(v, c.energyPriceMinEurPerKWh, c.energyPriceMaxEurPerKWh); } }),
        selectField('carrier', 'Energieträger', carriers),
        selectField('capacity', 'Tragfähigkeit', CAPACITIES, 'Nicht bekannt'),
        selectField('ventilation', 'Verschließbare Entrauchung vorhanden?', VENTILATION),
        selectField('access', 'Wo befinden sich die Zugänge zu Ihren Aufzügen?', ACCESS),
        textField('stops', 'Haltestellen des Aufzugs', 'Leer lassen: gleich der Geschossanzahl (' + (answers.floors || '–') + ').',
          { inputmode: 'numeric', placeholder: answers.floors ? String(answers.floors) : '', parse: function (v) { return parseIntInRange(v, L.stopsMin, L.stopsMax); } }),
        answers.elevators > 1 ? selectField('identical', 'Sind Ihre Aufzüge in etwa baugleich und bedienen sie dieselben Geschosse?', IDENTICAL) : null
      ]);

      var form = el('form', { className: 'sf-check__optional', novalidate: 'novalidate' }, [
        grid,
        el('div', { className: 'sf-check__actions' }, [
          el('button', { type: 'submit', className: 'btn-primary', text: 'Ergebnis anzeigen' })
        ])
      ]);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var firstBad = null;
        fields.forEach(function (f) {
          if (f.select) { answers[f.key] = f.input.value || null; return; }
          var res = f.parse(f.input.value);
          if (res.error) {
            f.err.textContent = res.error; f.err.hidden = false;
            f.input.setAttribute('aria-invalid', 'true');
            if (!firstBad) firstBad = f.input;
          } else {
            f.err.hidden = true; f.input.removeAttribute('aria-invalid');
            answers[f.key] = res.value;
          }
        });
        if (firstBad) { firstBad.focus(); return; }
        history.push('optional');
        renderResult();
      });
      var skip = el('button', { type: 'button', className: 'sf-check__skip', text: 'Ohne weitere Angaben zum Ergebnis' });
      skip.addEventListener('click', function () {
        history.push('optional');
        renderResult();
      });

      show(el('div', { className: 'sf-check__step' }, [
        progress('Optionale Angaben', Math.round((QUESTIONS.length / (QUESTIONS.length + 1)) * 100)),
        el('h3', { className: 'sf-check__question', id: headingId, tabindex: '-1', text: 'Möchten Sie weitere Angaben machen?' }),
        el('p', { className: 'sf-check__hint', text: 'Alle Felder sind freiwillig. Unbekannte Angaben einfach leer lassen.' }),
        form, skip,
        el('div', { className: 'sf-check__nav' }, [backButton()])
      ]), '.sf-check__question');
    }

    // Ergebnis (bewusst einfach: Schwelle, Rechenbeispiele, Gesprächsangebot)
    function renderResult() {
      if (!MODEL_ACTIVE) { renderResultNow(); return; }
      loadRegionalClimate().then(renderResultNow);
    }
    function renderResultNow() {
      var r = compute(answers, { modelActive: MODEL_ACTIVE });
      lastResult = r;
      var isV2 = !!(r.individual && r.individual.kind === 'v2');
      if (!completedTracked) {
        track('smart_flap_check_complete', trackParams(r.input, entryPoint));
        completedTracked = true;
      }

      var calc = el('div', { className: 'sf-check__calc', 'aria-live': 'polite' });
      function fillCalc(res) { calc.innerHTML = ''; calc.appendChild(calcBlock(res)); }
      fillCalc(r);

      var cta = el('button', { type: 'button', className: 'btn-primary sf-check__cta', text: ctaText(r.input) });
      cta.addEventListener('click', function () {
        track('smart_flap_result_cta_click', trackParams(lastResult.input, entryPoint));
        handOver(lastResult);
      });

      // Rechenannahmen inkl. änderbarem Energiepreis (eingeklappt)
      var priceId = nextId('price');
      var priceInput = el('input', {
        className: 'sf-check__input sf-check__input--price', id: priceId, type: 'text', inputmode: 'decimal',
        value: fmt(r.price, 2)
      });
      var priceErr = el('p', { className: 'sf-check__error', hidden: 'hidden', text: 'Bitte einen Wert zwischen '
        + fmt(CFG.commercial.energyPriceMinEurPerKWh, 2) + ' und ' + fmt(CFG.commercial.energyPriceMaxEurPerKWh, 2) + ' €/kWh eingeben.' });
      var assumptions = el('div');
      function fillAssumptions(res) { assumptions.innerHTML = ''; assumptions.appendChild(assumptionList(res)); }
      fillAssumptions(r);
      priceInput.addEventListener('change', function () {
        var p = parseDecimal(priceInput.value, CFG.commercial.energyPriceMinEurPerKWh, CFG.commercial.energyPriceMaxEurPerKWh);
        if (p.error || p.value === null) { priceInput.setAttribute('aria-invalid', 'true'); priceErr.hidden = false; return; }
        priceInput.removeAttribute('aria-invalid'); priceErr.hidden = true;
        answers.energyPrice = p.value;
        lastResult = compute(answers, { modelActive: MODEL_ACTIVE });
        fillCalc(lastResult);
        fillAssumptions(lastResult);
        if (v2Wrap) { v2Wrap.innerHTML = ''; v2Wrap.appendChild(v2Block(lastResult)); }
        if (v2Model) { v2Model.innerHTML = ''; v2Model.appendChild(v2ModelDetails(lastResult)); }
      });
      var v2Wrap = isV2 ? el('div', { className: 'sf-check__v2', 'aria-live': 'polite' }, [v2Block(r)]) : null;
      var v2Model = isV2 ? el('div', null, [v2ModelDetails(r)]) : null;
      var details = el('details', { className: 'sf-check__assumptions' }, [
        el('summary', { text: isV2 ? 'Berechnungsgrundlagen und Details' : 'So rechnen wir – vorläufige Rechenannahmen' }),
        el('div', { className: 'sf-check__price-row' }, [
          el('label', { className: 'sf-check__label', 'for': priceId, text: 'Energiepreis (€/kWh) – änderbar' }),
          priceInput, priceErr
        ]),
        v2Model,
        isV2 ? calc : null,
        assumptions
      ]);

      var restart = el('button', { type: 'button', className: 'sf-check__skip', text: 'Check neu starten' });
      restart.addEventListener('click', function () { start(true); });

      show(el('div', { className: 'sf-check__step sf-check__step--result' }, [
        progress('Ergebnis', 100),
        el('p', { className: 'sf-check__result-label', text: 'Ihre Orientierung' }),
        el('h3', { className: 'sf-check__question', tabindex: '-1', text: isV2
          ? 'Das rechnerische Einsparpotenzial Ihrer Immobilie'
          : (r.multiUnit ? 'So rechnet sich SMART FLAP® – Werte je Anlage' : 'So rechnet sich SMART FLAP®') }),
        el('p', { className: 'sf-check__lead', text: isV2
          ? 'Rechnerische Abschätzung nach dem ifeu-Modellansatz mit vorläufigen Annahmen – keine Garantie und keine Zusage.'
          : 'Eine erste Orientierung auf Basis vorläufiger Rechenannahmen – keine Prognose für Ihr Gebäude.' }),
        r.hints.length ? listBox('Hinweise zu Ihren Angaben', r.hints, 'sf-check__box--hint') : null,
        isV2 ? v2Wrap : calc,
        el('div', { className: 'sf-check__cta-box' }, [
          el('p', { className: 'sf-check__cta-title', text: 'Was Ihr Gebäude tatsächlich einsparen kann, klären wir persönlich.' }),
          el('p', { className: 'sf-check__cta-text', text: 'Kostenloses Gespräch, Ihre Angaben aus dem Quick Check übernehmen wir automatisch. Eine Anfrage ist keine Beauftragung.' }),
          cta
        ]),
        details,
        listBox('Wer von der Maßnahme profitieren kann', r.beneficiaries),
        optionsBox(r.furtherOptions),
        el('div', { className: 'sf-check__nav' }, [backButton(), restart])
      ]), '.sf-check__question');
    }

    function calcBlock(r) {
      var wrap = el('div');
      var targets = CFG.commercial.targetPaybackYears || [];

      // Individuelle Abschätzung eines extern gesetzten Modells (eine Anlage); V2 hat eine eigene Ansicht
      if (r.individual && r.individual.kind !== 'v2') {
        var ind = r.individual;
        var rows = [
          ['Eingesparte Endenergie', kwh(ind.savedFinalEnergyKWh.low) + ' bis ' + kwh(ind.savedFinalEnergyKWh.high) + ' pro Jahr'],
          ['Mögliche Heizkostenersparnis', eur(ind.gross.low) + ' bis ' + eur(ind.gross.high) + ' pro Jahr'],
          ['Orientierende Amortisation', years(ind.payback.best) + ' bis ' + years(ind.payback.worst)]
        ];
        if (ind.co2.low.available) rows.push(['CO₂-Einsparpotenzial', fmt(ind.co2.low.kg / 1000, 1) + ' bis ' + fmt(ind.co2.high.kg / 1000, 1) + ' t pro Jahr']);
        wrap.appendChild(el('div', { className: 'sf-check__box' }, [
          el('p', { className: 'sf-check__box-title', text: 'Abschätzung für Ihr Gebäude' }),
          table(['Kennzahl', 'Wert'], rows),
          el('p', { className: 'sf-check__note', text: 'Abschätzung auf Basis Ihrer Angaben, keine Zusage. Das belastbare Ergebnis liefert die Machbarkeitsstudie.' })
        ]));
      }

      // 1. Amortisations-Schwelle
      var share = r.thresholds.some(function (t) { return t.shareOfHeatingCosts; });
      var tHead = ['Rechnet sich in', 'nötige Ersparnis pro Jahr', 'entspricht ca.'];
      if (share) tHead.push('Anteil Ihrer Energiekosten');
      var tRows = r.thresholds.map(function (t) {
        var row = [t.years + ' Jahren' + (t.isTarget ? ' · Zielszenario' : ''), eur(t.requiredGross), kwh(t.requiredFinalEnergyKWh)];
        if (share) row.push(t.shareOfHeatingCosts ? fmt(t.shareOfHeatingCosts * 100, 1) + ' %' : '–');
        return row;
      });
      wrap.appendChild(el('div', { className: 'sf-check__box' }, [
        el('p', { className: 'sf-check__box-title', text: 'Ab welcher Ersparnis rechnet sich die Investition?' }),
        el('p', { text: 'So viel müsste eine Anlage pro Jahr an Heizkosten sparen, damit sich ' + eur(r.investment.total) + ' netto im jeweiligen Zeitraum amortisieren.' }),
        table(tHead, tRows, function (i) { return r.thresholds[i].isTarget; }),
        targets.length ? el('p', { className: 'sf-check__note', text: 'Eine Amortisation in ' + targets.join(' bis ') + ' Jahren ist unser wirtschaftliches Zielszenario, keine Garantie.' }) : null
      ]));

      // 2. Rechenbeispiele
      var anyCo2 = r.scenarios.some(function (s) { return s.co2.available; });
      var sHead = ['Angenommene Einsparung', 'Ersparnis pro Jahr', 'Amortisation'];
      if (anyCo2) sHead.push('CO₂ pro Jahr');
      var sRows = r.scenarios.map(function (s) {
        var row = [kwh(s.savedFinalEnergyKWh), eur(s.gross), years(s.payback)];
        if (anyCo2) row.push(s.co2.available ? 'ca. ' + fmt(s.co2.kg / 1000, 1) + ' t' : '–');
        return row;
      });
      wrap.appendChild(el('div', { className: 'sf-check__box sf-check__box--example' }, [
        el('p', { className: 'sf-check__badge', text: 'Rechenbeispiel – keine Prognose' }),
        el('p', { className: 'sf-check__box-title', text: 'Was wäre, wenn …?' }),
        el('p', { text: 'Frei gewählte Einsparmengen pro Jahr, keine Mess- oder Prognosewerte für Ihr Gebäude.' }),
        table(sHead, sRows)
      ]));

      // 3. Referenzfälle (nur freigegebene)
      if (r.references.length) {
        var ul = el('ul', { className: 'sf-check__list' });
        r.references.forEach(function (ref) {
          ul.appendChild(el('li', null, [el('strong', { text: ref.label + ': ' }), ref.summary + ' (Quelle: ' + ref.source + ')']));
        });
        wrap.appendChild(el('div', { className: 'sf-check__box' }, [
          el('p', { className: 'sf-check__box-title', text: 'Dokumentierte Referenzfälle' }), ul,
          el('p', { className: 'sf-check__note', text: 'Ergebnisse einzelner Objekte sind nicht ohne Prüfung auf andere Gebäude übertragbar.' })
        ]));
      }
      return wrap;
    }

    function assumptionList(r) {
      var c = CFG.commercial;
      var items = [
        'Investition: Installation ab ' + eur(r.investment.installation) + ' netto je Anlage. Die Machbarkeitsstudie (' + eur(r.investment.study)
          + ' netto) wird bei Beauftragung der Installation angerechnet und ist daher nicht zusätzlich angesetzt. Ohne Installation behalten Sie Zustandsbericht, 360°-Visualisierung und Einsparberechnung.',
        'Laufende Betreuung: ' + eur(c.annualServiceNet) + ' netto pro Jahr als vorläufige Rechenannahme. Preis und Leistungsumfang legen wir im individuellen Angebot fest.',
        'Wartungseinsparungen: nicht angesetzt (' + eur(c.annualMaintenanceSavingsNet) + ').',
        'Energiepreis: ' + fmt(r.price, 2) + ' €/kWh' + (r.priceUsedDefault ? ' (Beispielwert)' : ' (Ihre Angabe)') + '.',
        'Ersparnis pro Jahr = eingesparte Endenergie × Energiepreis. Amortisation = Investition ÷ (Ersparnis − Betreuungskosten). Ist die Differenz nicht positiv, rechnet sich die Investition nicht.',
        r.individual && r.individual.kind === 'v2'
          ? 'Die gebäudebezogene Abschätzung oben ist eine Modellrechnung mit vorläufigen Annahmen. Das belastbare Ergebnis hängt unter anderem von Gebäudehöhe, Dichtheit der Schachttüren, wirksamem Öffnungsquerschnitt, Temperaturen im Treppenhaus und Heizsystem ab und wird in der Machbarkeitsstudie ermittelt.'
          : 'Eine objektbezogene Einsparprognose geben wir online noch nicht aus. Sie hängt unter anderem von Gebäudehöhe, Dichtheit der Schachttüren, Öffnungsquerschnitt und Heizsystem ab und wird im Beratungsgespräch bzw. in der Machbarkeitsstudie ermittelt.'
      ];
      if (r.scenarios.some(function (s) { return s.co2.available; })) {
        var s0 = r.scenarios[0].co2;
        items.push('CO₂: Emissionsfaktor ' + s0.carrierLabel + ' ' + fmt(s0.gPerKWh) + ' g/kWh Endenergie (' + CFG.co2.source + ').');
      }
      var bd = r.building;
      if (bd.shaft) {
        items.push('Ihr Aufzugsschacht (Modellannahme' + (bd.capacity.source === 'assumption' ? ', Tragfähigkeit ' + bd.capacity.label + ' angenommen' : ', ' + bd.capacity.label) + '): ca. '
          + fmt(bd.shaft.widthM, 2) + ' × ' + fmt(bd.shaft.depthM, 2) + ' m, freie Mindestöffnung ca. ' + fmt(bd.minOpeningPerShaftM2, 2)
          + ' m² je Schacht (2,5 % der Schachtgrundfläche, mindestens 0,10 m² nach Musterbauordnung; maßgeblich ist die Landesbauordnung).');
      }
      if (r.multiUnit) items.push('Alle Werte gelten je Anlage. Für mehrere Anlagen erstellen wir eine individuelle Kalkulation.');
      var ul = el('ul', { className: 'sf-check__list' });
      items.forEach(function (t) { ul.appendChild(el('li', { text: t })); });
      return ul;
    }

    function range(lo, hi, f) { return f(lo) + ' – ' + f(hi); }
    function payRange(p) {
      var cap = CFG.commercial.paybackDisplayCapYears;
      if (p.best.status === 'ok' && p.worst.status === 'ok') return 'ca. ' + fmt(p.best.years, 1) + ' – ' + fmt(p.worst.years, 1) + ' Jahre';
      if (p.best.status === 'ok') return 'ab ca. ' + fmt(p.best.years, 1) + ' Jahren';
      if (p.best.status === 'over_cap') return 'mehr als ' + cap + ' Jahre';
      return 'unter diesen Annahmen nicht wirtschaftlich';
    }


    // ── Ergebnis-Dashboard (nur Darstellung; Werte aus compute()) ──
    var dash = { scenario: 'base', horizon: 15 };
    var SCEN = [['low', 'Unten'], ['base', 'Gebäudetypisch', 'Typisch'], ['high', 'Oben']];
    var HORIZONS = [5, 10, 15, 20];

    function segmented(label, options, current, onPick) {
      var g = el('div', { className: 'sf-dash__seg', role: 'group', 'aria-label': label });
      options.forEach(function (o) {
        var b = el('button', { type: 'button', className: 'sf-dash__seg-btn', 'aria-pressed': String(o[0] === current), 'aria-label': o[2] ? o[1] : null },
          o[2] ? [el('span', { className: 'sf-dash__seg-long', text: o[1] }), el('span', { className: 'sf-dash__seg-short', 'aria-hidden': 'true', text: o[2] })] : [o[1]]);
        b.addEventListener('click', function () {
          Array.prototype.forEach.call(g.children, function (x) { x.setAttribute('aria-pressed', 'false'); });
          b.setAttribute('aria-pressed', 'true');
          onPick(o[0]);
        });
        g.appendChild(b);
      });
      return g;
    }
    function card(title, children, extra) {
      return el('section', { className: 'sf-dash__card' + (extra ? ' ' + extra : '') }, [el('h4', { className: 'sf-dash__card-title', text: title })].concat(children));
    }
    function signedEur(v) { return (v < 0 ? '−' : '+') + eur(Math.abs(v)); }
    function axisEur(v, compact) {
      var a = Math.abs(v), k = Math.round(a / 100) / 10, d = a % 1000 === 0 ? 0 : 1;
      var t = compact ? (a === 0 ? '0' : fmt(k, d)) : a >= 1000 ? fmt(k, d) + ' Tsd. €' : fmt(a) + ' €';
      return (v < 0 ? '−' : '') + t;
    }

    function rangeChart(lo, base, hi, unit, f) {
      var sc = Charts.niceScale(0, hi * 1.05, 4);
      var pos = function (v) { return Math.max(0, Math.min(100, v / sc.max * 100)); };
      var track = el('div', { className: 'sf-range__track', 'aria-hidden': 'true' }, [
        el('div', { className: 'sf-range__band', style: 'left:' + pos(lo) + '%;width:' + (pos(hi) - pos(lo)) + '%' }),
        el('div', { className: 'sf-range__end', style: 'left:' + pos(lo) + '%' }),
        el('div', { className: 'sf-range__end', style: 'left:' + pos(hi) + '%' }),
        el('div', { className: 'sf-range__typ', style: 'left:' + pos(base) + '%' })
      ]);
      var axis = el('div', { className: 'sf-range__axis', 'aria-hidden': 'true' }, sc.ticks.map(function (t) {
        return el('span', { style: 'left:' + pos(t) + '%', text: fmt(t) });
      }));
      return el('figure', { className: 'sf-range' }, [
        el('div', { className: 'sf-range__typ-label', style: 'left:' + pos(base) + '%', 'aria-hidden': 'true', text: 'gebäudetypisch ' + f(base) }),
        track, axis,
        el('div', { className: 'sf-range__ends' }, [
          el('span', null, [el('span', { className: 'sf-range__k', text: 'Unteres Szenario' }), el('strong', { text: f(lo) })]),
          el('span', { className: 'sf-range__ends-r' }, [el('span', { className: 'sf-range__k', text: 'Oberes Szenario' }), el('strong', { text: f(hi) })])
        ]),
        el('figcaption', { className: 'sf-dash__caption', text: unit + ' pro Jahr. Unteres und oberes Szenario aus unterschiedlichen Modellannahmen; der Punkt markiert das gebäudetypische Szenario. Keine statistische Wahrscheinlichkeit.' })
      ]);
    }

    function economicsChart(ind, units) {
      var box = el('div');
      function draw() {
        var k = dash.scenario;
        var gross = ind.gross.total[k], extra = CFG.commercial.annualServiceNet * units, net = ind.net.total[k];
        var max = Math.max(gross, extra, Math.abs(net)) || 1;
        function bar(label, value, cls, text) {
          return el('div', { className: 'sf-econ__row' }, [
            el('div', { className: 'sf-econ__label' }, [el('span', { text: label }), el('strong', { className: 'sf-econ__val' + (value < 0 ? ' is-neg' : ''), text: text })]),
            el('div', { className: 'sf-econ__track', 'aria-hidden': 'true' }, [el('div', { className: 'sf-econ__bar ' + cls, style: 'width:' + Math.max(1.5, Math.abs(value) / max * 100) + '%' })])
          ]);
        }
        box.innerHTML = '';
        box.appendChild(bar('Brutto-Heizkostenersparnis', gross, 'is-gross', '+' + eur(gross)));
        box.appendChild(bar('Laufende Zusatzkosten (Betreuung)', -extra, 'is-cost', '−' + eur(extra)));
        box.appendChild(bar(net < 0 ? 'Verbleibender Fehlbetrag' : 'Verbleibende Nettoeinsparung', net, net < 0 ? 'is-deficit' : 'is-net', signedEur(net)));
      }
      draw();
      return el('div', null, [
        segmented('Szenario für die jährliche Wirtschaftlichkeit', SCEN, dash.scenario, function (v) { dash.scenario = v; draw(); }),
        el('div', { 'aria-live': 'polite' }, [box]),
        el('p', { className: 'sf-dash__caption', text: 'Euro pro Jahr und Aufzug bei ' + fmt(lastResult ? lastResult.price : CFG.commercial.defaultEnergyPrice, 2) + ' €/kWh. Betreuung ' + eur(CFG.commercial.annualServiceNet) + ' je Anlage und Jahr (vorläufig).' })
      ]);
    }

    function paybackChart(ind, units) {
      var I = ind.investmentTotal;
      var series = [
        { key: 'high', label: 'Oberes Szenario', net: ind.net.total.high, color: Charts.colors.petrol },
        { key: 'base', label: 'Gebäudetypisch', net: ind.net.total.base, color: Charts.colors.grey, dashed: true },
        { key: 'low', label: 'Unteres Szenario', net: ind.net.total.low, color: Charts.colors.navy }
      ];
      var plot = el('div', { className: 'sf-chart' });
      var summary = el('p', { className: 'sf-pay__summary', 'aria-live': 'polite' });
      var legend = el('ul', { className: 'sf-chart__legend' }, series.map(function (sr) {
        return el('li', null, [el('span', { className: 'sf-chart__swatch' + (sr.dashed ? ' is-dashed' : ''), style: sr.dashed ? null : 'background:' + sr.color, 'aria-hidden': 'true' }), sr.label]);
      }).concat([el('li', null, [el('span', { className: 'sf-chart__swatch is-dot', 'aria-hidden': 'true' }), 'Amortisationspunkt'])]));
      var uid2 = nextId('pay');
      function draw() {
        var H = dash.horizon;
        var bal = series.map(function (sr) { return Charts.balanceAt(I, sr.net, H); });
        var be = series.map(function (sr) { return Charts.breakEven(I, sr.net, H); });
        function txt(v) { return (v >= 0 ? 'Überschuss ' : 'Fehlbetrag ') + eur(Math.abs(v)); }
        var desc = 'Anfangsinvestition ' + eur(I) + ' im Jahr 0. Kumulierte Nettoeinsparung nach ' + H + ' Jahren: '
          + series.map(function (sr, i) { return sr.label + ' ' + signedEur(bal[i]) + (be[i] !== null ? ', Amortisation nach ca. ' + fmt(be[i], 1) + ' Jahren' : ', keine Amortisation im Zeitraum'); }).join('; ') + '.';
        Charts.renderPayback(plot, { investment: I, series: series, band: ['low', 'high'], horizon: H, formatAxis: axisEur,
          title: 'Kumulierte Nettoeinsparung über ' + H + ' Jahre', desc: desc, idTitle: uid2 + '-t', idDesc: uid2 + '-d' });
        var lo = bal[2], hi = bal[0];
        summary.innerHTML = '';
        summary.appendChild(el('span', { className: 'sf-pay__k', text: 'Nach ' + H + ' Jahren' }));
        summary.appendChild(el('strong', { className: hi < 0 ? 'is-neg' : '', text: lo === hi ? txt(lo) : (lo >= 0 && hi >= 0 ? 'Überschuss ' + eur(lo) + ' bis ' + eur(hi) : lo < 0 && hi < 0 ? 'Fehlbetrag ' + eur(Math.abs(hi)) + ' bis ' + eur(Math.abs(lo)) : txt(lo) + ' (unten) bis ' + txt(hi) + ' (oben)') }));
        summary.appendChild(el('span', { className: 'sf-pay__k', text: 'Gebäudetypisch: ' + txt(bal[1]) + (be[1] !== null ? ', Amortisation nach ca. ' + fmt(be[1], 1) + ' Jahren' : be[1] === null && series[1].net > 0 ? ', Amortisation nach mehr als ' + H + ' Jahren' : ', keine Amortisation') }));
      }
      draw();
      return el('div', null, [
        segmented('Betrachtungszeitraum', HORIZONS.map(function (y) { return [y, y + ' Jahre', y + ' J.']; }), dash.horizon, function (v) { dash.horizon = v; draw(); }),
        summary, plot, legend,
        el('p', { className: 'sf-dash__caption', text: 'Pro Aufzug. Jahr 0: Investition ' + eur(I) + ' netto für eine Anlage. Danach kumulierte Nettoeinsparung (Heizkostenersparnis abzüglich Betreuung) ohne Preissteigerung und Zinsen. Schattiert: Bandbreite zwischen unterem und oberem Szenario.' })
      ]);
    }

    function co2Card(ind, i) {
      if (ind.co2 && ind.co2.low.available) {
        var base = Energy.co2Kg(ind.finalEnergy.total.base, i.carrier, CFG.co2);
        var t = function (kg) { return fmt(kg / 1000, 1) + ' t'; };
        return card('CO₂-Einsparpotenzial', [
          el('p', { className: 'sf-dash__big', text: t(ind.co2.low.kg) + ' – ' + t(ind.co2.high.kg) }),
          el('p', { className: 'sf-dash__sub', text: 'CO₂-Äquivalent pro Jahr' + (i.elevators > 1 ? ' und Aufzug' : '') + (base.available ? '; gebäudetypisch ca. ' + t(base.kg) : '') }),
          el('p', { className: 'sf-dash__caption', text: ind.co2.low.carrierLabel + ', Emissionsfaktor ' + fmt(ind.co2.low.gPerKWh) + ' g CO₂/kWh Endenergie (' + ind.co2.low.source + ').' })
        ]);
      }
      var why = !i.carrier ? 'Mit Angabe Ihres Energieträgers weisen wir die CO₂-Einsparung nachvollziehbar aus.'
        : i.carrier === 'fernwaerme' ? 'Bei Fernwärme hängt der Emissionsfaktor vom Netz ab. Wir weisen CO₂ mit den Daten Ihres Versorgers aus.'
        : i.carrier === 'strom' ? 'Bei Wärmepumpen hängt die CO₂-Einsparung von der Effizienz der Anlage ab. Wir bewerten sie im Gespräch.'
        : 'Für diesen Energieträger liegt kein hinterlegter Emissionsfaktor vor. Wir bewerten die CO₂-Wirkung im Gespräch.';
      return card('CO₂-Einsparpotenzial', [el('p', { className: 'sf-dash__sub', text: why })], 'sf-dash__card--quiet');
    }

    function benefitsCard() {
      var icon = function (d) { var x = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); x.setAttribute('viewBox', '0 0 24 24'); x.setAttribute('aria-hidden', 'true'); x.setAttribute('class', 'sf-dash-benefit__icon');
        var pth = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pth.setAttribute('d', d); pth.setAttribute('fill', 'none'); pth.setAttribute('stroke', 'currentColor'); pth.setAttribute('stroke-width', '1.8'); pth.setAttribute('stroke-linecap', 'round'); pth.setAttribute('stroke-linejoin', 'round'); x.appendChild(pth); return x; };
      var items = [
        ['M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z', 'Bedarfsorientierte Instandhaltung', 'Zustandsdaten aus dem Schacht helfen, Wartung nach Bedarf statt nach Kalender zu planen.'],
        ['M3 12h4l2-5 4 10 2-5h6', 'Digitale Anlagenüberwachung', 'Klappenstatus, Öffnungszeiten und Störungen nachvollziehbar dokumentiert.'],
        ['M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6', 'Immobilienwirtschaftlicher Nutzen', 'Niedrigere Betriebskosten und dokumentierte Anlagentechnik als Argument bei Vermietung und Bewertung.'],
        ['M12 21c-4.5-2.5-7-6-7-10a7 7 0 0 1 14 0c0 4-2.5 7.5-7 10zM12 7v8M9 12l3 3 3-3', 'ESG-Potenzial', 'Daten zu Energie und Betrieb als Grundlage für ESG-Berichte und Sanierungsfahrpläne.']
      ];
      return card('Zusätzliche Vorteile', [
        el('ul', { className: 'sf-dash-benefits' }, items.map(function (it) {
          return el('li', { className: 'sf-dash-benefit' }, [icon(it[0]), el('div', null, [el('strong', { text: it[1] }), el('span', { text: it[2] })])]);
        })),
        el('p', { className: 'sf-dash__caption', text: 'Ohne zusätzliche Einspar- oder Wertbeträge; Nutzen und Umfang klären wir im Gespräch.' })
      ]);
    }

    function v2Block(r) {
      var ind = r.individual, d = ind.details, bd = d.building, i = r.input;
      var units = 1, n = ind.elevators, multi = n > 1, pj = ind.projection, wide = d.range.wide, c = CFG.commercial;
      var per = multi ? ' pro Aufzug' : '';
      var wrap = el('div', { className: 'sf-dash' });

      // Zusammenfassung der Immobilie
      var facts = [
        ['Gebäudetyp', (labelOf(BUILDING_TYPES, i.buildingType) || bd.profile.label + ' (angenommen)')],
        ['Geschosse', String(i.floors)],
        ['Aufzüge', (i.elevators !== null ? String(i.elevators) : '1 (angenommen)') + (multi ? ' – berechnet wird ein repräsentativer Aufzug' : '')],
        ['Haltestellen', bd.stopsAssumed + (bd.stopsSource === 'customer' ? ' (Ihre Angabe)' : ' (aus Geschossen abgeleitet)')],
        multi ? ['Aufzüge baugleich', labelOf(IDENTICAL, i.identical) || 'keine Angabe'] : null,
        ['Tragfähigkeit', bd.capacity.label + (bd.capacity.source === 'assumption' ? ' (angenommen)' : '')],
        ['Heizung', d.heating ? d.heating.label + (i.carrier ? '' : ' (angenommen)') : 'keine Angabe'],
        ['Zugänge zu den Aufzügen', labelOf(ACCESS, i.access) || 'keine Angabe'],
        ['Klimadaten', d.climate.fallback ? 'Europäische Referenz (keine regionalen Daten)' : d.climate.label]
      ];
      var dl = el('dl', { className: 'sf-check__facts' });
      facts.filter(Boolean).forEach(function (f) { dl.appendChild(el('div', null, [el('dt', { text: f[0] }), el('dd', { text: f[1] })])); });
      wrap.appendChild(el('div', { className: 'sf-dash__summary' }, [el('p', { className: 'sf-check__box-title', text: 'Ihre Immobilie' }), dl]));
      wrap.appendChild(el('p', { className: 'sf-dash__basis', text: multi ? 'Ergebnis pro Aufzug – für einen repräsentativen Ihrer ' + n + ' Aufzüge' : 'Ergebnis für Ihren Aufzug' }));

      // Vier Kennzahlen
      function typ(text) { return wide ? el('p', { className: 'sf-check__tile-typical', text: 'Gebäudetypisch: ' + text }) : null; }
      function kpi(label, value, sub, typical) {
        return el('div', { className: 'sf-check__tile' }, [el('p', { className: 'sf-check__tile-label', text: label }), el('p', { className: 'sf-check__tile-value', text: value }), typical, el('p', { className: 'sf-check__tile-sub', text: sub })]);
      }
      var energyKpi = ind.finalEnergy
        ? kpi('Energieeinsparpotenzial', range(ind.finalEnergy.total.low, ind.finalEnergy.total.high, kwh), 'Endenergie pro Jahr' + (multi ? ' und Aufzug' : ''), typ('ca. ' + kwh(ind.finalEnergy.total.base)))
        : kpi('Vermeidbarer Wärmeverlust', range(ind.usefulHeat.total.low, ind.usefulHeat.total.high, kwh), 'Nutzwärme pro Jahr' + (multi ? ' und Aufzug' : '') + '; Umrechnung für ' + d.heating.label + ' im Gespräch', typ('ca. ' + kwh(ind.usefulHeat.total.base)));
      var costKpi = ind.gross
        ? kpi('Heizkostenersparnis', range(ind.gross.total.low, ind.gross.total.high, eur), 'pro Jahr' + (multi ? ' und Aufzug' : '') + ' bei ' + fmt(r.price, 2) + ' €/kWh', typ('ca. ' + eur(ind.gross.total.base)))
        : kpi('Heizkostenersparnis', 'individuell', 'abhängig von Ihrem Heizsystem');
      var invKpi = kpi('Investitionsannahme', 'ab ' + eur(r.investment.installation), 'netto' + (multi ? ' pro Aufzug' : ' je Anlage') + '; Machbarkeitsstudie ' + eur(r.investment.study) + ' wird bei Beauftragung angerechnet');
      var payKpi = ind.payback
        ? kpi('Orientierende Amortisation', payRange(ind.payback), (multi ? 'pro Aufzug, ' : '') + 'inkl. ' + eur(c.annualServiceNet) + ' Betreuung pro Jahr (vorläufig)',
            ind.payback.base.status === 'ok' ? typ('ca. ' + fmt(ind.payback.base.years, 1) + ' Jahre') : typ(years(ind.payback.base)))
        : kpi('Orientierende Amortisation', 'individuell', 'nach Bewertung Ihres Heizsystems');
      wrap.appendChild(el('div', { className: 'sf-check__tiles' }, [energyKpi, costKpi, invKpi, payKpi]));

      // Gekennzeichnete energetische Hochrechnung (nur baugleiche Aufzüge, getrennte Schächte angenommen)
      if (pj) {
        var pe = pj.finalEnergy || pj.usefulHeat;
        wrap.appendChild(el('section', { className: 'sf-dash__projection', 'aria-label': 'Energetische Hochrechnung für die gesamte Immobilie' }, [
          el('p', { className: 'sf-dash__projection-k', text: 'Hochrechnung gesamte Immobilie · ' + pj.elevators + ' Aufzüge' }),
          el('div', { className: 'sf-dash__projection-grid' }, [
            el('div', null, [el('span', { className: 'sf-range__k', text: pj.finalEnergy ? 'Endenergie pro Jahr' : 'Nutzwärme pro Jahr' }), el('strong', { text: range(pe.low, pe.high, kwh) })]),
            pj.gross ? el('div', null, [el('span', { className: 'sf-range__k', text: 'Heizkosten pro Jahr' }), el('strong', { text: range(pj.gross.low, pj.gross.high, eur) })]) : null
          ]),
          el('p', { className: 'sf-dash__caption', text: 'Energetische Hochrechnung: ' + pj.elevators + ' × Ergebnis pro Aufzug, unter der Annahme weitgehend baugleicher Aufzüge mit getrennten Schächten. Keine Gesamtinvestition und keine Gesamtamortisation.' })
        ]));
      }

      // CTA direkt nach den Kennzahlen
      var cta1 = el('button', { type: 'button', className: 'btn-primary sf-dash__cta', text: ctaText(i) });
      cta1.addEventListener('click', function () {
        track('smart_flap_result_cta_click', trackParams(lastResult.input, entryPoint));
        handOver(lastResult);
      });
      wrap.appendChild(el('div', { className: 'sf-dash__cta-row' }, [cta1, el('p', { className: 'sf-dash__cta-note', text: 'Kostenlos und unverbindlich. Ihre Angaben und Ergebnisse übernehmen wir automatisch.' })]));

      // Diagramme
      var e = ind.finalEnergy ? ind.finalEnergy.total : ind.usefulHeat.total;
      wrap.appendChild(card('Energieeinsparpotenzial' + per, [rangeChart(e.low, e.base, e.high, ind.finalEnergy ? 'Endenergie in kWh' : 'Vermeidbare Nutzwärme in kWh', kwh)]));
      if (ind.gross) {
        wrap.appendChild(card('Jährliche Wirtschaftlichkeit' + per, [economicsChart(ind, units)]));
        wrap.appendChild(card('Amortisation' + per, [paybackChart(ind, units)]));
      } else {
        wrap.appendChild(card('Wirtschaftlichkeit', [el('p', { className: 'sf-dash__sub', text: 'Für ' + d.heating.label + ' rechnen wir Kosten und Amortisation im Gespräch mit Ihren Daten, statt hier einen pauschalen Nutzungsgrad anzusetzen.' })], 'sf-dash__card--quiet'));
      }
      wrap.appendChild(el('div', { className: 'sf-dash__pair' }, [co2Card(ind, i), benefitsCard()]));

      // Hinweise
      var t = d.params.indoorTemps;
      var notes = ['Die Spanne ist eine modellbasierte Orientierung aus unterschiedlichen Modellannahmen, kein statistisches Konfidenzintervall.'];
      if (wide) notes.push(t.typicalSource === 'building_type'
        ? 'Gebäudetypisch: mittlere Modellannahmen für ' + (t.typicalMode === 'profile' ? 'Gebäude dieses Typs mit beheizten Fluren' : 'Gebäude dieses Typs mit unbeheiztem Treppenhaus') + ', kein Mittelwert der Spanne.'
        : 'Gebäudetypisch: mittlere Modellannahmen für Ihre Angaben, kein Mittelwert der Spanne.');
      if (t.mode === 'range') notes.push(t.answered
        ? 'Da die Lage der Aufzugszugänge nicht bekannt ist, ist die Spanne breiter.'
        : 'Mit einer Angabe zur Lage der Aufzugszugänge wird die Spanne enger.');
      if (i.ventilation === 'unbekannt' || i.ventilation === null) notes.push('Ist bereits eine verschließbare Klappe vorhanden, fällt die Einsparung deutlich geringer aus.');
      if (multi && !pj) notes.push(i.identical === 'nein' ? 'Da Ihre Aufzüge unterschiedlich sind, zeigen wir nur das Ergebnis pro Aufzug.' : 'Ohne Angabe zur Baugleichheit zeigen wir nur das Ergebnis pro Aufzug.');
      if (d.climate.fallback) notes.push(d.climate.reason === 'regional_missing'
        ? 'Ersatzweise mit der europäischen Referenzheizperiode gerechnet, da die regionalen Klimadaten nicht geladen werden konnten.'
        : 'Ersatzweise mit der europäischen Referenzheizperiode gerechnet; für Ihre Postleitzahl liegt keine regionale Zuordnung vor.');
      notes.push('Technische Annahmen und Rechenbeispiele finden Sie unter „Berechnungsgrundlagen und Details“.');
      wrap.appendChild(el('p', { className: 'sf-check__note', text: notes.join(' ') }));
      if (multi) wrap.appendChild(el('p', { className: 'sf-dash__multi', text: MULTI_NOTE }));
      return wrap;
    }
    function pct(x) { return fmt(x * 100) + ' %'; }

    function v2ModelDetails(r) {
      var d = r.individual.details, p = d.params, mp = CFG.energy.modelParameters;
      var wrap = el('div', { className: 'sf-check__model' });
      wrap.appendChild(el('p', { className: 'sf-check__box-title', text: 'Gebäudebezogene Modellrechnung' }));
      var ul = el('ul', { className: 'sf-check__list' });
      var t = p.indoorTemps;
      [
        'Modell: ' + d.source + ' (Version ' + d.modelVersion + ').',
        'Je Schacht: freier Öffnungsquerschnitt A2 = ' + fmt(p.A2, 3) + ' m² (Musterbauordnung), Türspaltfläche A1 = ' + fmt(p.A1, 3) + ' m² (' + p.stops + ' Halte × '
          + fmt(mp.doorGapAreaPerStopM2.valueM2, 3) + ' m²), Modellhöhe H = ' + fmt(p.H, 1) + ' m (Haltestellen × Geschosshöhe, nicht vermessen).',
        'Aerodynamisch wirksame Fläche = freier Querschnitt × Durchflussbeiwert Cd. Varianten: ' + p.cdVariants.map(function (v) { return v.label + ' ' + fmt(v.cd, 2); }).join(', ')
          + '. Die ifeu-Formel enthält keinen Durchflussbeiwert (entspricht 1,00).',
        'Innentemperatur an den Schachttüren: ' + (t.low === t.high ? fmt(t.low, 1) + ' °C' : fmt(t.low, 1) + ' bis ' + fmt(t.high, 1) + ' °C')
          + (t.mode === 'unheated' ? ' (unbeheiztes Treppenhaus, vorläufige Modellannahme).' : t.mode === 'profile' ? ' (beheizte Zugänge, Wert des Gebäudetyps).' : ' (Lage der Zugänge nicht bekannt).'),
        'Klimadaten: ' + d.climate.label + (d.climate.region ? ', Zuordnung ' + d.climate.region.label + ' (Station ' + fmt(d.climate.region.km, 1) + ' km entfernt)' : '')
          + ', ' + fmt(d.climate.totalHours) + ' Stunden je Jahr unter der Rechengrenze' + (d.climate.missingHours ? ', im Mittel ' + fmt(d.climate.missingHours) + ' fehlende Messstunden je Jahr (nicht aufgefüllt)' : '') + '.',
        'Restleckage der geschlossenen Klappe: ' + pct(p.residualLeakageShare) + ' der Öffnungsfläche (vorläufig, nicht validiert).',
        d.finalEnergyAvailable ? 'Heizungsnutzungsgrad: ' + pct(d.heating.efficiency) + ' (vorläufige Annahme, ' + d.heating.label + '). Endenergie = vermeidbare Nutzwärme ÷ Nutzungsgrad.' : 'Für ' + d.heating.label + ' setzen wir ohne weitere Angaben keinen Nutzungsgrad an.'
      ].forEach(function (x) { ul.appendChild(el('li', { text: x })); });
      var rl = d.range.low, rb = d.range.base, rh = d.range.high;
      ul.appendChild(el('li', { text: 'Kundenspanne (modellbasierte Orientierung, kein Konfidenzintervall): untere Grenze Cd ' + fmt(rl.cd, 2) + ', ' + pct(rl.closedShare) + ' geschlossen, ' + fmt(rl.indoorTempC, 0)
        + ' °C; gebäudetypisch Cd ' + fmt(rb.cd, 2) + ', ' + pct(rb.closedShare) + ', ' + fmt(rb.indoorTempC, 1) + ' °C; obere Grenze Cd ' + fmt(rh.cd, 2) + ', ' + pct(rh.closedShare) + ', ' + fmt(rh.indoorTempC, 0) + ' °C.' }));
      ul.appendChild(el('li', { text: 'Referenzfälle: EBZ 2025 und GWH/EBZ 2023 (Wohngebäude, Messungen) liegen mit 4.306–8.247 kWh Nutzwärme je Schacht deutlich unter der ifeu-Formel ohne Durchflussbeiwert; Lufthansa Technik Hamburg 2011 (Büro, beheiztes Treppenhaus) stimmt mit der Formel auf rund ±10 % überein. Kurzmessungen, keine allgemeingültige Validierung.' }));
      wrap.appendChild(ul);
      // Allgemeine Szenariotabelle: Cd-Variante × Innentemperatur × Schließanteil
      var closures = d.matrix[0].scenarios;
      var head = ['Variante', 'Wärmeverlust offen'].concat(closures.map(function (sc) { return 'vermeidbar bei ' + pct(sc.closedShare); }));
      var rows = d.matrix.map(function (row) {
        return [row.cdLabel + ' (Cd ' + fmt(row.cd, 2) + ', ' + fmt(row.indoorTempC, 0) + ' °C)', kwh(row.lossOpenKWh)]
          .concat(row.scenarios.map(function (sc) { return kwh(sc.usefulSavedKWh); }));
      });
      wrap.appendChild(el('p', { className: 'sf-check__note', text: 'Nutzwärme je Schacht und Jahr. Die Kundenspanne oben nutzt die Varianten Konservativ und Mittel; die ifeu-Referenz ist nur zum Vergleich aufgeführt.' }));
      wrap.appendChild(table(head, rows, function (ri) { var rw = d.matrix[ri]; return rw.cdKey === d.range.low.cdKey && rw.indoorTempC === d.range.low.indoorTempC || rw.cdKey === d.range.high.cdKey && rw.indoorTempC === d.range.high.indoorTempC; }));
      return wrap;
    }
    function table(head, rows, highlight) {
      var thead = el('thead', null, [el('tr', null, head.map(function (h) { return el('th', { scope: 'col', text: h }); }))]);
      var tbody = el('tbody', null, rows.map(function (r, ri) {
        return el('tr', { className: highlight && highlight(ri) ? 'is-target' : null }, r.map(function (c, i) {
          return i === 0 ? el('th', { scope: 'row', text: c }) : el('td', { 'data-label': head[i], text: c });
        }));
      }));
      return el('div', { className: 'sf-check__table-wrap' }, [el('table', { className: 'sf-check__table' }, [thead, tbody])]);
    }

    function listBox(title, items, extra) {
      var ul = el('ul', { className: 'sf-check__list' });
      items.forEach(function (t) { ul.appendChild(el('li', { text: t })); });
      return el('div', { className: 'sf-check__box ' + (extra || '') }, [el('p', { className: 'sf-check__box-title', text: title }), ul]);
    }

    function optionsBox(opts) {
      var ul = el('ul', { className: 'sf-check__list sf-check__list--links' });
      opts.forEach(function (o) {
        ul.appendChild(el('li', null, [el('a', { href: o.href, text: o.title }), ' – ' + o.text]));
      });
      return el('div', { className: 'sf-check__box' }, [
        el('p', { className: 'sf-check__box-title', text: 'Weitere Möglichkeiten zur Betriebskostenoptimierung' }), ul
      ]);
    }

    // Übergabe an das bestehende Anfrageformular
    function handOver(r) {
      var formSection = document.getElementById('anfragen');
      var form = formSection && formSection.querySelector('.js-contact-form');
      if (!form) return;
      var hidden = form.querySelector('[name="quick_check"]');
      if (hidden) hidden.value = summaryLines(r, entryPoint).join('\n');
      form.setAttribute('data-sf-entry-point', entryPoint || 'calculator');

      var elev = form.querySelector('[name="anzahl_aufzuege"]');
      if (elev && !elev.value && r.input.elevators !== null) elev.value = String(r.input.elevators);
      var loc = form.querySelector('[name="standort"]');
      if (loc && !loc.value && r.input.postcode) loc.value = r.input.postcode;

      var note = document.getElementById('sf-check-uebernahme');
      if (!note) {
        note = el('div', { id: 'sf-check-uebernahme', className: 'sf-check__handover', role: 'status' });
        form.parentNode.insertBefore(note, form);
      }
      note.innerHTML = '';
      var details = el('details', { className: 'sf-check__handover-details' }, [
        el('summary', { text: 'Übernommene Angaben anzeigen' }),
        el('pre', { className: 'sf-check__handover-pre', text: summaryLines(r, entryPoint).join('\n') })
      ]);
      var discard = el('button', { type: 'button', className: 'sf-check__skip', text: 'Angaben aus dem Quick Check nicht übermitteln' });
      discard.addEventListener('click', function () {
        if (hidden) hidden.value = '';
        form.removeAttribute('data-sf-entry-point');
        note.innerHTML = '';
        note.appendChild(el('span', { text: 'Die Angaben aus dem Quick Check werden nicht übermittelt.' }));
      });
      note.appendChild(el('strong', { text: 'Ihre Angaben aus dem Quick Check sind übernommen. ' }));
      note.appendChild(el('span', { text: 'Sie werden erst mit „Anfrage senden“ übermittelt. Eine Anfrage ist keine Beauftragung.' }));
      note.appendChild(details);
      note.appendChild(discard);

      formSection.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      var first = form.querySelector('input:not([type="hidden"]):not([tabindex="-1"])');
      if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 400);
    }

    function goBack() {
      var prev = history.pop();
      if (prev === undefined) return;
      if (prev === 'optional') renderOptional();
      else renderQuestion(prev);
    }

    function begin(point) {
      if (MODEL_ACTIVE) loadRegionalClimate();
      answers = {};
      history = [];
      completedTracked = false;
      startBtn.hidden = true;
      if (intro) intro.hidden = true;
      panel.hidden = false;
      if (point && !startTracked) {
        entryPoint = point;
        startTracked = true;
        track('smart_flap_check_start', { entry_point: point });
      }
    }

    function start(isRestart) {
      begin(isRestart ? null : 'calculator');
      renderQuestion(0);
    }

    startBtn.addEventListener('click', function () { start(false); });

    // Schnellstart unter dem Hero: Gebäudetyp übernehmen, mit Frage 2 im selben
    // Rechner weitermachen und genau einmal zum Rechner scrollen.
    document.querySelectorAll('.js-sf-entry').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var value = btn.getAttribute('data-value');
        if (!labelOf(BUILDING_TYPES, value)) return;
        begin('hero');
        answers.buildingType = value;
        history = [0];
        renderQuestion(1);
        var card = section.querySelector('.sf-check__card') || panel;
        var y = root.pageYOffset + card.getBoundingClientRect().top - navOffset();
        root.scrollTo({ top: y, behavior: reducedMotion() ? 'instant' : 'smooth' });
        if (root.history && root.history.replaceState) root.history.replaceState(null, '', '#quick-check');
      });
    });

    // Links auf #quick-check → Abschnitt + Fokus auf Start
    document.querySelectorAll('a[href="#quick-check"]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        section.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
        var target = startBtn.hidden ? panel.querySelector('.sf-check__question') : startBtn;
        if (target) setTimeout(function () { target.focus({ preventScroll: true }); }, 400);
        if (root.history && root.history.replaceState) root.history.replaceState(null, '', '#quick-check');
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var s = document.getElementById('quick-check');
    if (s) init(s);
  });
})(typeof window !== 'undefined' ? window : this);
