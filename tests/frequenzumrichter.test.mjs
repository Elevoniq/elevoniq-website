import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// SEO-Arbeitspaket Frequenzumrichter: statische Pruefung der Leistungsseite
const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const html = read("einzelleistungen/frequenzumrichter/index.html");
const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const text = main.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ");

test("SEO: Title, Meta-Description, H1, Canonical", () => {
  assert.match(html, /<title>Frequenzumrichter Aufzug: Preis &amp; Lieferzeit prüfen \| ElevonIQ<\/title>/);
  assert.ok(html.includes('<meta name="description" content="Frequenzumrichter am Aufzug defekt? Preis, Lieferzeit und Alternativen kostenlos prüfen lassen. Bei generalüberholtem Gerät 250 bis 500 € Nachhaltigkeitsbonus je Gerät.">'));
  assert.match(main, /<h1>Frequenzumrichter am Aufzug defekt\?<\/h1>/);
  assert.equal((main.match(/<h1[\s>]/g) || []).length, 1);
  assert.ok(html.includes('<link rel="canonical" href="https://elevoniq.de/einzelleistungen/frequenzumrichter/">'));
  assert.match(text, /Teures Angebot\? Lange Lieferzeit\?/);
});

test("SEO: rankende Begriffe und Suchintentionen bleiben bzw. kommen vor", () => {
  for (const kw of [/Frequenzumrichter/, /Aufzug/, /Umrichter/, /Preis/, /Kosten/, /Reparatur/, /Austausch/, /Lieferzeit/, /defekt/, /generalüberholt/i, /Danfoss/, /Yaskawa/, /Siemens/, /Vacon/]) {
    assert.match(text, kw, String(kw));
  }
});

test("Hero: CTA kostenloses Alternativangebot, keine Pauschalversprechen", () => {
  assert.match(main, /class="btn-primary" data-fu-service="express-angebot">Kostenloses Alternativangebot anfragen<\/a>/);
  for (const banned of [/In 1 Woche/, /50 ?%/, /48 Std/, /6–8 Wochen/, /Mit hoher Wahrscheinlichkeit/, /unter 3 Minuten/, /Klaus Mueller/, /Was unsere Kunden sagen/, /sowohl Prüfung als auch Angebot sind kostenlos/,
    // FREQ-001 (17.12.2026): Nachhaltigkeitsbonus und ElevonIQ-Nachweis wieder erlaubt; TÜV und Garantie bleiben ausgeschlossen
    /TÜV/, /2 Jahre Garantie/, /5 Werktag/, /zertifizierte[rs]? Prozess/, /^250 ?€ Nachhaltigkeitsbonus/m]) {
    assert.doesNotMatch(text, banned, String(banned));
  }
});

test("Lösungswege und Unterlagen: vier Wege, vier Quellen, Typenschild nicht verpflichtend, Sicherheitshinweis", () => {
  for (const w of ["Reparatur des vorhandenen Frequenzumrichters", "Generalüberholtes Austauschgerät", "Passendes alternatives Neugerät", "Prüfung des bestehenden Angebots"]) assert.ok(text.includes(w), w);
  for (const q of ["Vorhandenes Angebot der Wartungsfirma", "Prüfbericht oder Störungsmeldung", "Foto des Typenschilds", "Hersteller und Modellbezeichnung"]) assert.ok(text.includes(q), q);
  assert.ok(text.includes("Kein Zugang zum Typenschild? Kein Problem. Laden Sie einfach Ihr vorhandenes Angebot oder Ihren Prüfbericht hoch. Falls weitere technische Angaben benötigt werden, stimmen wir diese mit Ihnen beziehungsweise Ihrem Aufzugsunternehmen ab."));
  assert.match(text, /keine Aufzugsschächte und öffnen Sie keine Schaltschränke/);
  // Angebot/Pruefbericht bevorzugt, Typenschild/Modell alternativ
  assert.match(main, /fu-sources__preferred"><em>Bevorzugt<\/em><strong>Vorhandenes Angebot/);
  assert.match(main, /fu-sources__preferred"><em>Bevorzugt<\/em><strong>Prüfbericht/);
  assert.match(main, /<li><em>Alternativ<\/em><strong>Foto des Typenschilds/);
});

test("Positionierung: Vergleich aus Betreibersicht mit fünf Kriterien, keine Wettbewerbernamen", () => {
  for (const k of ["Gesamtpreis", "Lieferzeit", "Leistungsumfang", "Technische Eignung", "Vertrags- und Zahlungsbedingungen"]) assert.ok(text.includes(k), k);
  assert.doesNotMatch(text, /\bFLP\b|\bRDS\b/);
});

test("Preise unverändert, kostenlos und kostenpflichtig klar getrennt", () => {
  assert.ok(main.includes("989 &euro; netto") && main.includes("249 &euro; netto"));
  assert.match(main, /<option value="express-angebot" selected>Alternativangebot: kostenlos<\/option>/);
  assert.ok(main.includes('<option value="vor-ort-check">Anfrage Vor-Ort-Check: 989 € netto</option>'));
  assert.ok(main.includes('<option value="angebot-gegenpruefen">Anfrage vertiefte Angebotsprüfung: 249 € netto</option>'));
  assert.match(text, /Derzeit auf Anfrage:/);
  assert.match(text, /Unterschied: Das kostenlose Alternativangebot/);
});

test("Formular: Bestellfunktion erhalten, aber per Schalter aus; ohne sie nur E-Mail und Anliegen Pflicht", () => {
  const form = main.slice(main.indexOf('<form id="frequenzumrichter-form"'), main.indexOf("</form>"));
  assert.match(form, /<form id="frequenzumrichter-form" data-fu-orders="off"/, "Schalter steht auf aus");
  assert.match(form, /<fieldset class="fu-order" id="fu-order-fields" hidden disabled>/);
  const order = form.match(/<fieldset class="fu-order"[\s\S]*?<\/fieldset>/)[0];
  for (const n of ["sf_auftraggeber", "sf_rechnungsanschrift", "sf_anlagenstandort", "sf_agb", "widerrufsverzicht", "sf_beauftragung"]) {
    assert.match(order, new RegExp(`name="${n}"`), `${n} im Bestellblock erhalten`);
  }
  const free = form.replace(order, "");
  for (const n of ["sf_auftraggeber", "sf_rechnungsanschrift", "sf_agb", "widerrufsverzicht", "sf_beauftragung"]) assert.doesNotMatch(free, new RegExp(`name="${n}"`), `${n} nur im Bestellblock`);
  const required = [...free.matchAll(/<(input|select|textarea)[^>]*\bname="([^"]+)"[^>]*\srequired(?=[\s>])/g)].map((m) => m[2]);
  assert.deepEqual([...new Set(required)].sort(), ["sf_email", "sf_service"]);
  assert.equal((form.match(/data-fu-paid-required/g) || []).length, 2);
  assert.match(form, /id="sf_firma" name="sf_firma" data-fu-paid-business-required/);
  assert.match(form, /data-fu-when="orders-off">Mit dem Absenden geben Sie keine Bestellung ab\./);
  assert.match(form, /name="sf_telefon"/);
  assert.match(form, /name="sf_anlagenstatus"/);
  assert.match(form, /type="file" id="files" name="files" accept="\.pdf,\.jpg,\.jpeg,\.png" multiple/);
  assert.match(form, /data-eiq-turnstile/);
  for (const n of ["sf_service", "sf_vorname", "sf_nachname", "sf_firma", "sf_email", "sf_typennummer", "sf_hersteller", "sf_besteller_typ"]) assert.match(form, new RegExp(`name="${n}"`), n);
  assert.ok(html.includes("gross: '1.176,91 €'") && html.includes("gross: '296,31 €'"));
  assert.equal(Math.round(989 * 119) / 100, 1176.91);
  assert.equal(Math.round(249 * 119) / 100, 296.31);
  // Interesse an den konkreten Leistungen direkt aus den Preiskarten
  assert.match(main, /data-fu-service="vor-ort-check">Vor-Ort-Check anfragen<\/a>/);
  assert.match(main, /data-fu-service="angebot-gegenpruefen">Angebotsprüfung anfragen<\/a>/);
});

test("Tracking: Conversion nur nach 2xx, mit produkt=frequenzumrichter, ohne personenbezogene Daten", () => {
  const script = html.slice(html.indexOf("function fuTrack"), html.indexOf("</script>", html.indexOf("function fuTrack")));
  // Erfolg nur ueber onSuccess, das upload-form.js ausschliesslich nach HTTP 2xx aufruft
  assert.match(script, /onSuccess: function \(result\) \{[\s\S]*fuTrack\('form_submit_kontakt', \{ produkt: 'frequenzumrichter' \}/);
  assert.match(read("assets/js/upload-form.js"), /if \(r\.ok\) \{[\s\S]{0,400}?opts\.onSuccess\(result\);/);
  assert.match(script, /window\.EIQUpload\.thanksUrl\('frequenzumrichter', result\)/);
  assert.equal((script.match(/fuTrack\('/g) || []).length, 1, "nur ein Ereignis");
  assert.doesNotMatch(script, /fuTrack\('[^)]*(email|name|files|typennummer|hersteller)/);
  assert.match(script, /hasAnalytics\(\)/);
  assert.doesNotMatch(script, /support@elevoniq\.de/);
});

test("FAQ-Schema entspricht genau den sichtbaren Fragen", () => {
  const m = html.match(/<script type="application\/ld\+json">\s*(\{[\s\S]*?"FAQPage"[\s\S]*?\})\s*<\/script>/);
  assert.ok(m, "FAQPage fehlt");
  const schema = JSON.parse(m[1]);
  const visible = [...main.matchAll(/<summary>([^<]+)<\/summary>\s*<div class="faq-answer">([^<]+)<\/div>/g)]
    .map((x) => [x[1], x[2]].map((v) => v.replace(/&amp;/g, "&")));
  assert.deepEqual(schema.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), visible);
});

test("Danke-Seite und Wissenslink", () => {
  assert.match(read("danke/index.html"), /'frequenzumrichter': \{\s*text: 'Wir haben Ihre Anfrage zum Frequenzumrichter erhalten\./);
  const redirects = JSON.parse(read("vercel.json")).redirects;
  assert.ok(redirects.some((r) => r.source === "/wissen/frequenzumrichter{/}?" && r.destination === "/einzelleistungen/frequenzumrichter/" && r.permanent));
  assert.ok(!read("wissen/podcast/index.html").includes('href="/wissen/frequenzumrichter/"'));
});

test("Vorher-Nachher: nur als Vorlage, ohne Preise, nicht auf der Seite", () => {
  assert.ok(!main.includes("eiq-ba"));
  const tpl = read("docs/komponenten/vorlagen/frequenzumrichter-vorher-nachher.html");
  assert.match(tpl, /Aus einem teuren Reparaturangebot werden konkrete Alternativen\./);
  assert.doesNotMatch(tpl.replace(/<!--[\s\S]*?-->/, ""), /\d+[.,]?\d*\s?(€|&euro;|EUR)/);
});

test("FREQ-001: Nachhaltigkeitsbonus 250 bis 500 € je Gerät oben auf der Seite, Bedingungen wie freigegeben", () => {
  const hero = main.slice(main.indexOf("<h1>"), main.indexOf('class="hero-cta-row"'));
  assert.match(hero, /class="fu-bonus-hero" href="#nachhaltigkeit"/);
  assert.match(hero, /250 bis 500&nbsp;€/);
  assert.match(hero, /Nachhaltigkeitsbonus je Gerät/);
  assert.match(main, /<div class="kpi-value">250–500 &euro;<\/div>\s*<div class="kpi-label">Nachhaltigkeitsbonus je Gerät<\/div>/);
  const sec = main.slice(main.indexOf('id="nachhaltigkeit"'), main.indexOf("<!-- PREISBLOCK -->"));
  assert.match(sec, /250 bis 500 € \(netto\) je eingesetztem generalüberholtem Frequenzumrichter/);
  assert.match(sec, /<strong>Empfänger:<\/strong> zum Beispiel der Auftraggeber, die Verwaltung oder die Eigentümer<\/li>/);
  // 17.12.2026, 21:42 (Ludwig): empfehlende Verwaltung nicht als Empfänger nennen
  assert.doesNotMatch(main, /empfiehlt|empfehlende Verwaltung/);
  assert.match(sec, /als Zahlung oder verrechnet mit der zugehörigen Rechnung/);
  assert.match(sec, /Höhe und Empfänger legen wir im Einzelfall fest/);
  // Geltungsbereich des Nachweises ehrlich benannt, kein TÜV
  assert.match(sec, /keine unabhängige Zertifizierung/);
  assert.match(sec, /nachhaltigkeitsnachweis-muster\.jpg/);
  assert.match(sec, /href="\/einzelleistungen\/frequenzumrichter\/nachhaltigkeitsnachweis\.html"/);
});

test("FREQ-001: vier Nutzenversprechen, kostenlose Anfrage bleibt primärer CTA, Preise unverändert", () => {
  for (const v of ["Verfügbarkeit", "Wirtschaftlichkeit", "Qualität und Vertrauen", "Nachhaltigkeit"]) {
    assert.match(main, new RegExp(`<span class="fu-value__label">${v}</span>`), v);
  }
  assert.equal((main.match(/class="fu-value[ "]/g) || []).length, 4);
  for (const m of main.matchAll(/<a [^>]*class="btn-primary"[^>]*>([^<]*)<\/a>/g)) {
    if (!/Kostenpflichtig/.test(m[1])) assert.equal(m[1], "Kostenloses Alternativangebot anfragen");
  }
  assert.match(text, /989 €/);
  assert.match(text, /249 €/);
});

test("FREQ-001: Nachweis-Muster mit freigegebenen Bonusbedingungen, noindex, ohne TÜV", () => {
  const nw = read("einzelleistungen/frequenzumrichter/nachhaltigkeitsnachweis.html");
  assert.match(nw, /<meta name="robots" content="noindex">/);
  assert.match(nw, /Muster/);
  assert.match(nw, /\[250 bis 500\] Euro \(netto\) je eingesetztem generalüberholtem Frequenzumrichter/);
  assert.match(nw, /ausgezahlt oder mit der zugehörigen Rechnung verrechnet/);
  assert.match(nw, /Er ersetzt keine unabhängige Zertifizierung/);
  assert.doesNotMatch(nw, /TÜV/);
});
