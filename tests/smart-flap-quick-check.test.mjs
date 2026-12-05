// SMART FLAP Quick Check V1: Berechnungslogik (Grenzfälle), Trennung Energie/Kaufmännisch,
// Übergabetext und Einbindung in die Seite (SEO, CTAs, keine verbotenen Aussagen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const FILES = ['config', 'energy', 'commercial', 'quick-check'].map((f) => `assets/js/smart-flap/${f}.js`);

function load(mutateConfig) {
  const ctx = { window: {} };
  vm.runInNewContext(read(FILES[0]), ctx);
  if (mutateConfig) mutateConfig(ctx.window.ElevonIQSmartFlapConfig);
  for (const f of FILES.slice(1)) vm.runInNewContext(read(f), ctx);
  return ctx.window;
}

const W = load();
const CFG = W.ElevonIQSmartFlapConfig;
const C = W.ElevonIQSmartFlapCommercial;
const E = W.ElevonIQSmartFlapEnergy;
const Q = W.ElevonIQSmartFlapCheck;
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} ${a} != ${b}`);

const BASE = { buildingType: 'wohnen', floors: 6, elevators: 1, postcode: '10115', usage: 'eigen' };

// ── Kaufmännische Formeln ──────────────────────────────────────
test('Formeln: Brutto = kWh × Preis, Netto = Brutto − Zusatzkosten, Amortisation = Invest / Netto', () => {
  assert.equal(C.grossSavings(10000, 0.16), 1600);
  assert.equal(C.netSavings(1600, 399), 1201);
  close(C.staticPayback(7900, 1201, 30).years, 7900 / 1201);
  assert.equal(C.staticPayback(7900, 1201, 30).status, 'ok');
});

test('nicht positive Nettoeinsparung: keine Amortisationszeit', () => {
  for (const net of [0, -1, -5000]) {
    const p = C.staticPayback(7900, net, 30);
    assert.equal(p.years, null);
    assert.equal(p.status, 'not_positive');
  }
  // kleines Szenario bei niedrigem Preis → Netto negativ
  const r = Q.compute({ ...BASE, energyPrice: 0.05 });
  const s = r.scenarios.find((x) => x.savedFinalEnergyKWh === 4000);
  assert.ok(s.net < 0);
  assert.equal(s.payback.status, 'not_positive');
  assert.equal(Q.format.years(s.payback), 'keine Amortisation');
});

test('Amortisation über Obergrenze wird nicht als Zahl ausgegeben', () => {
  const p = C.staticPayback(7900, 100, CFG.commercial.paybackDisplayCapYears);
  assert.equal(p.status, 'over_cap');
  assert.match(Q.format.years(p), /^mehr als \d+ Jahre$/);
});

test('ungültige Eingaben in Formeln liefern null bzw. invalid statt Zahlen', () => {
  assert.equal(C.grossSavings(NaN, 0.16), null);
  assert.equal(C.grossSavings(-1, 0.16), null);
  assert.equal(C.netSavings(null, 399), null);
  assert.equal(C.staticPayback(NaN, 100).status, 'invalid');
  assert.equal(C.threshold(7900, 0, 399, 0.16), null);
  assert.equal(C.threshold(7900, 10, 399, 0), null);
});

test('Gesamtinvestition: Machbarkeitsstudie wird bei Anrechnung nicht doppelt gezählt', () => {
  const inv = C.investment(CFG.commercial);
  assert.equal(inv.installation, 7900);
  assert.equal(inv.study, 1499);
  assert.equal(inv.total, 7900);
  const noCredit = C.investment({ ...CFG.commercial, feasibilityCreditedOnInstallation: false });
  assert.equal(noCredit.total, 7900 + 1499);
});

test('Schwellenberechnung je Horizont exakt', () => {
  const r = Q.compute(BASE);
  const t10 = r.thresholds.find((t) => t.years === 10);
  close(t10.requiredNet, 790);
  close(t10.requiredGross, 790 + 399);
  close(t10.requiredFinalEnergyKWh, (790 + 399) / 0.16);
  assert.deepEqual(r.thresholds.map((t) => t.years), CFG.commercial.paybackHorizonsYears);
});

test('Wartungseinsparungen standardmäßig 0 €, Zusatzkosten = Betreuung', () => {
  assert.equal(CFG.commercial.annualMaintenanceSavingsNet, 0);
  assert.equal(C.annualExtraCosts(CFG.commercial), 399);
});

// ── Energiepreis ───────────────────────────────────────────────
test('Energiepreis: Standard 0,16 €/kWh, änderbar, unplausible Werte fallen zurück', () => {
  assert.equal(Q.compute(BASE).price, 0.16);
  assert.equal(Q.compute(BASE).priceUsedDefault, true);
  assert.equal(Q.compute({ ...BASE, energyPrice: 0.3 }).price, 0.3);
  for (const bad of [0, -0.1, 5, NaN, 'abc']) {
    const r = Q.compute({ ...BASE, energyPrice: bad });
    assert.equal(r.price, 0.16, String(bad));
    assert.ok(r.hints.some((h) => /Energiepreis/.test(h)), String(bad));
  }
});

// ── Energiemodell ──────────────────────────────────────────────
test('ohne freigegebenes Modell keine objektbezogene Prognose', () => {
  assert.equal(CFG.energy.modelReleased, false);
  const r = Q.compute(BASE);
  assert.equal(r.energy.available, false);
  assert.equal(r.individual, null);
  assert.ok(Q.summaryLines(r).some((l) => /nicht freigegeben/.test(l)));
});

test('freigegebenes Modell: individuelle Spanne; ungültige Modellausgabe wird verworfen', () => {
  const ok = load((cfg) => {
    cfg.energy.modelReleased = true;
    cfg.energy.model = { id: 'TEST', version: '1', estimate: () => ({ savedFinalEnergyKWh: { low: 5000, high: 9000 } }) };
  }).ElevonIQSmartFlapCheck.compute({ ...BASE, carrier: 'erdgas' });
  assert.equal(ok.energy.available, true);
  assert.equal(ok.individual.gross.low, 800);
  assert.equal(ok.individual.gross.high, 1440);
  close(ok.individual.co2.high.kg, 9000 * 0.24);
  for (const bad of [{ low: 9000, high: 5000 }, { low: -1, high: 2 }, { low: NaN, high: 1 }, null]) {
    const r = load((cfg) => {
      cfg.energy.modelReleased = true;
      cfg.energy.model = { id: 'X', estimate: () => ({ savedFinalEnergyKWh: bad }) };
    }).ElevonIQSmartFlapCheck.compute(BASE);
    assert.equal(r.energy.available, false, JSON.stringify(bad));
    assert.equal(r.individual, null);
  }
  // Modell gesetzt, aber nicht freigegeben → keine Prognose
  const off = load((cfg) => { cfg.energy.model = { id: 'Y', estimate: () => ({ savedFinalEnergyKWh: { low: 1, high: 2 } }) }; })
    .ElevonIQSmartFlapCheck.compute(BASE);
  assert.equal(off.individual, null);
});

// ── Mehrere Anlagen ────────────────────────────────────────────
test('mehrere Anlagen: keine lineare Hochrechnung, keine pauschale Prognose', () => {
  const one = Q.compute(BASE);
  for (const extra of [{ elevators: 3 }, { shafts: 2 }, { elevators: 50, shafts: 50 }]) {
    const r = Q.compute({ ...BASE, ...extra, heatingCostsEur: 40000 });
    assert.equal(r.multiUnit, true);
    assert.ok(r.hints[0].includes('nicht pauschal'));
    assert.equal(r.investment.total, one.investment.total, 'Investition bleibt je Anlage');
    assert.deepEqual(r.thresholds.map((t) => t.requiredGross), one.thresholds.map((t) => t.requiredGross));
    assert.ok(r.thresholds.every((t) => t.shareOfHeatingCosts === undefined), 'kein Anteil an Gesamtkosten');
    assert.ok(Q.summaryLines(r).some((l) => /keine Hochrechnung/.test(l)));
  }
  const released = load((cfg) => {
    cfg.energy.modelReleased = true;
    cfg.energy.model = { id: 'T', estimate: () => ({ savedFinalEnergyKWh: { low: 1, high: 2 } }) };
  }).ElevonIQSmartFlapCheck.compute({ ...BASE, elevators: 4 });
  assert.equal(released.individual, null);
});

// ── CO₂ ────────────────────────────────────────────────────────
test('CO₂ nur mit bekanntem Energieträger und Emissionsfaktor', () => {
  for (const carrier of [undefined, 'unbekannt', 'fernwaerme', 'sonstige', 'quatsch']) {
    const r = Q.compute({ ...BASE, carrier });
    assert.ok(r.scenarios.every((s) => s.co2.available === false), String(carrier));
  }
  const gas = Q.compute({ ...BASE, carrier: 'erdgas' });
  for (const s of gas.scenarios) close(s.co2.kg, s.savedFinalEnergyKWh * 240 / 1000);
  assert.equal(E.co2Kg(-5, 'erdgas', CFG.co2).available, false);
  assert.ok(CFG.co2.source.length > 10, 'Quelle dokumentiert');
});

test('keine Vermischung von Nutzwärme/Endenergie/Primärenergie: nur Endenergie-Felder', () => {
  const src = FILES.map(read).join('\n');
  assert.doesNotMatch(src, /primaryEnergy|usefulHeat|Primärenergie\w*\s*[:=]|Nutzwärme\w*\s*[:=]/i);
  for (const s of CFG.energy.exampleScenarios) assert.deepEqual(Object.keys(s).sort(), ['id', 'label', 'savedFinalEnergyKWh']);
});

test('Referenzfälle nur mit Freigabe; Rechenbeispiele gekennzeichnet', () => {
  assert.equal(Q.compute(BASE).references.length, 0);
  const W2 = load((cfg) => { cfg.energy.referenceCases[0].approved = true; });
  assert.equal(W2.ElevonIQSmartFlapCheck.compute(BASE).references.length, 1);
  assert.ok(Q.compute(BASE).scenarios.length >= 1);
  assert.match(read(FILES[3]), /Rechenbeispiel – keine Prognose/);
});

test('Rechenlogik enthält keine eigenen Zahlenwerte (alles aus config.js)', () => {
  for (const f of [FILES[1], FILES[2]]) {
    const code = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const nums = (code.match(/\b\d+(\.\d+)?\b/g) || []).filter((n) => !['0', '1', '1000'].includes(n));
    assert.deepEqual(nums, [], f);
  }
});

// ── Eingaben ───────────────────────────────────────────────────
test('Eingabeprüfung: PLZ, ganze Zahlen, Dezimalzahlen', () => {
  assert.equal(Q.validatePostcode('10115').value, '10115');
  assert.equal(Q.validatePostcode('01067').value, '01067');
  for (const bad of ['00123', '1234', '123456', 'abcde', '10 115']) assert.ok(Q.validatePostcode(bad).error, bad);
  assert.deepEqual({ ...Q.validatePostcode('') }, { value: null, error: null });
  assert.equal(Q.parseIntInRange('6', 1, 80).value, 6);
  for (const bad of ['0', '81', '2.5', '-1', 'x']) assert.ok(Q.parseIntInRange(bad, 1, 80).error, bad);
  assert.equal(Q.parseDecimal('40.000', 1, 1e8).value, 40000);
  assert.equal(Q.parseDecimal('0,16', 0.01, 1.5).value, 0.16);
  assert.equal(Q.parseDecimal('1.234,5', 0, 1e6).value, 1234.5);
  assert.ok(Q.parseDecimal('2', 0.01, 1.5).error);
});

test('unbekannte Angaben blockieren nicht: leeres Input liefert vollständiges Ergebnis', () => {
  const r = Q.compute({});
  assert.equal(r.thresholds.length, CFG.commercial.paybackHorizonsYears.length);
  assert.ok(r.beneficiaries.length >= 1);
  assert.ok(r.furtherOptions.length >= 1);
  assert.ok(Q.summaryLines(r).every((l) => !/undefined|NaN|null/.test(l)));
});

test('Nutzen nach Nutzungsart und Gebäudetyp', () => {
  assert.ok(Q.compute({ usage: 'vermietung' }).beneficiaries.some((b) => /Mieter/.test(b)));
  assert.ok(Q.compute({ usage: 'eigen' }).beneficiaries.some((b) => /Energiekosten selbst/.test(b)));
  assert.ok(Q.compute({ buildingType: 'buero' }).beneficiaries.some((b) => /Triple-Net/.test(b)));
  assert.ok(Q.compute({ floors: 2 }).hints.some((h) => /Kamineffekt/.test(h)));
});

test('Übergabetext: alle Angaben und Annahmen, keine Garantie-Formulierungen', () => {
  const lines = Q.summaryLines(Q.compute({ ...BASE, heatingCostsEur: 40000, carrier: 'erdgas', ventilation: 'offen', shafts: 1, openingAreaM2: 0.1 }));
  const t = lines.join('\n');
  for (const k of ['Gebäudetyp: Wohnen', 'Geschosse: 6', 'Aufzüge: 1', 'PLZ: 10115', 'Nutzung: Eigennutzung', 'Energieträger: Erdgas',
    'Öffnungsquerschnitt: 0,10 m²', 'Energiepreis: 0,16 €/kWh (Beispielwert)', 'Installation ab 7.900 €', 'Betreuung 399 €/Jahr (vorläufig', 'Vorläufige Rechenannahmen', 'Schwelle Amortisation 3 Jahre (Zielszenario)', 'Konfiguration ' + CFG.version]) {
    assert.ok(t.includes(k), k);
  }
  assert.ok(t.length < 4000, 'passt in das Serverlimit');
  assert.doesNotMatch(t, /garantiert|Garantie|sicher(e|n)? Einsparung/i);
});

// ── Seite ──────────────────────────────────────────────────────
const html = read('laufende-betreuung/smart-flap/index.html');
const text = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('SEO: Titel, Meta-Description, genau eine H1, Canonical unverändert, indexierbar', () => {
  assert.match(html, /<title>Aufzugsschachtentrauchung \| SMART FLAP® \| ElevonIQ<\/title>/);
  assert.match(html, /<meta name="description" content="Aufzugsschachtentrauchung ab 7\.900 € netto\. Herstellerunabhängig, digital überwacht und minimalinvasiv\. Jetzt kostenlos Einsparpotenzial prüfen\.">/);
  const h1 = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)];
  assert.equal(h1.length, 1);
  assert.equal(h1[0][1].trim(), 'Aufzugsschachtentrauchung – wenig investieren, Energie sparen, Wirkung sichtbar machen.');
  assert.match(html, /<link rel="canonical" href="https:\/\/elevoniq\.de\/laufende-betreuung\/smart-flap\/">/);
  assert.doesNotMatch(html, /noindex/);
  for (const m of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) JSON.parse(m[1]);
});

test('SEO: keine übersprungenen Überschriftenebenen, keine versteckten Überschriften', () => {
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => +m[1]);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, `h${levels[i - 1]} → h${levels[i]}`);
  assert.doesNotMatch(html, /<h[1-6][^>]*display:\s*none/);
});

test('SEO: Suchbegriffe natürlich enthalten, ohne Keyword-Stuffing', () => {
  for (const k of ['Aufzugsschachtentlüftung', 'Schachtentrauchung', 'Aufzugsschachtentrauchung nachrüsten', 'Heizkosten sparen',
    'Energieeffizienz von Aufzugsanlagen', 'Kamineffekt im Aufzugsschacht', 'Schachtentrauchung Kosten']) {
    assert.ok(text.includes(k), k);
  }
  const words = text.split(' ').length;
  const n = (text.match(/Aufzugsschachtentrauchung/g) || []).length;
  assert.ok(n / words < 0.015, `Dichte ${(n / words * 100).toFixed(2)} %`);
});

test('Kundenfragen 1–6 als Abschnitte in der richtigen Reihenfolge', () => {
  const ids = ['energieverlust', 'funktion', 'vorteile', 'quick-check', 'projekt', 'ueberwachung'];
  const pos = ids.map((id) => html.search(new RegExp(`<section[^>]*id="${id}"`)));
  for (let i = 0; i < ids.length; i++) assert.ok(pos[i] > 0, ids[i]);
  for (let i = 1; i < ids.length; i++) assert.ok(pos[i] > pos[i - 1], `${ids[i - 1]} vor ${ids[i]}`);
});

test('CTAs: primär, nach Ergebnis, sekundär', () => {
  assert.ok(html.includes('>Jetzt kostenlos Einsparpotenzial prüfen</a>'));
  assert.ok(html.includes('>Individuelle Beratung anfragen</a>'));
  assert.ok(read(FILES[3]).includes("'Jetzt kostenlos Potenzial besprechen'"));
  assert.ok(text.includes('Eine Beratungsanfrage stellt keine Beauftragung dar'));
});

test('bestehende Inhalte erhalten: Videos, Vimeo, Referenzbilder, Studien, FAQ', () => {
  for (const s of ['smartflap-vorher.mp4', 'smartflap-nachher.mp4', 'data-vimeo="1199554766"', 'karl-theodor-referenz.jpg',
    'zvei-leitfaden-cover.png', 'dena-2025-cover.png', 'gih-zvei-cover.png']) {
    assert.ok(html.includes(s), s);
  }
  assert.ok((html.match(/<details class="faq-item/g) || []).length >= 14);
});

test('F-18: alter 2-Pager und funktionsloses Download-Formular entfernt, alte PDF-Adresse leitet um', async () => {
  const { existsSync } = await import('node:fs');
  for (const s of ['smartflap-2pager', 'smartflap-download-form', 'handleSmartFlapDownload']) assert.ok(!html.includes(s), s);
  for (const f of ['assets/downloads/smartflap-2pager.pdf', 'assets/images/smartflap/smartflap-2pager-seite1.png', 'assets/images/smartflap/smartflap-2pager-seite2.png']) {
    assert.ok(!existsSync(new URL('../' + f, import.meta.url)), f);
  }
  const vercel = JSON.parse(read('vercel.json'));
  const r = vercel.redirects.find((x) => x.source === '/assets/downloads/smartflap-2pager.pdf');
  assert.ok(r && r.destination === '/laufende-betreuung/smart-flap/' && r.permanent === false);
  // es bleibt nur ein Formular auf der Seite: das Anfrageformular
  assert.equal((html.match(/<form\b/g) || []).length, 1);
});

test('keine garantierten Amortisationen, Klassensprünge, Wertsteigerungen oder CO₂-Zahlen ohne Faktor', () => {
  for (const re of [/3[–-]4 J/, /Amortisation[^.]{0,40}danach reine Einsparung/, /D[–-]F/, /B[–-]D/, /200 %/, /Verkehrswertsteigerung/,
    /30[–-]40 t/, /Transatlantikfl/, /16\.000 kWh/, /2\.500 EUR/, /sofort beantragbar/, /6\.300/, /faktisch nicht zu bestehen/,
    /garantiert/i]) {
    assert.doesNotMatch(text, re, String(re));
  }
});

test('Preise auf der Seite entsprechen der Konfiguration; Betreuungspreis nicht veröffentlicht (F-13)', () => {
  const c = CFG.commercial;
  const de = (n) => n.toLocaleString('de-DE');
  assert.ok(text.includes(`ab ${de(c.installationNet)} €`));
  assert.ok(text.includes(`${de(c.feasibilityStudyNet)} €`));
  assert.ok(!text.includes(`${de(c.annualServiceNet)} €`), 'kein Betreuungspreis auf der Seite');
  assert.doesNotMatch(text, /449 €/);
  assert.doesNotMatch(text, /(ELEVATOR LIVE|CO₂-Monitoring-Report)[^.]{0,40}enthalten/);
  assert.ok(text.includes('nach individuellem Angebot'));
});

test('F-05: keine Förderquoten, Förderzusagen oder Programmangaben', () => {
  assert.ok(text.includes('Mögliche Fördermöglichkeiten prüfen wir individuell im Rahmen der Projektberatung.'));
  for (const re of [/BEG/, /BAFA/, /KfW/, /§ 559/, /Modernisierungsumlage/, /Umfeldmaßnahme/, /\d+\s?% (BEG|Förder|Zuschuss)/, /iSFP/]) {
    assert.doesNotMatch(text, re, String(re));
  }
});

test('Instandhaltung: keine pauschalen Wartungseinsparungen, Pflichtprüfungen bleiben bestehen', () => {
  assert.equal(CFG.commercial.annualMaintenanceSavingsNet, 0);
  assert.match(text, /pauschale Einsparungen setzen wir deshalb nicht an/);
  assert.match(text, /vorgeschriebene Prüfungen[^.]*bleiben unverändert bestehen/);
  assert.doesNotMatch(text, /(Prüfung|Wartung)[^.]{0,40}(entfällt|entbehrlich|überflüssig|einsparen Sie)/);
  for (const id of ['SMART FLAP® erfasst den Zustand', 'ELEVATOR LIVE macht ihn sichtbar', 'ELEVATOR HUB® führt alles zusammen']) assert.ok(text.includes(id), id);
});

test('Rechner-Konfiguration laut Entscheidung: Beispiele 4/8/12/16/25 MWh, Schwellen 3/4/5/10/15, Zielszenario 3–4', () => {
  const r = Q.compute(BASE);
  assert.deepEqual([...r.scenarios.map((s) => s.savedFinalEnergyKWh)], [4000, 8000, 12000, 16000, 25000]);
  assert.deepEqual([...r.thresholds.map((t) => t.years)], [3, 4, 5, 10, 15]);
  assert.deepEqual([...r.thresholds.filter((t) => t.isTarget).map((t) => t.years)], [3, 4]);
  close(r.thresholds[0].requiredGross, 7900 / 3 + 399);
  close(r.thresholds[1].requiredFinalEnergyKWh, (7900 / 4 + 399) / 0.16);
  const s25 = r.scenarios.find((s) => s.savedFinalEnergyKWh === 25000);
  close(s25.payback.years, 7900 / (25000 * 0.16 - 399));
  assert.equal(CFG.commercial.assumptionsProvisional, true);
  const qc = read(FILES[3]);
  assert.match(qc, /vorläufige Rechenannahme/);
  assert.match(qc, /wirtschaftliches Zielszenario, keine Garantie/);
});

test('Skripte in der richtigen Reihenfolge, defer, Formular mit Quick-Check-Feld', () => {
  const order = FILES.map((f) => html.indexOf(`src="../../${f}" defer`));
  assert.ok(order.every((p) => p > 0), 'alle eingebunden');
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1]);
  assert.match(html, /<input type="hidden" name="quick_check" value="">/);
  // nur Name und E-Mail Pflicht
  const form = html.slice(html.indexOf('class="js-contact-form"'), html.indexOf('</form>', html.indexOf('class="js-contact-form"')));
  const req = [...form.matchAll(/<(?:input|textarea|select)[^>]*name="([^"]+)"[^>]*\brequired\b/g)].map((m) => m[1]);
  assert.deepEqual(req.sort(), ['email', 'name']);
  for (const n of ['telefon', 'unternehmen', 'anzahl_aufzuege', 'standort', 'nachricht']) assert.match(form, new RegExp(`name="${n}"`), n);
});

test('Tracking: Ereignisse vorhanden, keine PLZ/PII in Parametern, Lead erst nach Server-Erfolg', () => {
  const qc = read(FILES[3]);
  for (const ev of ['smart_flap_check_start', 'smart_flap_check_complete', 'smart_flap_result_cta_click']) assert.ok(qc.includes(`'${ev}'`), ev);
  const params = qc.slice(qc.indexOf('function trackParams'), qc.indexOf('}', qc.indexOf('function trackParams') + 40) + 1);
  assert.doesNotMatch(params, /postcode|email|name|telefon/i);
  assert.match(qc, /hasAnalytics\(\)/);
  const cf = read('assets/js/contact-form.js');
  const ok = cf.indexOf('if (result.ok)');
  const lead = cf.indexOf("pushEvent('smart_flap_lead_submit'");
  assert.ok(ok > 0 && lead > ok, 'Lead-Event nur im Erfolgszweig');
  assert.ok(cf.indexOf('sent = true') < lead, 'nach Sperre gegen Doppelversand');
});
