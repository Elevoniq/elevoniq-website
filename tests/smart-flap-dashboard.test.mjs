// SMART FLAP Ergebnis-Dashboard: Diagramm-Arithmetik, Einbindung, Darstellungsregeln.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ctx = { window: {} };
for (const f of ['config', 'climate-data', 'climate-dwd-de', 'energy', 'commercial', 'charts', 'quick-check']) vm.runInNewContext(read(`assets/js/smart-flap/${f}.js`), ctx);
const Ch = ctx.window.ElevonIQSmartFlapCharts, Q = ctx.window.ElevonIQSmartFlapCheck, CFG = ctx.window.ElevonIQSmartFlapConfig;
const QC = read('assets/js/smart-flap/quick-check.js');
const block = QC.slice(QC.indexOf('function v2Block'), QC.indexOf("function pct(x)"));
const dashSrc = QC.slice(QC.indexOf('// ── Ergebnis-Dashboard'), QC.indexOf("function pct(x)"));

test('Achsen: runde Schritte, enthalten immer 0 und den Wertebereich', () => {
  for (const [lo, hi] of [[-6490, 17339], [-10550, -6490], [-19470, 52018], [0, 12420], [-6490, 0]]) {
    const s = Ch.niceScale(lo, hi, 6);
    assert.ok(s.min <= Math.min(0, lo) && s.max >= Math.max(0, hi), `${lo}/${hi}`);
    assert.ok(s.ticks.includes(0));
    const m = s.step / 10 ** Math.floor(Math.log10(s.step));
    assert.ok([1, 2, 2.5, 5, 10].some((x) => Math.abs(x - m) < 1e-9), String(s.step));
    assert.ok(s.ticks.length <= 8);
  }
});

test('Amortisationskurve: Jahr 0 = −Investition, linear kumuliert, Schnittpunkt und Stand nach Horizont', () => {
  const pts = Ch.cumulative(6490, 754, 15);
  assert.equal(pts.length, 16);
  assert.deepEqual(JSON.parse(JSON.stringify(pts[0])), { t: 0, v: -6490 });
  assert.equal(pts[15].v, -6490 + 754 * 15);
  assert.ok(Math.abs(Ch.breakEven(6490, 754, 15) - 6490 / 754) < 1e-12);
  assert.equal(Ch.breakEven(6490, 754, 5), null, 'nach dem Zeitraum');
  assert.equal(Ch.breakEven(6490, 0, 20), null);
  assert.equal(Ch.breakEven(6490, -238, 20), null, 'negative Nettoeinsparung');
  assert.equal(Ch.balanceAt(6490, -238, 15), -6490 - 238 * 15);
  assert.deepEqual([5, 10, 15, 20].map(Ch.xTickStep), [1, 2, 5, 5]);
});

test('Diagramme nutzen die berechneten Werte: Amortisationspunkt = statische Amortisation aus compute()', () => {
  const r = Q.compute({ buildingType: 'wohnen', floors: 6, elevators: 3, postcode: '12685', carrier: 'erdgas' }, { modelActive: true }).individual;
  for (const [k, p] of [['high', 'best'], ['base', 'base'], ['low', 'worst']]) {
    const be = Ch.breakEven(r.investmentTotal, r.net.total[k], 30);
    if (r.payback[p].status === 'ok') assert.ok(Math.abs(be - r.payback[p].years) < 1e-9, k);
  }
  assert.match(dashSrc, /investment: I, series: series/);
  assert.match(dashSrc, /var I = ind\.investmentTotal;/, 'mehrere Aufzüge: Gesamtinvestition');
  assert.match(dashSrc, /gross = ind\.gross\.total\[k\], extra = CFG\.commercial\.annualServiceNet \* units, net = ind\.net\.total\[k\]/);
});

test('Einbindung: eigene schlanke Diagrammdatei ohne externe Bibliothek, vor quick-check.js geladen', () => {
  const html = read('laufende-betreuung/smart-flap/index.html');
  const a = html.indexOf('smart-flap/charts.js" defer'), b = html.indexOf('smart-flap/quick-check.js" defer');
  assert.ok(a > 0 && a < b);
  const charts = read('assets/js/smart-flap/charts.js');
  assert.doesNotMatch(charts, /import |require\(|https?:\/\/(?!www\.w3\.org)/);
  assert.ok(statSync(new URL('../assets/js/smart-flap/charts.js', import.meta.url)).size < 12000);
  assert.match(charts, /role: 'img', 'aria-labelledby'/);
  assert.match(charts, /svg\('title'[\s\S]*svg\('desc'/);
});

test('Darstellungsregeln: Reihenfolge der Kennzahlen, CTA nach Kennzahlen, Tabellen nur in den Details', () => {
  const order = ['energyKpi', 'costKpi', 'invKpi', 'payKpi'];
  assert.match(block, /\[energyKpi, costKpi, invKpi, payKpi\]/);
  assert.ok(block.indexOf("className: 'btn-primary sf-dash__cta', text: ctaText(i)") > block.indexOf(order.join(', ')));
  assert.doesNotMatch(dashSrc, /table\(/);
  assert.doesNotMatch(dashSrc, /Durchflussbeiwert|Cd /);
  assert.match(dashSrc, /Keine statistische Wahrscheinlichkeit/);
  assert.match(QC, /var CTA_SINGLE = 'Jetzt kostenlos Potenzial besprechen';/);
  assert.match(QC, /className: 'btn-primary sf-check__cta', text: ctaText\(r\.input\)/, 'CTA am Ende');
});

test('CO₂ nur numerisch bei bekanntem Energieträger mit Emissionsfaktor', () => {
  const C = (carrier) => Q.compute({ buildingType: 'wohnen', floors: 6, elevators: 1, postcode: '12685', carrier }, { modelActive: true }).individual;
  assert.ok(C('erdgas').co2 && C('erdgas').co2.low.gPerKWh === 240);
  assert.equal(C(undefined).co2, null);
  assert.equal(C('fernwaerme').co2, null);
  assert.equal(C('strom').co2, null, 'Wärmepumpe: keine Endenergie ohne Effizienz');
  assert.match(dashSrc, /if \(ind\.co2 && ind\.co2\.low\.available\)/);
});

test('Zusätzliche Vorteile ohne Einspar- oder Wertbeträge', () => {
  const ben = QC.slice(QC.indexOf('function benefitsCard'), QC.indexOf('function v2Block'));
  assert.match(ben, /Bedarfsorientierte Instandhaltung[\s\S]*Digitale Anlagenüberwachung[\s\S]*Immobilienwirtschaftlicher Nutzen[\s\S]*ESG-Potenzial/);
  assert.doesNotMatch(ben.replace(/'Ohne zusätzliche Einspar- oder Wertbeträge[^']*'/, ''), /€|kWh|\d+\s?%/);
});

test('Übergabe enthält Nettoeinsparung und CO₂ mit Faktor', () => {
  const r = Q.compute({ buildingType: 'wohnen', floors: 6, elevators: 1, postcode: '12685', carrier: 'erdgas' }, { modelActive: true });
  const t = Q.summaryLines(r, 'hero').join('\n');
  assert.match(t, /Nettoeinsparung nach Betreuung je Aufzug: [\d.]+ € – [\d.]+ €\/Jahr \(gebäudetypisch [\d.]+ €\)/);
  assert.match(t, /CO₂-Einsparpotenzial: [\d,]+ – [\d,]+ t\/Jahr \(Erdgas, 240 g\/kWh, GEG/);
  assert.ok(t.length < 4000, String(t.length));
});
