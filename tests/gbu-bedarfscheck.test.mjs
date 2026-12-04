// Prüft die Entscheidungslogik des GBU-Bedarfschecks für alle Antwortkombinationen
// sowie die Einbindung in die Seite (SEO unverändert, Hero-Link, Hinweis).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../assets/js/gbu-bedarfscheck.js', import.meta.url), 'utf8');
const ctx = { window: {} };
vm.runInNewContext(src, ctx);
const B = ctx.window.ElevonIQBedarfscheck;

const GBU = ['current', 'old', 'missing', 'unknown'];
const CYBER = ['yes', 'no', 'unknown'];
const CHANGE = ['yes', 'no', 'unknown'];

// Alle Pfade, die ein Nutzer tatsächlich durchlaufen kann
function allPaths() {
  const out = [];
  for (const gbu of GBU) for (const cyber of CYBER) {
    if (B.needsChangeQuestion({ gbu, cyber })) {
      for (const change of CHANGE) out.push({ gbu, cyber, change });
    } else {
      out.push({ gbu, cyber });
    }
  }
  return out;
}

// Erwartung direkt aus der Vorgabe (Abschnitt 6) abgeleitet
function expected(a) {
  if (a.gbu === 'missing' && a.cyber === 'no') return 'A';
  if (a.change === 'yes') return 'H';
  if (a.gbu === 'unknown' || a.cyber === 'unknown' || a.change === 'unknown') return 'G';
  if (a.gbu === 'old' && a.cyber === 'no') return 'B';
  if (a.gbu === 'current' && a.cyber === 'no') return 'C';
  if (a.gbu === 'missing' && a.cyber === 'yes') return 'D';
  if (a.gbu === 'old' && a.cyber === 'yes') return 'E';
  if (a.gbu === 'current' && a.cyber === 'yes' && a.change === 'no') return 'F';
  throw new Error('nicht abgedeckt: ' + JSON.stringify(a));
}

test('Frage 3 nur, wenn mindestens eine Bewertung vorliegt', () => {
  for (const gbu of GBU) for (const cyber of CYBER) {
    const exp = gbu === 'current' || gbu === 'old' || cyber === 'yes';
    assert.equal(B.needsChangeQuestion({ gbu, cyber }), exp, `${gbu}/${cyber}`);
  }
});

test('jede Antwortkombination liefert das vorgegebene Ergebnis', () => {
  const paths = allPaths();
  assert.equal(paths.length, 28);
  for (const a of paths) {
    const r = B.evaluate(a);
    assert.equal(r.code, expected(a), JSON.stringify(a));
    assert.ok(r.title && r.text && r.button && r.service, JSON.stringify(a));
  }
});

test('Ergebnis F nur bei aktueller GBU, vorhandener Cyber-Bewertung, keine Änderung', () => {
  for (const a of allPaths()) {
    const isF = a.gbu === 'current' && a.cyber === 'yes' && a.change === 'no';
    assert.equal(B.evaluate(a).code === 'F', isF, JSON.stringify(a));
  }
});

test('Unbekannte Angaben werden nie als fehlend gewertet', () => {
  for (const a of allPaths()) {
    const r = B.evaluate(a);
    if (a.gbu === 'unknown') {
      assert.ok(!r.details.some(d => d.startsWith('Gefährdungsbeurteilung: liegt')), JSON.stringify(a));
      assert.notEqual(r.code, 'A'); assert.notEqual(r.code, 'D');
    }
    if (a.cyber === 'unknown') {
      assert.ok(!r.details.some(d => d.startsWith('Cybersecurity-Bewertung: liegt')), JSON.stringify(a));
      assert.notEqual(r.code, 'C'); assert.notEqual(r.code, 'B');
    }
  }
});

test('G benennt bereits erkennbaren Bedarf, wählt aber keine Leistung vor', () => {
  const r = B.evaluate({ gbu: 'missing', cyber: 'unknown' });
  assert.equal(r.code, 'G');
  assert.equal(r.kind, 'none');
  assert.match(r.details.join(' '), /Gefährdungsbeurteilung: liegt nach Ihren Angaben nicht vor/);
  assert.match(r.service, /keine Leistung vorausgewählt/);
  assert.equal(B.evaluate({ gbu: 'unknown', cyber: 'unknown' }).details.length, 0);
});

test('H weist auf konkret fehlende Bewertungen hin', () => {
  const r = B.evaluate({ gbu: 'missing', cyber: 'yes', change: 'yes' });
  assert.equal(r.code, 'H');
  assert.match(r.details.join(' '), /Gefährdungsbeurteilung: liegt nicht vor/);
  assert.equal(r.kind, 'combined');
  const single = B.evaluate({ gbu: 'unknown', cyber: 'yes', change: 'yes' });
  assert.equal(single.code, 'H');
  assert.equal(single.kind, 'single');
});

test('Kombi-Hinweis bei A, B und H mit beiden Themen; Preis nur bei A', () => {
  assert.equal(B.evaluate({ gbu: 'missing', cyber: 'no' }).combined, true);
  assert.equal(B.evaluate({ gbu: 'old', cyber: 'no', change: 'no' }).combined, true);
  assert.equal(B.evaluate({ gbu: 'current', cyber: 'yes', change: 'yes' }).combined, true);
  for (const a of allPaths()) {
    const r = B.evaluate(a);
    if (['C', 'D', 'E', 'F', 'G'].includes(r.code)) assert.equal(r.combined, false, JSON.stringify(a));
    assert.equal(!!r.price, r.code === 'A', JSON.stringify(a));
  }
});

test('Nachrichtenblock enthält alle Angaben und wird bei erneutem Check ersetzt', () => {
  const a = { gbu: 'old', cyber: 'no', change: 'no' };
  const block = B.buildMessageBlock(a, B.evaluate(a));
  for (const s of ['Herkunft: GBU-Bedarfscheck', 'Gefährdungsbeurteilung: Ja, aber', 'Cybersecurity-Bewertung: Nein.',
    'Technische Veränderungen: Nein.', 'Empfohlene Leistung: Überprüfung']) {
    assert.ok(block.includes(s), s);
  }
  const first = B.mergeMessage('Bitte Termin im Januar.', block);
  const b2 = B.buildMessageBlock({ gbu: 'missing', cyber: 'no' }, B.evaluate({ gbu: 'missing', cyber: 'no' }));
  const second = B.mergeMessage(first, b2);
  assert.equal(second.split('Herkunft: GBU-Bedarfscheck').length, 2);
  assert.ok(second.includes('Bitte Termin im Januar.'));
  assert.ok(second.includes('Technische Veränderungen: nicht abgefragt'));
});

test('Seite: Abschnitt unter dem Hero, Hero-Link verbunden, SEO unverändert', () => {
  const html = readFileSync(new URL('../einzelleistungen/gefaehrdungsbeurteilung/index.html', import.meta.url), 'utf8');
  const hero = html.indexOf('<!-- HERO -->');
  const check = html.indexOf('id="bedarfscheck"');
  const next = html.indexOf('<!-- BEISPIEL GBU KACHELN -->');
  assert.ok(hero < check && check < next);
  assert.match(html, /<a href="#bedarfscheck" class="btn-secondary">Kostenlos Bedarf pr&#252;fen<\/a>/);
  assert.match(html, /Jetzt beauftragen/);
  assert.match(html, /<title>Gef&#228;hrdungsbeurteilung Aufzug ab 649 &#x20AC; \| ElevonIQ<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/elevoniq.de\/einzelleistungen\/gefaehrdungsbeurteilung\/">/);
  assert.doesNotMatch(html, /noindex/);
  assert.match(html, /keine gesetzliche Ablauffrist/);
  assert.match(html, /assets\/js\/gbu-bedarfscheck\.js/);
});

test('Einzelleistungen: Button-Texte, Leistungsbezeichnung, Kombileistung bei Bedarf an beiden', () => {
  const c = B.evaluate({ gbu: 'current', cyber: 'no', change: 'no' });
  assert.equal(c.code, 'C'); assert.equal(c.button, 'Cybersecurity anfragen');
  assert.equal(c.kind, 'single'); assert.match(c.service, /Cybersecurity-Bewertung \(Einzelleistung\)/);
  const d = B.evaluate({ gbu: 'missing', cyber: 'yes', change: 'no' });
  assert.equal(d.code, 'D'); assert.equal(d.button, 'Gefährdungsbeurteilung anfragen');
  assert.match(d.service, /Gefährdungsbeurteilung \(Einzelleistung/);
  for (const a of allPaths()) {
    const r = B.evaluate(a);
    if (r.kind === 'single') assert.match(r.service, /Einzelleistung/, JSON.stringify(a));
    if (r.kind === 'combined') assert.doesNotMatch(r.service, /Einzelleistung/, JSON.stringify(a));
    if (r.code === 'A' || r.code === 'B') assert.equal(r.button, 'Jetzt Kombileistung beauftragen');
    assert.equal(!!r.price, r.code === 'A'); // keine neuen Preise
  }
  const hSingle = B.evaluate({ gbu: 'unknown', cyber: 'yes', change: 'yes' });
  assert.match(hSingle.service, /Einzelleistung: Cybersecurity-Bewertung/);
  assert.match(B.SINGLE_NOTE, /Vorhandene Unterlagen können berücksichtigt werden/);
  assert.match(B.SINGLE_NOTE, /Preis wird nach Prüfung des Leistungsumfangs festgelegt/);
  assert.doesNotMatch(B.SINGLE_NOTE, /€/);
});

test('Seite: Hinweis unter der Preisbox, Preisbox unverändert', () => {
  const html = readFileSync(new URL('../einzelleistungen/gefaehrdungsbeurteilung/index.html', import.meta.url), 'utf8');
  const box = html.indexOf('class="price-box price-box--coral"');
  const hint = html.indexOf('class="price-box-hint"');
  const end = html.indexOf('</section>', box);
  assert.ok(box > 0 && hint > box && hint < end);
  assert.equal((html.match(/class="price-box[ "]/g) || []).length, 1);
  assert.match(html, /<span class="price-row__value">im Paket enthalten<\/span>/);
});
