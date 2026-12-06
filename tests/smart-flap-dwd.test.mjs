// DWD-Aufbereitung (scripts/dwd/lib.mjs): ZIP lesen, Stundenwerte parsen,
// fehlende Messwerte erkennen, verlustfreie 0,1-K-Intervalle, Ausgabe für die Website.
// Dazu der EBZ-Vergleich (scripts/model/ebz-vergleich.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import vm from 'node:vm';
import { unzipEntry, parseDwdHourly, toBins, renderClimateJs, hoursInYear } from '../scripts/dwd/lib.mjs';
import { runComparison, EBZ, VARIANTS } from '../scripts/model/ebz-vergleich.mjs';

function makeZip(files, method = 8) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const raw = Buffer.from(content, 'latin1');
    const data = method === 8 ? zlib.deflateRawSync(raw) : raw;
    const nameBuf = Buffer.from(name, 'latin1');
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(method, 10); c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    parts.push(local, nameBuf, data); central.push(c, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

const HEAD = 'STATIONS_ID;MESS_DATUM;QN_9;TT_TU;RF_TU;eor';
const row = (d, t) => `  433;${d};    3;${t};  80.0;eor`;

test('Schaltjahr 2024 hat 8.784 Stunden, 2023 hat 8.760', () => {
  assert.equal(hoursInYear(2024), 8784);
  assert.equal(hoursInYear(2023), 8760);
});

test('ZIP: Produktdatei wird gefunden und entpackt (deflate und stored)', () => {
  for (const method of [8, 0]) {
    const zip = makeZip([['Metadaten_Geographie_00433.txt', 'x'], ['produkt_tu_stunde_19510101_20241231_00433.txt', HEAD + '\n' + row('2024010100', '1.5')]], method);
    const e = unzipEntry(zip, (n) => /^produkt_tu_stunde_/.test(n));
    assert.match(e.name, /produkt_tu_stunde_/);
    assert.match(e.data.toString('latin1'), /2024010100/);
  }
  assert.throws(() => unzipEntry(Buffer.from('kein zip'), () => true), /Kein gültiges ZIP/);
});

test('Parser: Jahr gefiltert, Fehlwerte −999 und fehlende Stunden erkannt und als Bereiche dokumentiert', () => {
  const lines = [HEAD, row('2023123123', '0.0'), row('2024010100', '1.5'), row('2024010101', '-999'), row('2024010103', '2.1'), row('2024010104', '-3.4')];
  const p = parseDwdHourly(lines.join('\n'), 2024);
  assert.equal(p.station, '00433');
  assert.equal(p.expectedHours, 8784);
  assert.equal(p.presentHours, 3);
  assert.equal(p.invalidValues, 1);
  assert.equal(p.missingHours, 8784 - 3);
  assert.deepEqual(p.missingRanges[0], { from: '2024-01-01T01:00Z', to: '2024-01-01T02:00Z', hours: 2 });
  assert.equal(p.missingRanges[1].from, '2024-01-01T05:00Z');
  assert.equal(p.missingRanges[1].to, '2024-12-31T23:00Z');
});

test('0,1-K-Intervalle sind verlustfrei (Summe der Stunden, exakte Temperaturen)', () => {
  const vals = new Map([[1, 1.5], [2, 1.5], [3, -3.4], [4, 0.1], [5, 0.1]]);
  const bins = toBins(vals);
  assert.deepEqual(bins, [{ t: -3.4, h: 1 }, { t: 0.1, h: 2 }, { t: 1.5, h: 2 }]);
  assert.equal(bins.reduce((a, b) => a + b.h, 0), vals.size);
});

test('erzeugte climate-dwd.js registriert Datensätze, die das Modell verwenden kann', () => {
  const js = renderClimateJs([{ id: 'dwd-00433-2024', label: 'Berlin-Tempelhof (DWD 00433), 2024', source: 'DWD', sourceUrl: 'https://opendata.dwd.de/', kind: 'measured-year',
    station: '00433', year: 2024, presentHours: 8780, expectedHours: 8784, missingHours: 4, bins: [{ t: 0, h: 8780 }] }]);
  const ctx = { window: {} };
  vm.runInNewContext(js, ctx);
  const d = ctx.window.ElevonIQSmartFlapClimate.datasets['dwd-00433-2024'];
  assert.equal(d.regional, true); assert.equal(d.missingHours, 4); assert.equal(d.totalHours, 8780);
});

test('EBZ-Vergleich: Varianten der unbekannten Objektparameter, keine Modellanpassung', () => {
  assert.deepEqual([EBZ.lowKWh, EBZ.highKWh, EBZ.openingM2], [5398, 8247, 0.10]);
  const rows = runComparison(['eu813', 'dwd-00433-2024']);
  const eu = rows.filter((r) => r.dataset === 'eu813');
  assert.equal(eu.length, VARIANTS.stops.length * VARIANTS.floorHeightM.length * VARIANTS.indoorTempC.length);
  assert.ok(rows.some((r) => r.dataset === 'dwd-00433-2024'), 'Berlin 2024 wird mitgeprüft (fehlend oder gerechnet)');
  // dokumentierter Befund mit EU-Referenzklima: alle Varianten über dem EBZ-Bereich
  assert.ok(eu.every((r) => r.kWh > EBZ.highKWh));
});

test('Sensitivitätsanalyse: alle geforderten Parameter, identische Gebäudeparameter, Grundfall reproduzierbar', async () => {
  const { report, lossOpen, avoidable, BASE } = await import('../scripts/model/sensitivitaet.mjs');
  const r = report();
  for (const s of ['Innentemperatur', 'Türspaltfläche je Haltestelle', 'Wirksame Schachtöffnung', 'Durchflussbeiwerte', 'Wirksame Höhe', 'Restleckage', 'vermeidbare Nutzwärme', 'Endenergieeinsparung']) assert.ok(r.includes(s), s);
  for (const t of ['12 °C', '14 °C', '15 °C', '16 °C', '18 °C', '20 °C', '0,015 m²', '0,020 m²', '0,029 m²']) assert.ok(r.includes(t), t);
  assert.equal(BASE.stops, 6); assert.equal(BASE.openingAreaM2, 0.10);
  assert.equal(Math.round(lossOpen({}, 'dwd-00433-2024')), 11310);
  assert.equal(Math.round(lossOpen({}, 'eu813')), 14212);
  assert.ok(Math.abs(avoidable({}, 'dwd-00433-2024', 0.9, 0) - 0.9 * lossOpen({}, 'dwd-00433-2024')) < 1e-9);
  assert.ok(avoidable({}, 'dwd-00433-2024', 0.9, 0.2) < avoidable({}, 'dwd-00433-2024', 0.9, 0));
});
