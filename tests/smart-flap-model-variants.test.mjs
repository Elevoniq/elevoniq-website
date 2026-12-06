// SMART FLAP Energiemodell V2.1: Durchflussbeiwert-Varianten, Flächenbegriffe,
// Zugangsfrage (Innentemperatur), Kundenspanne, bundesweite Klimadaten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { weightedBins1K, selectStations, parseStationList, parseDeText, renderDeText, textChecksum, haversineKm } from '../scripts/dwd/lib.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
function load(mutate) {
  const ctx = { window: {} };
  vm.runInNewContext(read('assets/js/smart-flap/config.js'), ctx);
  if (mutate) mutate(ctx.window.ElevonIQSmartFlapConfig);
  for (const f of ['climate-data', 'climate-dwd', 'climate-dwd-de', 'energy', 'commercial', 'quick-check']) vm.runInNewContext(read(`assets/js/smart-flap/${f}.js`), ctx);
  return ctx.window;
}
const W = load();
const CFG = W.ElevonIQSmartFlapConfig, E = W.ElevonIQSmartFlapEnergy, Q = W.ElevonIQSmartFlapCheck, K = W.ElevonIQSmartFlapClimate;
const mp = CFG.energy.modelParameters, M = CFG.energy.modelV2;
const EU = K.datasets.eu813;
const IN = { buildingType: 'wohnen', floors: 6, elevators: 1, postcode: '12685', usage: 'eigen', carrier: 'erdgas' };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ── Durchflussbeiwert ──────────────────────────────────────────
test('Cd-Varianten zentral konfiguriert: Konservativ 0,61 / Mittel 0,80 / ifeu-Referenz 1,00, mit Quelle', () => {
  assert.deepEqual([...M.dischargeVariants.map((v) => [v.key, v.cd])], [['conservative', 0.61], ['medium', 0.80], ['ifeu', 1.00]]);
  for (const v of M.dischargeVariants) assert.ok(v.source && v.label);
  assert.match(M.dischargeVariants[0].source, /CIBSE/);
  assert.equal(M.referenceVariant, 'ifeu');
});

test('ifeu-Regression unverändert: Variante 1,00 = Formel ohne Durchflussbeiwert', () => {
  const p = { openingAreaM2: 0.10, doorGapAreaM2: 4 * 0.029, heightM: 12, indoorTempC: 15 };
  assert.equal(Math.round(E.heatLossKWh({ ...p, cdOpening: 1 }, EU.bins, mp) * 100) / 100, 10310.70);
  assert.equal(E.heatLossKWh({ ...p, cdOpening: 1 }, EU.bins, mp), E.heatLossKWh(p, EU.bins, mp));
  const r = E.modelV2(IN, CFG, K);
  const ifeu = r.matrix.find((x) => x.cdKey === 'ifeu' && x.indoorTempC === 15);
  const plain = E.heatLossKWh({ openingAreaM2: r.params.A2, doorGapAreaM2: r.params.A1, heightM: r.params.H, indoorTempC: 15 }, K.datasets[r.climate.id].bins, mp);
  assert.equal(ifeu.lossOpenKWh, plain);
  assert.equal(r.perShaft.lossOpenKWh, plain, 'Details/Kompatibilität = ifeu-Referenz');
});

test('Flächenbegriffe getrennt: geometrisch × freier Anteil × Cd; aerodynamische Fläche ohne doppelten Abzug', () => {
  const base = { openingAreaM2: 0.10, doorGapAreaM2: 0.174, heightM: 17.4, indoorTempC: 15 };
  // geometrisch 0,10 m², 80 % frei, Cd 0,61 → wirksam 0,0488 m²
  assert.ok(near(E.effectiveOpeningM2({ ...base, openingShare: 0.8, cdOpening: 0.61 }, mp), 0.0488));
  assert.ok(near(E.heatLossKWh({ ...base, openingShare: 0.8, cdOpening: 0.61 }, EU.bins, mp), E.heatLossKWh({ ...base, openingAreaM2: 0.0488 }, EU.bins, mp)));
  // aerodynamisch wirksame Fläche bekannt → weder freier Anteil noch Cd zusätzlich
  const aero = { ...base, aerodynamicAreaM2: 0.061, openingShare: 0.8, cdOpening: 0.61 };
  assert.equal(E.effectiveOpeningM2(aero, mp), 0.061);
  assert.equal(E.heatLossKWh(aero, EU.bins, mp), E.heatLossKWh({ ...base, openingAreaM2: 0.061 }, EU.bins, mp));
  assert.notEqual(E.heatLossKWh(aero, EU.bins, mp), E.heatLossKWh({ ...base, openingAreaM2: 0.061 * 0.61 }, EU.bins, mp));
  // auch ohne geometrische Fläche rechenbar
  assert.equal(E.heatLossKWh({ ...base, openingAreaM2: undefined, aerodynamicAreaM2: 0.061 }, EU.bins, mp), E.heatLossKWh({ ...base, openingAreaM2: 0.061 }, EU.bins, mp));
});

test('Cd wirkt nur auf die Schachtöffnung; Türspalt-Cd separat (Standard 1,0)', () => {
  assert.equal(mp.dischargeCoefficients.doorGap, 1);
  const base = { openingAreaM2: 0.10, doorGapAreaM2: 0.174, heightM: 17.4, indoorTempC: 15 };
  // Verhältnis nicht linear in Cd, weil A2/A1 sich ändert (Strömungswiderstand der Türspalte bleibt)
  const r = E.heatLossKWh({ ...base, cdOpening: 0.61 }, EU.bins, mp) / E.heatLossKWh(base, EU.bins, mp);
  assert.ok(r > 0.61 && r < 1);
});

// ── Zugangsfrage ───────────────────────────────────────────────
test('Zugangsfrage optional, drei Antworten; unbeheizt 12 °C, beheizt = Gebäudetyp, unbekannt/keine Angabe = Spanne', () => {
  assert.equal(Q.QUESTIONS.length, 5, 'keine neue Pflichtfrage');
  assert.deepEqual([...Q.ACCESS.map((a) => a.label)], ['Überwiegend unbeheiztes Treppenhaus', 'Beheizte Flure und Lobby', 'Nicht bekannt / gemischt']);
  assert.match(read('assets/js/smart-flap/quick-check.js'), /selectField\('access', 'Wo befinden sich die Zugänge zu Ihren Aufzügen\?', ACCESS\)/);
  const prof = { indoorTempC: 17.5 };
  const t = (a) => { const x = E.indoorTemperatures(a, prof, CFG.building); return [x.mode, x.low, x.high]; };
  assert.deepEqual(t('treppenhaus'), ['unheated', 12, 12]);
  assert.deepEqual(t('beheizt'), ['profile', 17.5, 17.5]);
  assert.deepEqual(t('unbekannt'), ['range', 12, 17.5]);
  assert.deepEqual(t(null), ['range', 12, 17.5]);
  assert.equal(Q.normalizeInput({ access: 'xyz' }).access, null);
});

test('Zugänge beeinflussen Matrix und Spanne; Angabe verengt die Spanne', () => {
  const v = (access) => E.modelV2({ ...IN, buildingType: 'buero', access }, CFG, K);
  const cold = v('treppenhaus'), warm = v('beheizt'), unk = v(undefined);
  assert.deepEqual([...new Set(cold.matrix.map((x) => x.indoorTempC))], [12]);
  assert.deepEqual([...new Set(warm.matrix.map((x) => x.indoorTempC))], [17.5]);
  assert.deepEqual([...new Set(unk.matrix.map((x) => x.indoorTempC))], [12, 17.5]);
  assert.equal(unk.matrix.length, 6);
  assert.ok(cold.range.high.usefulSavedKWh < warm.range.high.usefulSavedKWh);
  assert.equal(unk.range.low.usefulSavedKWh, cold.range.low.usefulSavedKWh);
  assert.equal(unk.range.high.usefulSavedKWh, warm.range.high.usefulSavedKWh);
  const width = (r) => r.range.high.usefulSavedKWh / r.range.low.usefulSavedKWh;
  assert.ok(width(cold) < width(unk) && width(warm) < width(unk));
});

// ── Kundenspanne ───────────────────────────────────────────────
test('Kundenspanne aus Konfiguration: unten Konservativ/80 %/untere Temperatur, gebäudetypisch Mittel/90 %, oben Mittel/95 %/obere Temperatur; ifeu nur in Details', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(M.customerRange)), {
    low: { cd: 'conservative', closure: 'conservative', temp: 'low' },
    base: { cd: 'medium', closure: 'base', temp: 'typical' },
    high: { cd: 'medium', closure: 'optimistic', temp: 'high' },
  });
  const r = E.modelV2(IN, CFG, K);
  assert.deepEqual([r.range.low.cd, r.range.low.closedShare, r.range.low.indoorTempC], [0.61, 0.80, 12]);
  assert.deepEqual([r.range.high.cd, r.range.high.closedShare, r.range.high.indoorTempC], [0.80, 0.95, 15]);
  for (const k of ['low', 'base', 'high']) assert.notEqual(r.range[k].cdKey, 'ifeu');
  assert.ok(r.range.low.usefulSavedKWh <= r.range.base.usefulSavedKWh && r.range.base.usefulSavedKWh <= r.range.high.usefulSavedKWh);
  // Wirtschaftlichkeit nutzt die Kundenspanne
  assert.ok(near(r.savedFinalEnergyKWh.low, r.range.low.usefulSavedKWh / 0.85));
  const c = Q.compute(IN, { modelActive: true }).individual;
  assert.ok(near(c.finalEnergy.perShaft.high, r.range.high.finalSavedKWh));
  // Spanne bleibt konfigurierbar
  const W2 = load((cfg) => { cfg.energy.modelV2.customerRange.high = { cd: 'ifeu', closure: 'optimistic', temp: 'high' }; });
  const r2 = W2.ElevonIQSmartFlapEnergy.modelV2(IN, W2.ElevonIQSmartFlapConfig, W2.ElevonIQSmartFlapClimate);
  assert.equal(r2.range.high.cd, 1);
  const W3 = load((cfg) => { cfg.energy.modelV2.customerRange.low.cd = 'gibt-es-nicht'; });
  assert.equal(W3.ElevonIQSmartFlapEnergy.modelV2(IN, W3.ElevonIQSmartFlapConfig, W3.ElevonIQSmartFlapClimate).reason, 'model_invalid');
});

test('Übergabe [A]/[B]/[C] enthält Zugänge, Temperaturannahme, Cd-Varianten und Matrix', () => {
  const t = Q.summaryLines(Q.compute({ ...IN, access: 'treppenhaus' }, { modelActive: true }), 'calculator').join('\n');
  assert.match(t, /\[A\][\s\S]*Zugänge zu den Aufzügen: Überwiegend unbeheiztes Treppenhaus[\s\S]*\[B\]/);
  assert.match(t, /\[B\][\s\S]*Innentemperatur im Modell: 12,0 °C \(unbeheiztes Treppenhaus/);
  assert.match(t, /Durchflussbeiwert Cd \(Varianten\): Konservativ 0,61, Mittel 0,80, ifeu-Referenz 1,00/);
  assert.match(t, /Wärmeverlust offen je Schacht, ifeu-Referenz \(Cd 1,00\), 12,0 °C: /);
  assert.ok(t.length < 4000, String(t.length));
});

// ── Bundesweite Klimadaten ─────────────────────────────────────
const SRC = read('assets/data/climate/de/dwd-de-2015-2025.txt');
const META = JSON.parse(read('assets/data/climate/de/meta.json'));
const YEARS = Array.from({ length: 11 }, (_, i) => 2015 + i);
const DE = parseDeText(SRC, YEARS);

test('Quelldatei: Prüfsumme aus der Extraktion, verlustfreier Rundlauf, Herkunft dokumentiert', () => {
  assert.equal(textChecksum(SRC), META.checksum);
  assert.equal(SRC.length, META.chars);
  assert.equal(renderDeText(DE, YEARS), SRC);
  assert.deepEqual(META.period, [2015, 2025]);
  for (const k of ['source', 'sourceUrl', 'license', 'binning', 'selection', 'missingValues', 'extraction', 'rejected']) assert.ok(META[k], k);
});

test('alle 95 PLZ-Leitregionen zugeordnet, Kriterien je Station eingehalten', () => {
  const valid = Array.from({ length: 99 }, (_, i) => String(i + 1).padStart(2, '0')).filter((k) => !['05', '11', '43', '62'].includes(k));
  assert.deepEqual(Object.keys(DE.regions).sort(), valid);
  assert.equal(Object.keys(DE.stations).length, 88);
  for (const [k, r] of Object.entries(DE.regions)) {
    const s = DE.stations[r.station];
    assert.ok(r.km <= 30, `${k}: ${r.km} km`);
    assert.ok(Math.abs(haversineKm(r.centroid[0], r.centroid[1], s.lat, s.lon) - r.km) < 0.15, `${k}: Entfernung nachrechenbar`);
  }
  for (const s of Object.values(DE.stations)) {
    const miss = Object.values(s.missingPerYear);
    assert.ok(s.alt <= META.selection.maxAltM, s.id);
    assert.ok(miss.reduce((a, b) => a + b, 0) <= 96432 * META.selection.maxMissingShare, s.id);
    assert.ok(Math.max(...miss) <= META.selection.maxMissingPerYear, s.id);
    assert.ok(s.fileFrom <= META.selection.fromDate, s.id);
    assert.ok(s.bins.every((b) => b.t < META.maxTempC && b.h > 0));
    const hours = s.bins.reduce((a, b) => a + b.h, 0);
    assert.ok(hours > 6500 && hours < 8784, `${s.id}: ${hours} h unter 22 °C`);
  }
  for (const r of META.rejected) assert.ok(!DE.stations[r.id], r.name);
});

test('Rechengrenze 22 °C deckt alle Modell-Innentemperaturen ab', () => {
  const maxProfile = Math.max(...Object.values(CFG.building.profiles).map((p) => p.indoorTempC), CFG.building.access.unheatedTempC);
  assert.ok(maxProfile <= META.maxTempC);
});

test('Gegenprobe Berlin-Tempelhof: bundesweiter 1-K-Datensatz ≈ unabhängiger 0,1-K-Datensatz (< 0,1 %)', () => {
  for (const ti of [12, 15, 17.5, 20, 22]) {
    const p = { openingAreaM2: 0.1, doorGapAreaM2: 0.174, heightM: 17.4, indoorTempC: ti };
    const a = E.heatLossKWh(p, K.datasets['dwd-00433-2015-2025'].bins, mp), b = E.heatLossKWh(p, K.datasets['dwd-de-00433'].bins, mp);
    assert.ok(Math.abs(b / a - 1) < 0.001, `${ti} °C: ${a} / ${b}`);
  }
});

test('Website-Datei: dekodierte Intervalle identisch zur Quelldatei; Metadaten je Datensatz', () => {
  for (const [id, s] of Object.entries(DE.stations)) {
    const d = K.datasets['dwd-de-' + id];
    assert.deepEqual(JSON.parse(JSON.stringify(d.bins)), s.bins, id);
    assert.equal(d.regional, true); assert.deepEqual([...d.period], [2015, 2025]);
    assert.equal(d.missingTotal, Object.values(s.missingPerYear).reduce((a, b) => a + b, 0));
  }
  assert.equal(Object.keys(K.regions).length, 95);
  assert.equal(K.regionalLoaded, true);
});

test('regionale Unterschiede plausibel: kälter in Höhenlagen, wärmer am Oberrhein', () => {
  const L = (plz) => E.modelV2({ ...IN, postcode: plz, access: 'beheizt' }, CFG, K).perShaft.lossOpenKWh;
  assert.ok(L('95444') > L('12685'), 'Hof/Bayreuth (Fichtelberg 655 m) > Berlin');
  assert.ok(L('79098') < L('12685'), 'Freiburg < Berlin');
  assert.ok(L('87435') > L('80331'), 'Kempten > München');
});

// ── Build-Bibliothek ───────────────────────────────────────────
test('weightedBins1K: 1-K-Intervalle, gewichtete Mitteltemperatur, Stunden je Jahr, Grenze 22 °C', () => {
  const y1 = new Map([[1, -0.5], [2, -0.3], [3, 0.2], [4, 22.4]]), y2 = new Map([[1, -0.9], [2, 0.8]]);
  assert.deepEqual(weightedBins1K([y1, y2], 22), [{ t: -0.57, h: 1.5 }, { t: 0.5, h: 1 }]);
});

test('selectStations: nächstgelegene geeignete Station, lückenhafte und zu hohe werden übersprungen', () => {
  const regions = { 36: { centroid: [50.55, 9.68] } };
  const cand = [
    { id: '01526', name: 'Fulda-Horas', lat: 50.57, lon: 9.65, alt: 242, from: '19500101', fileTo: '20251231' },
    { id: '01527', name: 'Wasserkuppe', lat: 50.50, lon: 9.94, alt: 950, from: '19500101', fileTo: '20251231' },
    { id: '04480', name: 'Schlüchtern', lat: 50.3447, lon: 9.5533, alt: 232, from: '20040901', fileTo: '20251231' },
  ];
  const q = { '01526': { missingTotal: 17751, expectedTotal: 96432, missingPerYear: { 2015: 8760 } }, '04480': { missingTotal: 11, expectedTotal: 96432, missingPerYear: { 2015: 6 } } };
  const out = selectStations(regions, cand, (id) => q[id], { maxAltM: 800, fromDate: '20150101', toDate: '20251231', maxMissingShare: 0.02, maxMissingPerYear: 876 });
  assert.equal(out.assign[36].station, '04480');
  assert.deepEqual(out.rejected.map((r) => r.id), ['01526']);
});

test('parseStationList liest die feste Spaltenstruktur der DWD-Stationsliste', () => {
  const txt = 'Stations_id von_datum bis_datum Stationshoehe geoBreite geoLaenge Stationsname Bundesland Abgabe\n----------- --------- ---------\n00433 19510101 20251231             48     52.4676   13.4020 Berlin-Tempelhof                         Berlin                                                                           Frei\n';
  assert.deepEqual(parseStationList(txt), [{ id: '00433', from: '19510101', to: '20251231', alt: 48, lat: 52.4676, lon: 13.402, name: 'Berlin-Tempelhof', state: 'Berlin' }]);
});
