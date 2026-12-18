import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// SEO-Arbeitspaket 5: Ueberarbeitung /einzelleistungen/pruefbericht-check/ (statische Pruefung)
const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const html = read("einzelleistungen/pruefbericht-check/index.html");
const main = html.slice(html.indexOf("<main>"), html.indexOf("</main>"));
const text = main.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ");

test("SEO: Title, H1, Meta-Description, Canonical", () => {
  assert.match(html, /<title>Aufzug-Prüfbericht \(TÜV, DEKRA\) kostenlos auswerten \| ElevonIQ<\/title>/);
  assert.ok(html.includes('<meta name="description" content="Prüfbericht von TÜV, DEKRA oder anderer ZÜS hochladen: Mängel, Fristen und nächste Schritte kostenlos ausgewertet im ELEVATOR HUB. Mängelangebot optional abgleichen.">'));
  assert.match(main, /<h1[^>]*>Aufzugsprüfbericht kostenlos auswerten lassen<\/h1>/);
  assert.equal((main.match(/<h1[\s>]/g) || []).length, 1);
  assert.ok(html.includes('<link rel="canonical" href="https://elevoniq.de/einzelleistungen/pruefbericht-check/">'));
  assert.match(text, /Prüfbericht erhalten\? Jetzt wissen, was zu tun ist\./);
});

test("SEO: Suchbegriffe kommen natürlich vor", () => {
  for (const kw of [/Prüfbericht/, /TÜV/, /ZÜS/, /Mängelbeseitigung/, /Hauptprüfung/, /Zwischenprüfung/, /auswerten/, /Reparaturangebot|Reparatur/]) {
    assert.match(text, kw);
  }
});

test("Aufbau: Hero, Nutzen, Ablauf, Formular, Folgeleistungen, FAQ, Abschluss-CTA", () => {
  const ids = ["nutzen-heading", "ablauf-heading", "formular-heading", "weiter-heading", "faq-heading", "cta-heading"];
  let last = main.indexOf("<h1");
  for (const id of ids) {
    const pos = main.indexOf(`id="${id}"`);
    assert.ok(pos > last, `${id} fehlt oder steht falsch`);
    last = pos;
  }
});

test("Vorher/Nachher: bis zu echten Bildern nicht auf der Seite, Vorlage vollständig", () => {
  assert.ok(!main.includes("eiq-ba"), "Bereich erst mit echten HUB-Bildern");
  assert.ok(!main.includes("Platzhalter"));
  assert.ok(!html.includes("before-after.js"));
  assert.ok(!html.includes("#beispielergebnis"));
  assert.match(main, /<a href="#nutzen" class="btn-secondary">Was Sie erhalten<\/a>/);
  assert.match(main, /<section class="section" id="nutzen"/);
  assert.ok(!main.includes("hub-action"), "keine nachgebauten HUB-Funktionen");
  assert.ok(!main.includes("Musterstraße"), "keine Beispielansicht mit erfundenen Daten");
  const ba = read("docs/komponenten/vorlagen/pruefbericht-check-vorher-nachher.html");
  assert.equal((ba.match(/data-eiq-ba-placeholder/g) || []).length, 2);
  assert.match(ba, /Aus Ihrem Prüfbericht wird ein konkreter Maßnahmenplan\./);
  assert.match(ba, /Wir machen komplexe Prüfberichte verständlich und zeigen Ihnen im ELEVATOR HUB/);
  assert.match(ba, />Vorher</);
  assert.match(ba, />Nachher</);
  for (const b of ["Mängel verstehen", "Fristen erkennen", "Maßnahmen planen"]) assert.ok(ba.includes(b), b);
  assert.match(ba, /<a href="#pruefbericht-formular" class="btn-primary" data-pb-cta="vorher-nachher">Eigenen Prüfbericht kostenlos auswerten<\/a>/);
});

test("Inhalte: unbelegte Aussagen, Garantien und Kundenstimmen entfernt", () => {
  for (const banned of [/oder keine Kosten/, /4 Millionen/, /Kein anderer Anbieter/, /8\.000/, /100\.000/, /40\+? Jahre/, /KI/, /Kundenstimmen|WEG-Verwalterin|Property Manager/, /Haftungsrisiko/, /Wer ist verantwortlich/, /24 Stunden/]) {
    assert.doesNotMatch(text, banned);
  }
});

test("Fachlich: keine ZÜS, keine Betriebsfreigabe, Einstufung und Fristen der Prüfstelle maßgeblich, gefährliche Mängel", () => {
  assert.match(text, /keine zugelassene Überwachungsstelle/);
  assert.match(text, /keine Betriebsfreigabe/);
  assert.match(text, /Einstufungen und Fristen der Prüfstelle übernehmen wir unverändert/);
  assert.match(text, /gefährliche Mängel oder eine Betriebsuntersagung/);
  assert.match(text, /[Hh]erstellerneutral/);
});

test("Formular: bestehender Upload bleibt, nur E-Mail Pflicht, Optionswerte und Rechtliches unverändert", () => {
  const form = main.slice(main.indexOf('<form id="pruefbericht-form"'), main.indexOf("</form>"));
  assert.match(form, /<input type="file" id="pb-file-input" name="sf_pruefbericht_datei"[^>]*multiple[^>]*required/);
  assert.match(form, /<input type="email" name="sf_email"[^>]*required/);
  for (const n of ["sf_vorname", "sf_nachname", "sf_firma"]) {
    const tag = form.match(new RegExp(`<input[^>]*name="${n}"[^>]*>`))[0];
    assert.ok(!/\brequired\b/.test(tag), `${n} soll optional sein`);
  }
  assert.ok(!/<select[^>]*name="sf_anliegen"[^>]*required/.test(form), "Anliegen optional");
  for (const v of ["einordnen", "angebot_pruefen", "angebote_einholen"]) assert.ok(form.includes(`value="${v}"`), v);
  for (const n of ["sf_besteller_typ", "sf_agb", "widerrufsverzicht", "sf_widerruf"]) assert.ok(form.includes(`name="${n}"`), `${n} bleibt bis zur rechtlichen Freigabe`);
  assert.match(form, /class="cf-turnstile"/);
  assert.ok(!/name="sf_(hersteller|baujahr|pruefart|maengel|frist)/.test(form), "keine Anlagen- oder Mängelabfrage");
});

test("Folgeleistungen: Preise unverändert, Verlinkung auf Angebotsprüfung, Essentials, HUB, Betreiberpflichten, Ausschreibung", () => {
  assert.match(text, /148 €/);
  assert.match(text, /249 €/);
  assert.match(text, /ab 69 €/);
  for (const href of ["/einzelleistungen/angebotspruefung/", "/laufende-betreuung/all-inclusive/", "/laufende-betreuung/elevator-hub/", "/betreiberpflichten/", "/einzelleistungen/wartungsvertrag-ausschreiben/"]) {
    assert.ok(main.includes(`href="${href}"`), href);
  }
});

test("FAQ-Schema entspricht genau den sichtbaren Fragen", () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const faq = blocks.find((b) => b["@type"] === "FAQPage");
  const visible = [...main.matchAll(/<summary>(.*?)<\/summary>/g)].map((m) => m[1]);
  assert.deepEqual(faq.mainEntity.map((q) => q.name), visible);
  assert.ok(visible.includes("Ersetzt die Auswertung eine ZÜS-Prüfung?"));
});

test("Tracking: Conversion nur nach erfolgreicher Antwort, mit produkt=pruefbericht-check, ohne PII", () => {
  assert.match(html, /onSuccess:function\(result\)\{[\s\S]{0,200}pbTrack\('form_submit_kontakt',\{produkt:'pruefbericht-check'\}/);
  assert.match(read("assets/js/upload-form.js"), /if \(r\.ok\) \{[\s\S]{0,400}?opts\.onSuccess\(result\);/);
  assert.match(html, /window\.location\.href=window\.EIQUpload\.thanksUrl\('pruefbericht-check',result\)/);
  assert.match(html, /pbTrack\('pruefbericht_cta_click',\{cta_position:el\.getAttribute\('data-pb-cta'\)\}\)/);
  assert.match(html, /pbTrack\('pruefbericht_upload_start',\{\}\)/);
  assert.match(html, /hasAnalytics\(\)/);
  assert.ok(!/pbTrack\('[^']+',\{[^}]*(email|vorname|nachname|firma|datei|files)/.test(html));
});

test("Danke-Seite: eigener Text für den Prüfbericht-Check ohne 24-Stunden-Zusage", () => {
  const danke = read("danke/index.html");
  assert.match(danke, /'pruefbericht-check': \{\s*text: 'Wir haben Ihren Prüfbericht erhalten\.'/);
  assert.match(danke, /'Fertige Auswertung: Sie steht anschließend im ELEVATOR HUB® bereit\./);
  // Eingangsbestaetigung und fertige Auswertung sind getrennt benannt
  assert.match(danke, /Eingangsbestätigung: [^']*Sie ist noch keine Auswertung\./);
  const block = danke.slice(danke.indexOf("'pruefbericht-check': {"), danke.indexOf("'angebotspruefung': {"));
  assert.doesNotMatch(block, /24 Stunden/);
});

// PB-002: Optimierung und Abgrenzung zur Angebotsprüfung (18.12.2026)
const ap = read("einzelleistungen/angebotspruefung/index.html");
const apMain = ap.slice(ap.indexOf("<main>"), ap.indexOf("</main>"));
const ldOf = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

test("PB-002: Kurzantwort direkt nach dem Hero, vor der Ausgangslage", () => {
  const blick = main.indexOf('id="blick-heading"');
  assert.ok(blick > main.indexOf("<h1") && blick < main.indexOf('id="problem-heading"'));
  assert.match(text, /Der Prüfbericht-Check wertet den Prüfbericht aus, den eine zugelassene Überwachungsstelle \(ZÜS\) wie TÜV oder DEKRA/);
  assert.match(text, /Keine ZÜS-Prüfung und keine Betriebsfreigabe/);
});

test("PB-002: Abgrenzung auf beiden Seiten mit denselben Leistungen und unveränderten Preisen", () => {
  for (const [name, m] of [["pruefbericht-check", main], ["angebotspruefung", apMain]]) {
    const t = m.slice(m.indexOf('id="welche-leistung"'));
    assert.ok(m.includes('id="welche-leistung"'), name);
    for (const s of ["Mängelangebot zum Prüfbericht prüfen", "Angebote zur Mängelbeseitigung einholen", "148 € je Aufzug zzgl. MwSt., derzeit auf Anfrage", "249 € je Aufzug zzgl. MwSt., derzeit auf Anfrage", "Ersteinschätzung kostenlos", "Keine ELEVONIQ-Leistung", "keine zugelassene Überwachungsstelle"]) {
      assert.ok(t.includes(s), `${name}: ${s}`);
    }
    assert.equal((t.match(/<td data-label="Ihre Situation">/g) || []).length, 5, name);
  }
  assert.ok(main.includes('href="/einzelleistungen/angebotspruefung/" data-pb-cta="abgrenzung-angebotspruefung"'));
  assert.ok(apMain.includes('href="/einzelleistungen/pruefbericht-check/" data-ap-cta="abgrenzung-pruefbericht"'));
  assert.ok(apMain.includes('href="/einzelleistungen/pruefbericht-check/" data-ap-cta="hero-pruefbericht"'));
});

test("PB-002: 148-€-Option als Mängelangebot zum Prüfbericht, Optionswerte und Preise unverändert", () => {
  assert.match(main, /<h3 style="margin-top:12px;">Mängelangebot zum Prüfbericht prüfen<\/h3>/);
  assert.match(main, /<option value="angebot_pruefen"[^>]*>Anfrage Mängelangebot prüfen: 148 € netto<\/option>/);
  assert.match(main, /<option value="angebote_einholen"[^>]*>Anfrage Angebote einholen: 249 € netto<\/option>/);
  assert.ok(main.includes('data-pb-orders="off"'), "Bestellschalter bleibt aus");
});

test("PB-002: Service-Schema nur mit sichtbaren Leistungen und veröffentlichten Preisen", () => {
  const svc = ldOf(html).find((b) => b["@type"] === "Service");
  assert.ok(svc);
  assert.deepEqual(svc.offers.map((o) => o.price), ["0", "148", "249"]);
  for (const o of svc.offers.slice(1)) assert.equal(o.priceSpecification.valueAddedTaxIncluded, false);
  for (const o of svc.offers) assert.ok(text.includes(o.name) || o.name === "Prüfbericht auswerten", o.name);
  assert.match(svc.description, /Keine ZÜS-Prüfung/);
});

test("PB-002: neue FAQ sichtbar und im Schema", () => {
  const faq = ldOf(html).find((b) => b["@type"] === "FAQPage");
  const names = faq.mainEntity.map((q) => q.name);
  assert.ok(names.includes("Worin unterscheiden sich Prüfbericht-Check und Angebotsprüfung?"));
  assert.ok(names.includes("Kann ELEVONIQ die Aufzugsprüfung durchführen?"));
  for (const q of faq.mainEntity) assert.doesNotMatch(q.acceptedAnswer.text, /<[a-z]/);
});

test("PB-002: Angebotsprüfung nur in Snippet und Abgrenzung geändert", () => {
  assert.match(ap, /<title>Aufzugsangebot prüfen lassen: Reparatur &amp; Modernisierung \| ElevonIQ<\/title>/);
  assert.ok(ap.includes('<meta name="description" content="Reparatur-, Wartungs- oder Modernisierungsangebot für Ihren Aufzug hochladen: kostenlose Ersteinschätzung zu Preisniveau, Umfang und technischer Notwendigkeit. Herstellerneutral.">'));
  assert.ok(apMain.includes("199 €"), "Preis der vertieften Prüfung unverändert");
  assert.ok(ap.includes('id="angebotspruefung-formular"'));
});

test("PB-002: Abgrenzungs-Klicks nur mit Consent und ohne personenbezogene Daten", () => {
  assert.match(ap, /'event','angebotspruefung_cta_click',\{cta_position:el\.getAttribute\('data-ap-cta'\)\}/);
  const s = ap.slice(ap.indexOf("PB-002: Klicks"));
  assert.match(s, /hasAnalytics\(\)/);
  assert.doesNotMatch(s, /email|vorname|nachname|firma|files/);
});
