// SMART FLAP Energiemodell V2 (ifeu-Modellansatz): verbindliche Regressionstests,
// Modellverhalten, Freigabesteuerung (nur Preview), Wirtschaftlichkeit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const FILES = ['config', 'climate-data', 'climate-dwd', 'climate-dwd-de', 'energy', 'commercial', 'quick-check'].map((f) => `assets/js/smart-flap/${f}.js`);
const PAGE_FILES = ['config', 'climate-data', 'energy', 'commercial', 'quick-check'].map((f) => `assets/js/smart-flap/${f}.js`);
function load(mutate) {
  const ctx = { window: {} };
  vm.runInNewContext(read(FILES[0]), ctx);
  if (mutate) mutate(ctx.window.ElevonIQSmartFlapConfig);
  for (const f of FILES.slice(1)) vm.runInNewContext(read(f), ctx);
  return ctx.window;
}
const W = load();
const CFG = W.ElevonIQSmartFlapConfig, E = W.ElevonIQSmartFlapEnergy, Q = W.ElevonIQSmartFlapCheck, K = W.ElevonIQSmartFlapClimate;
const mp = CFG.energy.modelParameters;
const EU = K.datasets.eu813;

// ── Klimadaten ─────────────────────────────────────────────────
test('EU 813/2013 Tabelle 5: −10 … +15 °C in 1-K-Schritten, Stunden in Reihenfolge, Summe 4.910 h', () => {
  assert.deepEqual([...EU.bins.map((b) => b.t)], Array.from({ length: 26 }, (_, i) => -10 + i));
  assert.deepEqual([...EU.bins.map((b) => b.h)], [1, 25, 23, 24, 27, 68, 91, 89, 165, 173, 240, 280, 320, 357, 356, 303, 330, 326, 348, 335, 315, 215, 169, 151, 105, 74]);
  assert.equal(EU.bins.reduce((a, b) => a + b.h, 0), 4910);
  assert.equal(EU.totalHours, 4910);
  assert.equal(EU.regional, false);
  assert.match(EU.source, /813\/2013/);
});

// ── Verbindliche numerische Regressionstests (ifeu) ────────────
const REF = [
  ['Wohnen, 4 Halte, 15 °C', 4, 15, 10310.70],
  ['Büro, 4 Halte, 17,5 °C', 4, 17.5, 13938.44],
  ['Krankenhaus, 4 Halte, 22 °C', 4, 22, 21519.20],
  ['Bürohochhaus, 33 Halte, 17,5 °C', 33, 17.5, 52571.68],
];
for (const [name, stops, ti, expected] of REF) {
  test(`Regression ifeu: ${name} = ${expected.toLocaleString('de-DE', { minimumFractionDigits: 2 })} kWh`, () => {
    const v = E.heatLossKWh({ openingAreaM2: 0.10, doorGapAreaM2: stops * 0.029, heightM: stops * 3, indoorTempC: ti }, EU.bins, mp);
    assert.equal(Math.round(v * 100) / 100, expected);
  });
}

test('Formel exakt nach ifeu S. 9 (ein Intervall von Hand nachgerechnet)', () => {
  const bins = [{ t: 0, h: 10 }];
  const A2 = 0.1, A1 = 0.116, H = 12, Ti = 15, dT = 15;
  const flow = A2 * Math.sqrt(9.81 * H * dT / 273.15 / (1 + (A2 / A1) ** 2));
  const expected = flow * 1.23 * dT * 10;
  assert.ok(Math.abs(E.heatLossKWh({ openingAreaM2: A2, doorGapAreaM2: A1, heightM: H, indoorTempC: Ti }, bins, mp) - expected) < 1e-9);
  // ΔT = max(0, Ti − Ta): wärmere Außentemperatur erzeugt keinen Verlust
  assert.equal(E.heatLossKWh({ openingAreaM2: A2, doorGapAreaM2: A1, heightM: H, indoorTempC: 10 }, [{ t: 12, h: 100 }], mp), 0);
});

test('Physikalische Konstanten aus config.js, keine Zahlen im Modellcode', () => {
  assert.equal(mp.gravityMS2, 9.81);
  assert.equal(mp.airVolumetricHeatCapacityKJm3K, 1.23);
  assert.equal(mp.kelvinOffset, 273.15);
  assert.equal(mp.doorGapAreaPerStopM2.valueM2, 0.029);
  const code = read(FILES[4]).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const nums = (code.match(/\b\d+(\.\d+)?\b/g) || []).filter((n) => !['0', '1', '2', '1000'].includes(n));
  assert.deepEqual(nums, []);
});

test('Monotonie: größere Öffnung, Höhe und Innentemperatur erhöhen den Verlust; ungültige Eingaben liefern null', () => {
  const base = { openingAreaM2: 0.1, doorGapAreaM2: 0.116, heightM: 12, indoorTempC: 15 };
  const v = E.heatLossKWh(base, EU.bins, mp);
  assert.ok(E.heatLossKWh({ ...base, openingAreaM2: 0.2 }, EU.bins, mp) > v);
  assert.ok(E.heatLossKWh({ ...base, heightM: 24 }, EU.bins, mp) > v);
  assert.ok(E.heatLossKWh({ ...base, indoorTempC: 20 }, EU.bins, mp) > v);
  assert.equal(E.heatLossKWh({ ...base, openingAreaM2: 0 }, EU.bins, mp), 0);
  assert.equal(E.heatLossKWh({ ...base, doorGapAreaM2: 0 }, EU.bins, mp), null);
  assert.equal(E.heatLossKWh({ ...base, heightM: NaN }, EU.bins, mp), null);
});

// ── Gebäudebezogenes Modell ────────────────────────────────────
const IN = { buildingType: 'wohnen', floors: 6, elevators: 1, postcode: '80331', usage: 'eigen', capacity: '630', carrier: 'erdgas' };

test('Gebäudeeingaben beeinflussen das Ergebnis (Geschosse, Gebäudetyp, Tragfähigkeit, Aufzüge)', () => {
  const v = (x) => E.modelV2({ ...IN, ...x }, CFG, K);
  const base = v({}).perShaft.lossOpenKWh;
  assert.ok(v({ floors: 10 }).perShaft.lossOpenKWh > base);
  assert.ok(v({ buildingType: 'klinik' }).perShaft.lossOpenKWh > base);
  assert.ok(v({ capacity: '1000' }).perShaft.lossOpenKWh > base);
  const two = v({ elevators: 2 });
  assert.equal(two.shafts, 2);
  assert.ok(Math.abs(two.total.lossOpenKWh - 2 * base) < 1e-9);
});

test('Parameter aus config.js: A2 aus Schachtgröße (MBO), A1 = Halte × 0,029, H = Halte × Geschosshöhe', () => {
  const r = E.modelV2({ ...IN, capacity: '1000' }, CFG, K);
  assert.ok(Math.abs(r.params.A2 - Math.max(0.10, 1.80 * 2.35 * 0.025)) < 1e-12);
  assert.ok(Math.abs(r.params.A1 - 6 * 0.029) < 1e-12);
  assert.ok(Math.abs(r.params.H - 6 * 2.90) < 1e-12);
  assert.equal(r.params.indoorTempC, 15);
});

test('Szenarien 80/90/95 %: Einsparung = Schließanteil × (offen − geschlossen); Restleckage konfigurierbar', () => {
  const r = E.modelV2(IN, CFG, K);
  const L = r.perShaft.lossOpenKWh;
  assert.deepEqual([...r.perShaft.scenarios.map((s) => s.closedShare)], [0.80, 0.90, 0.95]);
  for (const s of r.perShaft.scenarios) assert.ok(Math.abs(s.usefulSavedKWh - s.closedShare * L) < 1e-9);
  const leak = load((c) => { c.energy.modelParameters.residualLeakageShare = 0.2; });
  const r2 = leak.ElevonIQSmartFlapEnergy.modelV2(IN, leak.ElevonIQSmartFlapConfig, leak.ElevonIQSmartFlapClimate);
  assert.ok(r2.perShaft.lossClosedKWh > 0);
  assert.ok(r2.perShaft.scenarios[1].usefulSavedKWh < r.perShaft.scenarios[1].usefulSavedKWh);
});

test('Endenergie = Nutzwärme / 85 % bei konventioneller Heizung; Fernwärme und Wärmepumpe ohne Nutzungsgrad', () => {
  const r = E.modelV2(IN, CFG, K);
  for (const s of r.perShaft.scenarios) assert.ok(Math.abs(s.finalSavedKWh - s.usefulSavedKWh / 0.85) < 1e-9);
  assert.equal(E.modelV2({ ...IN, carrier: undefined }, CFG, K).heating.key, 'konventionell');
  for (const c of ['fernwaerme', 'strom']) {
    const x = E.modelV2({ ...IN, carrier: c }, CFG, K);
    assert.equal(x.finalEnergyAvailable, false, c);
    assert.equal(x.savedFinalEnergyKWh, null, c);
    assert.ok(x.savedUsefulHeatKWh.base > 0, c);
  }
});

test('keine unvalidierte Extrapolation: > 1.000 kg, fehlende Geschosse, vorhandene verschließbare Entrauchung', () => {
  assert.equal(E.modelV2({ ...IN, capacity: '1250_1275' }, CFG, K).reason, 'door_gap_not_validated');
  assert.equal(E.modelV2({ ...IN, floors: undefined }, CFG, K).reason, 'floors_unknown');
  assert.equal(E.modelV2({ ...IN, ventilation: 'ja' }, CFG, K).reason, 'existing_closable');
  assert.equal(E.modelV2({ ...IN, ventilation: 'unbekannt' }, CFG, K).available, true);
});

test('Klimazuordnung: PLZ-Leitregion → DWD-Station (bundesweit); ohne Daten/Zuordnung → gekennzeichneter EU-Ersatz', () => {
  const c = E.resolveClimate('12685', CFG.climate, K);
  assert.equal(c.dataset.id, 'dwd-de-00433'); assert.equal(c.fallback, false); assert.equal(c.dataset.regional, true);
  assert.equal(c.region.km, 3.3);
  assert.equal(E.resolveClimate('80331', CFG.climate, K).dataset.id, 'dwd-de-03379', 'München-Stadt');
  assert.equal(E.resolveClimate('36037', CFG.climate, K).dataset.id, 'dwd-de-04480', 'Fulda → Schlüchtern (Fulda-Horas zu lückenhaft)');
  assert.equal(E.resolveClimate('14467', CFG.climate, K).dataset.id, 'dwd-de-03987', 'Potsdam');
  const noDwd = { datasets: { eu813: K.datasets.eu813 }, regions: K.regions, regionalLoaded: true };
  const f = E.resolveClimate('12685', CFG.climate, noDwd);
  assert.equal(f.dataset.id, 'eu813'); assert.equal(f.fallback, true); assert.equal(f.reason, 'regional_missing');
  assert.equal(E.resolveClimate('12685', CFG.climate, { datasets: { eu813: K.datasets.eu813 } }).reason, 'regional_missing', 'Datei nicht geladen');
  assert.equal(E.resolveClimate('', CFG.climate, K).reason, 'no_rule');
  assert.equal(E.resolveClimate('00000', CFG.climate, K).reason, 'no_rule', 'Leitregion 00 existiert nicht');
  // explizite PLZ-Regeln haben Vorrang vor der Leitregion
  const rule = { ...CFG.climate, postcodeRules: [{ from: 12000, to: 12999, dataset: 'dwd-00433-2015-2025', label: 'Test' }] };
  assert.equal(E.resolveClimate('12685', rule, K).dataset.id, 'dwd-00433-2015-2025');
});

// ── Freigabe: Produktion aus, Preview an ───────────────────────
test('objektbezogene Prognose: auf elevoniq.de deaktiviert, in Preview/lokal aktiv', () => {
  assert.equal(CFG.energy.modelReleased, false);
  for (const h of ['elevoniq.de', 'www.elevoniq.de', 'evil-elevoniq.de', 'vercel.app.example.com', '']) assert.equal(E.modelActiveForHost(h, CFG.energy), false, h);
  for (const h of ['elevoniq-website-abc-elevoniq-s-projects.vercel.app', 'localhost', '127.0.0.1']) assert.equal(E.modelActiveForHost(h, CFG.energy), true, h);
  assert.equal(Q.compute(IN).individual, null, 'Standard (Produktion): keine Prognose');
  assert.equal(Q.compute(IN, { modelActive: true }).individual.kind, 'v2');
  const released = load((c) => { c.energy.modelReleased = true; });
  assert.equal(released.ElevonIQSmartFlapEnergy.modelActiveForHost('elevoniq.de', released.ElevonIQSmartFlapConfig.energy), true);
});

// ── Wirtschaftlichkeit ─────────────────────────────────────────
test('Wirtschaftlichkeit: Brutto = Endenergie × Preis, Netto = Brutto − 399 €, Amortisation = 6.490 € / Netto (je Anlage)', () => {
  const r = Q.compute(IN, { modelActive: true });
  const i = r.individual, ps = i.finalEnergy.perShaft;
  assert.ok(Math.abs(i.gross.perShaft.base - ps.base * 0.16) < 1e-9);
  assert.ok(Math.abs(i.net.perShaft.base - (ps.base * 0.16 - 399)) < 1e-9);
  assert.ok(Math.abs(i.payback.base.years - 6490 / (ps.base * 0.16 - 399)) < 1e-9);
  assert.equal(r.investment.total, 6490);
  assert.equal(r.investment.study, 1499);
  assert.ok(i.payback.best.years <= i.payback.base.years && i.payback.base.years <= i.payback.worst.years);
});

test('nicht positive Nettoeinsparung → keine Amortisationszeit', () => {
  const r = Q.compute({ ...IN, floors: 1, energyPrice: 0.02 }, { modelActive: true });
  assert.equal(r.individual.payback.worst.status, 'not_positive');
  assert.equal(r.individual.payback.worst.years, null);
});

test('mehrere Aufzüge: Ergebnis je repräsentativem Aufzug, Amortisation je Anlage, Hinweis auf Projektkosten', () => {
  // Runde 7: Berechnung grundsätzlich für einen repräsentativen Aufzug (vorher: Summe aller Aufzüge)
  const one = Q.compute(IN, { modelActive: true }).individual;
  const three = Q.compute({ ...IN, elevators: 3 }, { modelActive: true });
  assert.ok(Math.abs(three.individual.finalEnergy.total.base - one.finalEnergy.total.base) < 1e-6);
  assert.ok(Math.abs(three.individual.payback.base.years - one.payback.base.years) < 1e-9);
  assert.ok(Q.summaryLines(three, 'calculator').some((l) => /Projektkosten und gemeinsame Schächte individuell/.test(l)));
});

test('Übergabe: Modellergebnis als eigener Block [C], gekennzeichnet als Preview/nicht freigegeben', () => {
  const t = Q.summaryLines(Q.compute({ ...IN, postcode: '80331' }, { modelActive: true }), 'hero').join('\n');
  const tb = Q.summaryLines(Q.compute({ ...IN, postcode: '10115' }, { modelActive: true }), 'hero').join('\n');
  const te = Q.summaryLines(Q.compute({ ...IN, postcode: '00000' }, { modelActive: true }), 'hero').join('\n');
  assert.match(tb, /Klimadaten: Berlin-Tempelhof \(DWD 00433\), Mittel 2015–2025 \(PLZ 10xxx \(Berlin\), 5,8 km\)\n/);
  assert.match(t, /\[C\] MODELLERGEBNIS \(ifeu-Modellansatz 2026-12-v2\.1, Preview, nicht fachlich freigegeben\)/);
  assert.match(te, /Klimadaten: Europäische Referenzheizperiode \(EU 813\/2013\) \(Ersatz, keine regionalen Daten\)/);
  assert.match(t, /Energiemodell: aktiv in der Preview, nicht fachlich freigegeben/);
  assert.match(t, /Kundenspanne unten je Schacht: Cd 0,61, 80 % geschlossen, 12,0 °C/);
  assert.match(t, /Kundenspanne oben je Schacht: Cd 0,80, 95 % geschlossen, 15,0 °C/);
  assert.match(t, /Amortisation je Anlage: /);
  assert.ok(t.indexOf('[A]') < t.indexOf('[B]') && t.indexOf('[B]') < t.indexOf('[C]'));
  assert.ok(t.length < 4000);
  assert.doesNotMatch(Q.summaryLines(Q.compute(IN), 'hero').join('\n'), /\[C\]/);
});

test('Hinweise, wenn das Modell aktiv ist, aber keine Abschätzung möglich ist', () => {
  assert.ok(Q.compute({ ...IN, capacity: '1600' }, { modelActive: true }).hints.some((h) => /mehr als 1\.000 kg/.test(h)));
  assert.ok(Q.compute({ ...IN, floors: undefined }, { modelActive: true }).hints.some((h) => /Anzahl der Geschosse/.test(h)));
  assert.ok(Q.compute({ ...IN, ventilation: 'ja' }, { modelActive: true }).hints.some((h) => /keine erneute vollständige Einsparung/.test(h)));
  assert.ok(!Q.compute({ ...IN, capacity: '1600' }).hints.some((h) => /1\.000 kg/.test(h)), 'nicht in Produktion');
});

test('keine neuen Pflichtfelder; Seite lädt Skripte in Reihenfolge, regionale Klimadaten nicht bei jedem Aufruf', () => {
  assert.equal(Q.QUESTIONS.length, 5);
  const html = read('laufende-betreuung/smart-flap/index.html');
  const pos = PAGE_FILES.map((f) => html.indexOf(`src="../../${f}" defer`));
  assert.ok(pos.every((p) => p > 0));
  for (let i = 1; i < pos.length; i++) assert.ok(pos[i] > pos[i - 1]);
  assert.doesNotMatch(html, /climate-dwd(-de)?\.js/, 'große Klimadateien nicht statisch eingebunden');
  assert.equal(CFG.climate.regionalScript, '/assets/js/smart-flap/climate-dwd-de.js');
  assert.ok(read(CFG.climate.regionalScript.slice(1)).length > 0);
  // Nachladen nur bei aktiver Abschätzung und erst beim Start des Checks
  const qc = read('assets/js/smart-flap/quick-check.js');
  assert.match(qc, /if \(MODEL_ACTIVE\) loadRegionalClimate\(\);/);
  assert.match(qc, /if \(!MODEL_ACTIVE\) \{ renderResultNow\(\); return; \}/);
});


// ── DWD-Datensätze Berlin-Tempelhof ────────────────────────────
const D24 = K.datasets['dwd-00433-2024'], DM = K.datasets['dwd-00433-2015-2025'];
const J24 = JSON.parse(read('assets/data/climate/dwd-00433-2024.json'));
const JM = JSON.parse(read('assets/data/climate/dwd-00433-2015-2025.json'));

test('DWD Berlin-Tempelhof 2024: 8.780 von 8.784 Stunden, 4 fehlende Stunden dokumentiert, Prüfsummen stimmen', () => {
  assert.equal(J24.expectedHours, 8784); assert.equal(J24.presentHours, 8780); assert.equal(J24.missingHours, 4);
  assert.deepEqual(J24.missingRanges, ['2024-04-23T07–2024-04-23T10 (4 h)']);
  assert.equal(J24.bins.reduce((a, b) => a + b.h, 0), 8780);
  assert.equal(Math.round(J24.bins.reduce((a, b) => a + b.h * b.t, 0) * 10) / 10, J24.checksums.sumT);
  assert.equal(Math.round(J24.bins.reduce((a, b) => a + b.h * b.t * b.t, 0) * 10) / 10, J24.checksums.sumT2);
  assert.equal(D24.regional, true);
  assert.match(J24.sourceUrl, /stundenwerte_TU_00433_19510101_20251231_hist\.zip$/);
});

test('DWD Mittel 2015–2025: 11 Jahre, 374 fehlende Stunden je Jahr dokumentiert, Summe der Stunden', () => {
  assert.equal(JM.perYear.length, 11);
  assert.equal(JM.perYear.reduce((a, p) => a + p.missing, 0), 374);
  assert.equal(JM.perYear.reduce((a, p) => a + p.present, 0), JM.checksums.hoursTotal);
  assert.ok(Math.abs(JM.bins.reduce((a, b) => a + b.h, 0) - 96058 / 11) < 0.05);
  for (const p of JM.perYear) assert.equal(p.present + p.missing, p.expected, String(p.year));
});

test('Website-Datei ohne Intervalle ≥ 25 °C liefert identische Verluste wie die vollständigen Daten', () => {
  for (const [js, json] of [[D24, J24], [DM, JM]]) {
    assert.ok(js.bins.every((b) => b.t < 25));
    for (const ti of [12, 15, 20, 22]) {
      const p = { openingAreaM2: 0.1, doorGapAreaM2: 0.174, heightM: 17.4, indoorTempC: ti };
      assert.equal(E.heatLossKWh(p, js.bins, mp), E.heatLossKWh(p, json.bins, mp));
    }
  }
});

test('EBZ-Vergleich Berlin 2024 (Browser-Rechnung reproduziert): 5 Halte 9.803 kWh, 6 Halte 11.310 kWh bei 15 °C', () => {
  const L = (st, ti) => Math.round(E.heatLossKWh({ openingAreaM2: 0.1, doorGapAreaM2: st * 0.029, heightM: st * 2.9, indoorTempC: ti }, D24.bins, mp));
  assert.equal(L(5, 15), 9803); assert.equal(L(6, 15), 11310);
  assert.equal(L(5, 12), 5805); assert.equal(L(6, 12), 6697);
  assert.equal(Math.round(E.heatLossKWh({ openingAreaM2: 0.1, doorGapAreaM2: 0.174, heightM: 17.4, indoorTempC: 15 }, DM.bins, mp)), 13264);
});

// ── Strömungstechnische Korrekturen ────────────────────────────
test('Durchflussbeiwerte, wirksame Öffnung und Höhenfaktor: Standard 1,0 (ifeu), separat wirksam, nicht kalibriert', () => {
  assert.deepEqual({ ...mp.dischargeCoefficients }, { opening: 1, doorGap: 1 });
  assert.equal(mp.effectiveOpeningShare, 1); assert.equal(mp.stackHeightFactor, 1);
  assert.deepEqual([...mp.dischargeCoefficientReference.map((r) => r.value)], [0.61, 0.65]);
  const base = { openingAreaM2: 0.1, doorGapAreaM2: 0.116, heightM: 12, indoorTempC: 15 };
  const v = E.heatLossKWh(base, EU.bins, mp);
  assert.equal(Math.round(v * 100) / 100, 10310.70, 'Regression bleibt');
  // A2·Cd entspricht kleinerer wirksamer Öffnung
  assert.ok(Math.abs(E.heatLossKWh({ ...base, cdOpening: 0.61 }, EU.bins, mp) - E.heatLossKWh({ ...base, openingAreaM2: 0.061 }, EU.bins, mp)) < 1e-9);
  assert.ok(Math.abs(E.heatLossKWh({ ...base, openingShare: 0.5 }, EU.bins, mp) - E.heatLossKWh({ ...base, openingAreaM2: 0.05 }, EU.bins, mp)) < 1e-9);
  assert.ok(Math.abs(E.heatLossKWh({ ...base, stackHeightFactor: 0.5 }, EU.bins, mp) - E.heatLossKWh({ ...base, heightM: 6 }, EU.bins, mp)) < 1e-9);
  assert.ok(E.heatLossKWh({ ...base, cdDoorGap: 0.61 }, EU.bins, mp) < v);
  // Höhenfaktor 0,5 → Faktor √0,5 auf den Verlust
  assert.ok(Math.abs(E.heatLossKWh({ ...base, stackHeightFactor: 0.5 }, EU.bins, mp) / v - Math.SQRT1_2) < 1e-12);
});
