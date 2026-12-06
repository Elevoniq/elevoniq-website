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
  close(C.staticPayback(6490, 1201, 30).years, 6490 / 1201);
  assert.equal(C.staticPayback(6490, 1201, 30).status, 'ok');
});

test('nicht positive Nettoeinsparung: keine Amortisationszeit', () => {
  for (const net of [0, -1, -5000]) {
    const p = C.staticPayback(6490, net, 30);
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
  const p = C.staticPayback(6490, 100, CFG.commercial.paybackDisplayCapYears);
  assert.equal(p.status, 'over_cap');
  assert.match(Q.format.years(p), /^mehr als \d+ Jahre$/);
});

test('ungültige Eingaben in Formeln liefern null bzw. invalid statt Zahlen', () => {
  assert.equal(C.grossSavings(NaN, 0.16), null);
  assert.equal(C.grossSavings(-1, 0.16), null);
  assert.equal(C.netSavings(null, 399), null);
  assert.equal(C.staticPayback(NaN, 100).status, 'invalid');
  assert.equal(C.threshold(6490, 0, 399, 0.16), null);
  assert.equal(C.threshold(6490, 10, 399, 0), null);
});

test('Gesamtinvestition: Machbarkeitsstudie wird bei Anrechnung nicht doppelt gezählt', () => {
  const inv = C.investment(CFG.commercial);
  assert.equal(inv.installation, 6490);
  assert.equal(inv.study, 1499);
  assert.equal(inv.total, 6490);
  const noCredit = C.investment({ ...CFG.commercial, feasibilityCreditedOnInstallation: false });
  assert.equal(noCredit.total, 6490 + 1499);
});

test('Schwellenberechnung je Horizont exakt', () => {
  const r = Q.compute(BASE);
  const t10 = r.thresholds.find((t) => t.years === 10);
  close(t10.requiredNet, 649);
  close(t10.requiredGross, 649 + 399);
  close(t10.requiredFinalEnergyKWh, (649 + 399) / 0.16);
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
  for (const extra of [{ elevators: 2 }, { elevators: 3 }, { elevators: 50 }]) {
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

test('keine Vermischung von Nutzwärme/Endenergie/Primärenergie: getrennt benannt, Umrechnung nur über Nutzungsgrad', () => {
  const src = FILES.map(read).join('\n');
  assert.doesNotMatch(src, /primaryEnergy|Primärenergie\w*\s*[:=]/i);
  const energy = read(FILES[1]);
  assert.match(energy, /finalSavedKWh: eff \? useful \/ eff : null/);
  assert.doesNotMatch(energy, /finalSavedKWh:\s*useful\w*\b(?! \/)/);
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
  const lines = Q.summaryLines(Q.compute({ ...BASE, heatingCostsEur: 40000, carrier: 'erdgas', ventilation: 'nein', capacity: '1000' }));
  const t = lines.join('\n');
  for (const k of ['Gebäudetyp: Wohnen', 'Geschosse: 6', 'Aufzüge: 1', 'PLZ: 10115', 'Nutzung: Eigennutzung', 'Energieträger: Erdgas',
    'Tragfähigkeit: 1.000 kg', 'Verschließbare Schachtentrauchung vorhanden: Nein', 'Energiepreis für Berechnung: 0,16 €/kWh (Beispielwert)', 'Installation ab 6.490 €', 'Betreuung 399 €/Jahr (vorläufig', 'Vorläufige Rechenannahmen', 'Schwelle Amortisation 3 Jahre (Zielszenario)', 'Konfiguration ' + CFG.version]) {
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
  assert.match(html, /<meta name="description" content="Aufzugsschachtentrauchung ab 6\.490 € netto\. Herstellerunabhängig, digital überwacht und minimalinvasiv\. Jetzt kostenlos Einsparpotenzial prüfen\.">/);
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
  close(r.thresholds[0].requiredGross, 6490 / 3 + 399);
  close(r.thresholds[1].requiredFinalEnergyKWh, (6490 / 4 + 399) / 0.16);
  const s25 = r.scenarios.find((s) => s.savedFinalEnergyKWh === 25000);
  close(s25.payback.years, 6490 / (25000 * 0.16 - 399));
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


// ── Modellparameter Spezifikation 05.12.2026 ──────────────────
const B = CFG.building;
const SPEC = [
  ['300_320', 1.40, 1.35, 1.8900, 0.1000], ['450', 1.55, 1.55, 2.4025, 0.1000], ['630', 1.65, 1.75, 2.8875, 0.1000],
  ['800', 1.90, 1.80, 3.4200, 0.1000], ['1000', 1.80, 2.35, 4.2300, 0.10575], ['1250_1275', 1.90, 2.65, 5.0350, 0.125875],
  ['1600', 2.15, 2.70, 5.8050, 0.145125], ['2000', 2.40, 3.20, 7.6800, 0.1920], ['2500', 2.80, 3.20, 8.9600, 0.2240],
  ['3000', 2.96, 3.15, 9.3240, 0.2331], ['3500', 3.01, 3.40, 10.2340, 0.25585],
];
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} != ${b}`);

test('Schachtgrößen nach Tragfähigkeit: Maße, Grundfläche und Mindestöffnung laut Spezifikation', () => {
  assert.equal(B.shaftSizesByCapacity.length, SPEC.length);
  for (const [key, w, d, area, open] of SPEC) {
    const row = B.shaftSizesByCapacity.find((r) => r.key === key);
    assert.ok(row, key);
    assert.equal(row.widthM, w); assert.equal(row.depthM, d);
    const bd = E.deriveBuilding({ capacity: key, elevators: 1 }, B, CFG.energy);
    near(bd.shaft.areaM2, area, key + ' Fläche');
    near(bd.minOpeningPerShaftM2, open, key + ' Mindestöffnung');
    assert.equal(bd.capacity.source, 'customer');
  }
});

test('Mindestöffnung = max(0,10 m²; 2,5 % der Grundfläche), Quelle MBO § 39 Abs. 3, ungerundet', () => {
  assert.equal(B.minOpening.ratio, 0.025);
  assert.equal(B.minOpening.minAreaM2, 0.10);
  assert.match(B.minOpening.source, /§ 39 Abs\. 3 Musterbauordnung/);
  assert.match(B.minOpening.source, /Landesbauordnung/);
  const bd = E.deriveBuilding({ capacity: '1250_1275', elevators: 1 }, B, CFG.energy);
  assert.equal(bd.minOpeningPerShaftM2, Math.max(0.10, 1.90 * 2.65 * 0.025)); // ungerundet
});

test('unbekannte Tragfähigkeit: 630 kg als Modellannahme; Schächte = Aufzüge; Gesamtöffnung = Summe', () => {
  const bd = E.deriveBuilding({ elevators: 3 }, B, CFG.energy);
  assert.equal(bd.capacity.key, '630');
  assert.equal(bd.capacity.source, 'assumption');
  assert.equal(bd.shaft.count, 3);
  assert.equal(bd.shaft.countSource, 'derived');
  near(bd.minOpeningTotalM2, 0.3, 'gesamt');
  const big = E.deriveBuilding({ elevators: 2, capacity: '3500' }, B, CFG.energy);
  near(big.minOpeningTotalM2, 2 * 3.01 * 3.40 * 0.025, 'gesamt 3500');
  const none = E.deriveBuilding({}, B, CFG.energy);
  assert.equal(none.shaft.count, 1);
  assert.equal(none.shaft.countSource, 'assumption');
});

test('Geschosshöhen und Modell-Innentemperaturen je Gebäudetyp laut Spezifikation', () => {
  const exp = { wohnen: [2.90, 15], buero: [3.50, 17.5], hotel: [3.20, 20], klinik: [4.00, 22], handel: [4.50, 19], sonstige: [3.50, 17.5] };
  for (const [type, [h, t]] of Object.entries(exp)) {
    assert.equal(B.profiles[type].floorHeightM, h, type);
    assert.equal(B.profiles[type].indoorTempC, t, type);
    const bd = E.deriveBuilding({ buildingType: type, floors: 4 }, B, CFG.energy);
    near(bd.buildingHeightM, 4 * h, type);
    assert.equal(bd.profile.source, 'derived');
  }
  for (const t of ['wohnen', 'buero', 'klinik']) assert.equal(B.profiles[t].tempSource, 'ifeu 2021');
  assert.equal(E.deriveBuilding({ floors: 4 }, B, CFG.energy).profile.source, 'assumption');
});

test('Haltestellen = Geschosse nur als dokumentierte Annahme; Türspaltfläche nur bis 1.000 kg', () => {
  const small = E.deriveBuilding({ floors: 6, capacity: '1000' }, B, CFG.energy);
  assert.equal(small.stopsAssumed, 6);
  near(small.doorGapTotalM2, 6 * 0.029, 'Türspalt');
  const big = E.deriveBuilding({ floors: 6, capacity: '1600' }, B, CFG.energy);
  assert.equal(big.doorGapTotalM2, null);
  assert.equal(big.doorGapStatus, 'not_validated');
  const nofloors = E.deriveBuilding({ capacity: '630' }, B, CFG.energy);
  assert.equal(nofloors.stopsAssumed, null);
  assert.equal(nofloors.buildingHeightM, null);
  const t = Q.summaryLines(Q.compute({ floors: 6, capacity: '1000', buildingType: 'wohnen' })).join('\n');
  assert.match(t, /Haltestellen: 6 \(Annahme: = Geschosse, nicht geprüft\)/);
  assert.match(t, /ohne Schachtkopf\/-grube/);
});

test('Parameter des zukünftigen Energiemodells zentral hinterlegt; Prognose bleibt deaktiviert', () => {
  const mp = CFG.energy.modelParameters;
  assert.equal(mp.doorGapAreaPerStopM2.valueM2, 0.029);
  assert.equal(mp.doorGapAreaPerStopM2.upToKg, 1000);
  assert.equal(mp.doorGapAreaAboveLimitM2, null);
  assert.equal(mp.gravityMS2, 9.81);
  assert.equal(mp.airVolumetricHeatCapacityKJm3K, 1.23);
  assert.equal(mp.referenceDeltaTK, 10);
  assert.deepEqual({ ...mp.flapClosedShare }, { conservative: 0.80, base: 0.90, optimistic: 0.95 });
  assert.equal(mp.heatingEfficiencyExample, 0.85);
  assert.equal(mp.climateData.released, false);
  assert.equal(CFG.energy.modelReleased, false);
  assert.equal(CFG.commercial.defaultEnergyPriceEurPerKWh, 0.16);
  assert.equal(CFG.commercial.installationNet, 6490);
  assert.equal(CFG.commercial.annualServiceNet, 399);
  assert.equal(CFG.commercial.annualMaintenanceSavingsNet, 0);
  const r = Q.compute({ buildingType: 'wohnen', floors: 8, elevators: 1, capacity: '630', carrier: 'erdgas' });
  assert.equal(r.energy.available, false);
  assert.equal(r.individual, null);
});

test('Übergabe trennt Kundenangaben [A] und Modellannahmen [B] eindeutig', () => {
  const t = Q.summaryLines(Q.compute({ buildingType: 'buero', floors: 5, elevators: 2, postcode: '10115', usage: 'eigen' })).join('\n');
  const a = t.indexOf('[A] KUNDENANGABEN'), b = t.indexOf('[B] MODELLANNAHMEN');
  assert.ok(a > 0 && b > a);
  const partA = t.slice(a, b), partB = t.slice(b);
  assert.match(partA, /Tragfähigkeit: nicht bekannt/);
  assert.match(partB, /Tragfähigkeit für Modell: 630 kg \(Modellannahme\)/);
  assert.match(partB, /Anzahl Schächte: 2 \(Annahme: Schächte = Aufzüge\)/);
  assert.match(partB, /Mindestöffnungsquerschnitt gesamt: 0,200 m²/);
  assert.match(partB, /Geschosshöhe: 3,50 m/);
  assert.match(partB, /Modell-Innentemperatur Gebäudetyp: 17,5 °C/);
  assert.match(partB, /Innentemperatur im Modell: 12,0 bis 17,5 °C \(Zugänge nicht bekannt: Spanne\)/);
  assert.match(partA, /Zugänge zu den Aufzügen: keine Angabe/);
  assert.doesNotMatch(partA, /Modellannahme|Geschosshöhe|Schachtmaß/);
  assert.ok(t.length < 4000);
});

test('keine zusätzlichen technischen Pflichtfelder; Tragfähigkeit optional mit „Nicht bekannt“', () => {
  const qc = read(FILES[3]);
  assert.match(qc, /selectField\('capacity', 'Tragfähigkeit', CAPACITIES, 'Nicht bekannt'\)/);
  assert.match(qc, /'Verschließbare Entrauchung vorhanden\?'/);
  assert.deepEqual([...Q.VENTILATION.map((v) => v.label)], ['Ja', 'Nein', 'Unbekannt']);
  assert.equal(Q.QUESTIONS.length, 5);
  assert.doesNotMatch(qc, /Schachtbreite|Schachttiefe|Türspaltfläche'|'shafts'|openingAreaM2|floorHeight'/);
  assert.equal(Q.CAPACITIES.length, SPEC.length);
});

test('Illustration Kamineffekt oberhalb des Quick Checks, barrierefrei, fachlich korrekt, ohne Einsparwerte', () => {
  const fig = html.indexOf('<figure class="sf-illu"');
  const card = html.indexOf('<div class="sf-check__card">');
  const qcSection = html.search(/<section[^>]*id="quick-check"/);
  assert.ok(qcSection > 0 && fig > qcSection && fig < card, 'Grafik im Quick-Check-Abschnitt vor dem Rechner');
  const figure = html.slice(fig, html.indexOf('</figure>', fig));
  const svgs = [...figure.matchAll(/<svg\b[^>]*>/g)].map((m) => m[0]);
  assert.equal(svgs.length, 2);
  for (const sv of svgs) {
    assert.match(sv, /role="img"/); assert.match(sv, /aria-labelledby="[^"]+-t [^"]+-d"/);
    assert.match(sv, /width="320" height="400"/); // feste Maße gegen Layoutverschiebung
  }
  assert.equal((figure.match(/<title id=/g) || []).length, 2);
  assert.equal((figure.match(/<desc id=/g) || []).length, 2);
  assert.match(figure, /ELEVATOR LIVE/); assert.match(figure, /ELEVATOR HUB/);
  const ftext = figure.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(ftext, /2,5 % der Schachtgrundfläche, mindestens 0,10 m²/);
  assert.match(ftext, /insbesondere im Brandfall und bei erforderlicher Schachtlüftung/);
  assert.doesNotMatch(ftext, /\d+\s?% (weniger|Einsparung|gespart)|\d[\d.]* ?(kWh|€|t CO)/);
  // Text innerhalb der Grafiken bleibt knapp
  const svgText = [...figure.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  assert.ok(svgText.length <= 4, svgText.join(' | '));
  assert.match(html, /@media \(max-width:640px\) \{ \.sf-illu__grid \{ grid-template-columns:1fr; \}/);
});

test('bisherige Bilder und Videos bleiben erhalten; Klappe öffnet bedarfsgerecht laut Text', () => {
  for (const f of ['karl-theodor-referenz.jpg', 'karl-theodor-nachher.jpg', 'smartflap-vorher.mp4', 'smartflap-nachher.mp4', 'data-vimeo="1199554766"']) assert.ok(html.includes(f), f);
  assert.match(text, /öffnen sie bedarfsgerecht – insbesondere im Brandfall und bei erforderlicher Schachtlüftung/);
  assert.match(text, /§ 39 Abs\. 3 Musterbauordnung beträgt der freie Querschnitt mindestens 2,5 % der Schachtgrundfläche, mindestens 0,10 m²/);
});


test('Gestaltung: keine farbigen Seiten-/Oberkanten an Kästen und Feldern, Optionsfelder im gleichmäßigen Raster', () => {
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  const rules = css.replace(/html\.show-review[^}]*\}/g, '');
  assert.doesNotMatch(rules, /border-(left|top)\s*:\s*[2-9]px/);
  assert.doesNotMatch(rules, /border:[^;]*dashed/);
  assert.match(css, /\.sf-check__opt-grid \{ display:grid; grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /\.sf-check__opt \.sf-check__input, \.sf-check__opt \.sf-check__select \{[^}]*height:50px/);
});

test('kein Springen: Rechner scrollt nur, wenn sein Anfang unsichtbar ist, ohne Animation', () => {
  const qc = read(FILES[3]);
  assert.doesNotMatch(qc, /section\.scrollIntoView\(\{ behavior: reducedMotion\(\) \? 'auto' : 'smooth', block: 'start' \}\);\s*\}\s*\n\s*function navOffset/);
  assert.match(qc, /if \(top < offset\) root\.scrollTo\(0, root\.pageYOffset \+ top - offset\);/);
  assert.doesNotMatch(html, /\.sf-check__step--enter \{[^}]*translate/);
});

test('Schnellstart direkt unter dem Hero: Texte, sechs Optionen = Frage 1, keine zweite Rechnerinstanz', () => {
  const heroEnd = html.indexOf('</section>', html.indexOf('<section class="page-hero"'));
  const entry = html.indexOf('<section class="sf-entry"');
  const journey = html.indexOf('<nav class="sf-journey"');
  assert.ok(entry > heroEnd && entry < journey, 'direkt nach dem Hero');
  const block = html.slice(entry, html.indexOf('</section>', entry));
  assert.match(block, />Wie viel Energie verliert Ihre Immobilie\?<\/h2>/);
  assert.match(block, />Starten Sie Ihren kostenlosen Quick Check\.<\/p>/);
  const opts = [...block.matchAll(/class="sf-entry__option js-sf-entry" data-value="([^"]+)">([^<]+)</g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(opts, [...Q.QUESTIONS[0].options].map((o) => [o.value, o.label]));
  assert.equal((html.match(/id="quick-check"/g) || []).length, 1);
  assert.equal((html.match(/js-sf-check-panel/g) || []).length, 1);
  assert.equal((html.match(/smart-flap\/quick-check\.js/g) || []).length, 1);
  assert.doesNotMatch(block, /<input|<form/);
  assert.match(html, /@media \(max-width:640px\) \{\s*\.sf-entry \{[\s\S]*?\.sf-entry__options \{ grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
});

test('Tracking: entry_point bei Start, Abschluss, CTA und Lead; Start höchstens einmal', () => {
  const qc = read(FILES[3]);
  assert.match(qc, /track\('smart_flap_check_start', \{ entry_point: point \}\)/);
  assert.match(qc, /if \(point && !startTracked\)/);
  assert.match(qc, /begin\('hero'\)/);
  assert.match(qc, /begin\(isRestart \? null : 'calculator'\)/);
  assert.match(qc, /trackParams\(r\.input, entryPoint\)/);
  assert.match(qc, /trackParams\(lastResult\.input, entryPoint\)/);
  const cf = read('assets/js/contact-form.js');
  assert.match(cf, /if \(viaCheck && \(entry === 'hero' \|\| entry === 'calculator'\)\) leadParams\.entry_point = entry;/);
  const t = Q.summaryLines(Q.compute({ buildingType: 'hotel' }), 'hero').join('\n');
  assert.match(t, /^Einstieg: Schnellstart unter dem Hero$/m);
  assert.match(Q.summaryLines(Q.compute({}), 'calculator').join('\n'), /^Einstieg: Rechner im Abschnitt Quick Check$/m);
});
