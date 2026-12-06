// SMART FLAP: empirische Referenzfälle (GWH/EBZ 2023, Lufthansa Technik 2011, EBZ 2025) und
// Kundenergebnis (gebäudetypisches Szenario, mehrere Aufzüge, vorhandene Klappe, unwirtschaftliche Fälle).
// Vergleiche, keine Kalibrierung: die Tests halten Befunde fest und schützen die Ergebnislogik.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { GWH, LUFTHANSA, EBZ2025, BASE, ifeuPowerW } from '../scripts/model/referenzfaelle.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ctx = { window: {} };
for (const f of ['config', 'climate-data', 'climate-dwd', 'climate-dwd-de', 'energy', 'commercial', 'quick-check']) vm.runInNewContext(read(`assets/js/smart-flap/${f}.js`), ctx);
const CFG = ctx.window.ElevonIQSmartFlapConfig, E = ctx.window.ElevonIQSmartFlapEnergy, Q = ctx.window.ElevonIQSmartFlapCheck, K = ctx.window.ElevonIQSmartFlapClimate;
const mp = CFG.energy.modelParameters;
const FFM = JSON.parse(read('assets/data/climate/reference/gwh-heizperiode-2022-23.json'));
const B = GWH.building;
const gwhLoss = (ti, cd, id = '01424') => E.heatLossKWh({ openingAreaM2: B.openingM2, cdOpening: cd, doorGapAreaM2: B.stops * mp.doorGapAreaPerStopM2.valueM2, heightM: B.shaftHeightM, indoorTempC: ti }, FFM.stations[id].bins, mp);

// ── Datengrundlage ─────────────────────────────────────────────
test('Klimadaten GWH-Heizperiode 01.10.2022–30.04.2023: zwei Frankfurter DWD-Stationen vollständig', () => {
  assert.equal(FFM.expectedHours, 5088);
  for (const s of Object.values(FFM.stations)) {
    assert.equal(s.bins.reduce((a, b) => a + b.h, 0), 5088);
    assert.equal(s.missingHours, 0);
  }
  assert.equal(FFM.stations['01424'].meanC, 7.69);
  assert.equal(FFM.stations['01420'].meanC, 7.34);
});

test('Referenzwerte GWH Kap. 4.4: vermiedene Nutzwärme = Verlust offen − Verlust mit Klappe', () => {
  const { BGR6, BGR26 } = GWH.cases;
  assert.equal(BGR6.lossOpenKWh - BGR6.lossWithFlapKWh, BGR6.avoidedKWh);
  // Studie: 4.306 kWh (Tabelle 3); 5.280 − 976 = 4.304 → Rundungsdifferenz der gerundeten Einzelwerte („ca.“)
  assert.ok(Math.abs(BGR26.lossOpenKWh - BGR26.lossWithFlapKWh - BGR26.avoidedKWh) <= 5);
  assert.match(GWH.heatingPeriod, /01\.10\.2022–30\.04\.2023/);
});

test('vermiedene Anteile 82–92 % stützen die Größenordnung der Schließszenarien (kein Beleg für Schließzeiten)', () => {
  const shares = Object.values(GWH.cases).map((c) => c.avoidedKWh / c.lossOpenKWh);
  assert.ok(Math.abs(shares[0] - 0.92) < 0.005 && Math.abs(shares[1] - 0.816) < 0.005, String(shares));
  const sc = CFG.energy.modelV2.scenarios.map((s) => s.closedShare);
  assert.ok(shares.every((x) => x >= Math.min(...sc) - 0.01 && x <= Math.max(...sc)));
});

// ── Modellvergleich (Befunde festhalten) ───────────────────────
test('Hilfsformel für Punktvergleiche entspricht dem Website-Modell', () => {
  const p = { openingM2: 0.11, doorGapM2: 0.29, heightM: 30, indoorC: 19.3, outdoorC: 5 };
  const site = E.heatLossKWh({ openingAreaM2: 0.11, doorGapAreaM2: 0.29, heightM: 30, indoorTempC: 19.3 }, [{ t: 5, h: 1 }], mp);
  assert.ok(Math.abs(ifeuPowerW(p) / 1000 - site) < 1e-9);
});

test('GWH BGR 6: ifeu-Formel mit gemessener Schachttemperatur liegt um mehr als Faktor 2 über der Messung', () => {
  const m = GWH.cases.BGR6.lossOpenKWh;
  assert.ok(gwhLoss(GWH.cases.BGR6.shaftTempC, 1) / m > 3, 'Cd 1,00, 19,3 °C');
  assert.ok(gwhLoss(GWH.cases.BGR6.shaftTempC, 0.61) / m > 2, 'auch mit Cd 0,61');
  assert.ok(gwhLoss(GWH.cases.BGR6.ductTempC, 0.61) / m > 1.5, 'auch mit Kanaltemperatur 17,8 °C');
  // Größenordnung der Messung nur mit niedriger wirksamer Temperatur (12 °C)
  const at12 = [1, 0.8, 0.61].map((cd) => gwhLoss(12, cd) / m);
  assert.ok(at12.some((x) => x > 0.85 && x < 1.15), String(at12));
});

test('GWH Kap. 4.5: Rechentool 2005 liegt über der Messung (Faktor > 2 auf das Jahr)', () => {
  assert.ok(GWH.tool2005.annualKWh / GWH.cases.BGR6.lossOpenKWh > 2);
  assert.match(GWH.tool2005.finding, /deutlich über den gemessenen/);
});

test('Lufthansa Technik (Büro, beheiztes Treppenhaus 22 °C): ifeu-Formel mit Cd 0,80–1,00 innerhalb ±10 % der Messung', () => {
  const L = LUFTHANSA;
  const p = (cd) => ifeuPowerW({ openingM2: L.openingM2, doorGapM2: L.doors * mp.doorGapAreaPerStopM2.valueM2, heightM: L.shaftHeightM, indoorC: L.indoorTempC, outdoorC: L.meanOutdoorC, cd }) / 1000;
  for (const cd of [0.8, 1]) assert.ok(Math.abs(p(cd) / L.powerKW - 1) <= 0.10, `Cd ${cd}: ${p(cd)} kW`);
  assert.ok(p(0.61) / L.powerKW < 0.8, 'konservative Variante deutlich darunter');
});

test('Kundenspanne für ein BGR-6-ähnliches Gebäude enthält den GWH-Wert; BGR 26 (saniert) liegt darunter – dokumentiert, nicht angepasst', () => {
  const r = E.modelV2({ buildingType: 'wohnen', floors: 10, elevators: 1, postcode: '60437', capacity: '1000', carrier: 'erdgas' }, CFG, K);
  assert.equal(r.climate.id, 'dwd-de-01424');
  assert.ok(r.range.low.usefulSavedKWh <= GWH.cases.BGR6.avoidedKWh && GWH.cases.BGR6.avoidedKWh <= r.range.high.usefulSavedKWh);
  assert.ok(GWH.cases.BGR26.avoidedKWh < r.range.low.usefulSavedKWh);
  const typ = r.range.base.usefulSavedKWh;
  assert.ok(typ > GWH.cases.BGR26.avoidedKWh && typ < GWH.cases.BGR6.avoidedKWh, `gebäudetypisch ${typ} zwischen BGR 26 und BGR 6`);
});

test('EBZ 2025: gebäudetypisches Szenario liegt im rechnerischen EBZ-Bereich bei 90 % Schließanteil', () => {
  const r = E.modelV2({ buildingType: 'wohnen', floors: 6, elevators: 1, postcode: '12685', carrier: 'erdgas' }, CFG, K);
  const t = r.range.base.usefulSavedKWh;
  assert.ok(t >= EBZ2025.usefulLowKWh * 0.9 && t <= EBZ2025.usefulHighKWh * 0.9, String(t));
});

test('B.A.S.E. als theoretische Vergleichsrechner geführt, noch nicht ausgewertet', () => {
  assert.equal(BASE.kind, 'theoretischer Vergleichsrechner');
  assert.equal(BASE.cases.length, 3);
});

// ── Kundenergebnis ─────────────────────────────────────────────
const IN = { buildingType: 'wohnen', floors: 6, elevators: 1, postcode: '12685', carrier: 'erdgas' };
const C = (x) => Q.compute({ ...IN, ...x }, { modelActive: true }).individual;

test('gebäudetypisches Szenario: kein arithmetisches Mittel, abhängig von Gebäudetyp und Zugängen, zwischen den Grenzen', () => {
  const w = C({}), h = C({ buildingType: 'hotel', floors: 8 });
  for (const r of [w, h]) {
    const e = r.finalEnergy.total;
    assert.ok(e.low <= e.base && e.base <= e.high);
    assert.notEqual(Math.round(e.base), Math.round((e.low + e.high) / 2));
  }
  assert.equal(w.details.range.base.indoorTempC, 12, 'Wohnen: unbeheiztes Treppenhaus typisch');
  assert.equal(h.details.range.base.indoorTempC, 20, 'Hotel: beheizte Flure typisch');
  assert.equal(C({ access: 'treppenhaus', buildingType: 'hotel', floors: 8 }).details.range.base.indoorTempC, 12, 'Angabe geht vor');
  assert.equal(w.details.range.base.cd, 0.8); assert.equal(w.details.range.base.closedShare, 0.9);
  assert.equal(w.details.range.wide, true);
  assert.equal(C({ access: 'treppenhaus' }).details.range.wide, false, 'Angabe verengt die Spanne unter Faktor 1,5');
  assert.equal(C({ access: 'beheizt', buildingType: 'buero' }).details.range.wide, false);
});

test('mehrere Aufzüge: Amortisation aus der Investition aller Anlagen gegen die Gesamteinsparung', () => {
  const one = C({}), three = C({ elevators: 3 });
  assert.equal(three.units, 3);
  assert.equal(three.investmentTotal, 3 * CFG.commercial.installationNet);
  assert.ok(Math.abs(three.finalEnergy.total.high - 3 * one.finalEnergy.total.high) < 1e-6);
  const net = three.net.total.high, exp = three.investmentTotal / net;
  assert.ok(Math.abs(three.payback.best.years - exp) < 1e-9);
  assert.ok(Math.abs(net - 3 * one.net.perShaft.high) < 1e-6, 'Betreuung je Anlage berücksichtigt');
  assert.match(read('assets/js/smart-flap/quick-check.js'), /'netto für ' \+ units \+ ' Anlagen \(je ab '/);
});

test('vorhandene verschließbare Klappe: keine erneute vollständige Einsparung', () => {
  const r = Q.compute({ ...IN, ventilation: 'ja' }, { modelActive: true });
  assert.equal(r.energy.available, false);
  assert.equal(r.energy.reason, 'existing_closable');
  assert.notEqual(r.individual && r.individual.kind, 'v2');
  assert.match(read('assets/js/smart-flap/quick-check.js'), /Ist bereits eine verschließbare Klappe vorhanden, fällt die Einsparung deutlich geringer aus\./);
});

test('unwirtschaftliche Szenarien: keine negative oder irreführende Amortisation', () => {
  const r = C({ floors: 2, energyPrice: '0,06' });
  for (const k of ['best', 'base', 'worst']) { assert.ok(r.payback[k].years === null || r.payback[k].years > 0); }
  assert.equal(r.payback.best.status, 'not_positive');
  const qc = read('assets/js/smart-flap/quick-check.js');
  assert.match(qc, /return 'unter diesen Annahmen nicht wirtschaftlich';/);
  assert.match(qc, /if \(p\.best\.status === 'ok'\) return 'ab ca\. '/);
  assert.doesNotMatch(qc, /years\(p\.best\) \+ ' bis ' \+ years\(p\.worst\)/);
});

test('Kennzeichnung: modellbasierte Orientierung, kein statistisches Konfidenzintervall; Technik nur in den Details', () => {
  const qc = read('assets/js/smart-flap/quick-check.js');
  assert.match(qc, /modellbasierte Orientierung aus unterschiedlichen Modellannahmen, kein statistisches Konfidenzintervall/);
  const block = qc.slice(qc.indexOf('function v2Block'), qc.indexOf('function v2ModelDetails'));
  assert.doesNotMatch(block, /Durchflussbeiwert|Cd /, 'keine technischen Parameter in der Kundenansicht');
});

test('Hero: Bilderspalte schrumpft mit, kein Überstand', () => {
  const html = read('laufende-betreuung/smart-flap/index.html');
  assert.match(html, /\.hero-split \{ display:grid; grid-template-columns:minmax\(0,1fr\) min\(560px,50%\);/);
  assert.match(html, /\.hero-split > \* \{ min-width:0; \}/);
  assert.match(html, /\.hero-split h1 \{ overflow-wrap:break-word; hyphens:auto; \}/);
});

test('Machbarkeitsstudie: Anrechnung eindeutig formuliert, Nutzen auch ohne Installation', () => {
  const html = read('laufende-betreuung/smart-flap/index.html');
  assert.doesNotMatch(html, /anrechenbar|Anrechnung möglich|kann bei anschließender Beauftragung/);
  assert.match(html, /So oder so gut investiert/);
  assert.match(html, /Die 1\.499 € werden angerechnet\. Die Studie kostet Sie dann nichts zusätzlich\./);
  assert.match(html, /Sie entscheiden sich dagegen:<\/strong> Zustandsbericht, 360°-Visualisierung und Einsparberechnung bleiben bei Ihnen/);
  const qc = read('assets/js/smart-flap/quick-check.js');
  assert.match(qc, /Machbarkeitsstudie ' \+ eur\(r\.investment\.study\) \+ ' wird bei Beauftragung angerechnet'/);
  assert.doesNotMatch(qc, /anrechenbar/);
});
