import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// Statische Pruefung der Seite /einzelleistungen/vertragscheck/ (SEO-Arbeitspaket 4, Phase 1)
// und der Auswahlpruefung in assets/js/vertragscheck.js.
const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const html = read("einzelleistungen/vertragscheck/index.html");
const js = read("assets/js/vertragscheck.js");
const main = html.slice(html.indexOf("<main>"), html.indexOf("</main>"));
const text = main.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ");

test("SEO: Title, H1 und Meta-Description wie vorgegeben, Canonical unveraendert", () => {
  assert.match(html, /<title>Aufzug-Wartungsvertrag kostenlos prüfen \| ElevonIQ<\/title>/);
  assert.match(html, /<h1>Wartungsvertrag für Ihren Aufzug kostenlos prüfen lassen<\/h1>/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, "genau eine H1");
  assert.ok(html.includes('<meta name="description" content="Lassen Sie Ihren Aufzugswartungsvertrag kostenlos und herstellerneutral prüfen. Kosten, Leistungen und Optimierungspotenzial auf einen Blick.">'));
  assert.ok(html.includes('<link rel="canonical" href="https://elevoniq.de/einzelleistungen/vertragscheck/">'));
});

test("SEO: Keywords natuerlich im Inhalt", () => {
  for (const kw of [/Wartungsvertrag für Ihren Aufzug|Wartungsvertrag für Aufzüge/, /Wartungsvertrag prüfen|Wartungsvertrag kostenlos prüfen/, /Wartungsvertragscheck/, /Wartungskosten/, /Vollwartungsvertrag|Vollwartung/, /Teilwartungsvertrag/, /Wartungsverträge vergleichen|Wartungsvertrag mit anderen vergleichen/, /Wartungsvertrag kündigen/]) {
    assert.match(text, kw);
  }
});

test("Seitenstruktur: Hero, Schwachstellen, Umfang, Ablauf, Formular, Weiterfuehrendes, FAQ, CTA in dieser Reihenfolge", () => {
  const ids = ["schwachstellen-heading", "umfang-heading", "ablauf-heading", "formular-heading", "weiter-heading", "faq-heading", "cta-heading"];
  let last = main.indexOf("<h1");
  for (const id of ids) {
    const pos = main.indexOf(`id="${id}"`);
    assert.ok(pos > last, `${id} fehlt oder steht an falscher Stelle`);
    last = pos;
  }
});

test("Inhalt: unbelegte Aussagen und Versprechen sind entfernt", () => {
  for (const banned of [/Google Cloud|Frankfurt|eigene Infrastruktur/i, /80\s*%/, /20\s*%/, /wahrscheinlich zu viel/i, /48\s*(h|Stunden)/i, /Erfolgshonorar|Erfolgsbasis|Einsparung/i, /im ELEVATOR HUB.{0,40}abrufbar/i, /Normreferenz/i, /BetrSichV-Konformität|ZÜS-Konformität/i, /Löschfrist|90 Tage/i, /documents@elevoniq\.de/]) {
    assert.doesNotMatch(text, banned);
  }
});

test("Inhalt: Bearbeitungszeit, Marktpreisvergleich, Abgrenzung Rechtsberatung und kostenpflichtige Umsetzung", () => {
  assert.match(text, /In der Regel innerhalb von zwei Arbeitstagen nach Eingang vollständiger Unterlagen/);
  assert.match(text, /bei größeren Portfolios kann die Bearbeitungszeit abweichen/i);
  assert.ok(text.includes("Wir vergleichen Ihre Wartungskonditionen mit unseren Erfahrungs- und Vergleichswerten, soweit geeignete Vergleichsdaten vorliegen."));
  assert.match(text, /keine Rechtsberatung|Rechtsberatung, .* ist nicht Bestandteil/);
  assert.match(text, /nicht Teil des kostenlosen Checks; Umfang und Vergütung vereinbaren wir individuell/);
  assert.match(text, /per E-Mail/);
  assert.match(text, /WEG-Verwaltungen/);
});

test("Formular: keine AGB, kein Widerrufsverzicht, keine Verbraucher-Auswahl, kein mailto", () => {
  for (const banned of ["sf_agb", "widerrufsverzicht", "sf_widerruf", "sf_besteller_typ", "Verbraucher", "mailto:"]) {
    assert.ok(!main.includes(banned), `${banned} darf nicht im Formular stehen`);
  }
});

test("Formular: Pflichtfelder, optionale Felder, PDF-Mehrfachupload, Turnstile, Datenschutz-Link", () => {
  const form = main.slice(main.indexOf('<form id="vertragscheck-form"'), main.indexOf("</form>"));
  for (const n of ["name", "unternehmen", "email"]) assert.match(form, new RegExp(`name="${n}"[^>]*required`), n);
  for (const n of ["telefon", "anzahl_aufzuege", "nachricht"]) {
    const tag = form.match(new RegExp(`<(input|textarea)[^>]*name="${n}"[^>]*>`));
    assert.ok(tag, n);
    assert.ok(!tag[0].includes("required"), `${n} muss optional sein`);
  }
  assert.match(form, /type="file"[^>]*accept="\.pdf,application\/pdf"[^>]*multiple/);
  assert.match(form, /name="produkt" value="vertragscheck"/);
  assert.match(form, /class="cf-turnstile"/);
  assert.match(form, /href="\/datenschutz\/"/);
  assert.ok(html.includes("challenges.cloudflare.com/turnstile/v0/api.js"));
});

test("Interne Verlinkung auf alle vorgesehenen Seiten", () => {
  for (const href of ["/einzelleistungen/wartungsvertrag-ausschreiben/", "/einzelleistungen/angebotspruefung/", "/einzelleistungen/pruefbericht-check/", "/betreiberpflichten/", "/laufende-betreuung/all-inclusive/", "/laufende-betreuung/elevator-hub/", "/laufende-betreuung/iot-monitoring/"]) {
    assert.ok(main.includes(`href="${href}"`), href);
    assert.ok(fs.existsSync(new URL(`..${href}index.html`, import.meta.url)), `Ziel ${href} existiert nicht`);
  }
  assert.match(text, /Essentials/);
});

test("Strukturierte Daten: FAQPage deckt alle FAQ-Fragen ab, gueltiges JSON", () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const faq = blocks.find((b) => b["@type"] === "FAQPage");
  assert.ok(faq);
  const questions = [...main.matchAll(/<summary>(.*?)<\/summary>/g)].map((m) => m[1]);
  assert.ok(questions.length >= 6);
  assert.deepEqual(faq.mainEntity.map((q) => q.name), questions);
  const service = blocks.find((b) => b["@type"] === "Service");
  assert.equal(service.offers.price, "0");
});

test("Tracking: genau form_submit_kontakt mit produkt=vertragscheck, erst nach erfolgreicher Antwort, ohne PII", () => {
  const events = [...js.matchAll(/trackEvent\('([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(events, ["form_submit_kontakt"]);
  assert.match(js, /if \(r\.ok\) \{\s*sent = true;\s*trackEvent\('form_submit_kontakt', \{ produkt: PRODUKT \}/);
  assert.match(js, /var PRODUKT = 'vertragscheck';/);
  assert.match(js, /hasAnalytics\(\)/);
  // keine weiteren Parameter (Dateinamen, E-Mail, Unternehmen ...) im Event
  const call = js.match(/trackEvent\('form_submit_kontakt', (\{[^}]*\})/)[1];
  assert.equal(call.trim(), "{ produkt: PRODUKT }");
  assert.equal((js.match(/gtag\('event'/g) || []).length, 1, "nur ein generischer gtag-Aufruf im Helfer");
});

test("Danke-Seite kennt den Vertragscheck und nennt keine 24-Stunden-Zusage dafuer", () => {
  const danke = read("danke/index.html");
  assert.match(danke, /'vertragscheck':/);
  assert.match(danke, /zwei Arbeitstagen/);
});

// Auswahlpruefung im Browser-Skript (ohne DOM)
const sandbox = { window: {} };
vm.runInNewContext(js, sandbox);
const vc = sandbox.window.ElevonIQVertragscheck;
const f = (name, size, type = "application/pdf", lastModified = 1) => ({ name, size, type, lastModified });

test("Auswahl: mindestens eine Datei, nur PDF, hoechstens 5, zusammen hoechstens 4 MB (4.000.000 Byte)", () => {
  assert.equal(vc.MAX_FILES, 5);
  assert.equal(vc.MAX_TOTAL_BYTES, 4000000);
  assert.match(vc.selectionError([]), /mindestens/);
  assert.equal(vc.selectionError([f("a.pdf", 1000)]), "");
  assert.equal(vc.selectionError([f("a.PDF", 1000, "")]), "");
  assert.match(vc.selectionError([f("a.png", 1000, "image/png")]), /nur PDF/);
  assert.match(vc.selectionError([f("a.docx", 1000, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")]), /nur PDF/);
  assert.match(vc.selectionError([1, 2, 3, 4, 5, 6].map((i) => f(`d${i}.pdf`, 10))), /höchstens 5/);
  assert.equal(vc.selectionError([1, 2, 3, 4].map((i) => f(`d${i}.pdf`, 1000000))), "", "genau 4 MB erlaubt");
  assert.match(vc.selectionError([f("a.pdf", 4000001)]), /4,1 MB groß, erlaubt sind höchstens 4 MB/);
  assert.match(vc.selectionError([f("a.pdf", 4400000)]), /4,4 MB groß/);
});

test("Auswahl: Mehrfachauswahl ohne Doppelte", () => {
  const a = f("a.pdf", 10, "application/pdf", 1);
  const b = f("b.pdf", 10, "application/pdf", 2);
  const merged = vc.mergeFiles([a], [a, b]);
  assert.deepEqual(merged.map((x) => x.name), ["a.pdf", "b.pdf"]);
});

test("Teaser auf Startseite und Einzelleistungen-Uebersicht: neues Leistungsversprechen, ohne 48 h, BetrSichV, Erfolgshonorar", () => {
  const teaser = (file) => {
    const s = read(file);
    const i = s.search(/href="(\/einzelleistungen\/)?vertragscheck\/(index\.html)?" class="card card-link/);
    assert.ok(i >= 0, file);
    return s.slice(i, s.indexOf("</a>", i)).replace(/<[^>]+>/g, " ");
  };
  for (const file of ["index.html", "einzelleistungen/index.html"]) {
    const t = teaser(file);
    assert.match(t, /[Kk]ostenlos/);
    assert.match(t, /unverbindlich/);
    assert.match(t, /herstellerneutral/);
    assert.match(t, /technisch/);
    assert.match(t, /kaufmännisch/);
    assert.match(t, /schriftliche[n]? Handlungsempfehlungen/);
    assert.match(t, /zwei Arbeitstagen/);
    assert.doesNotMatch(t, /48|BetrSichV|Erfolgshonorar|Einsparung|Befund|Klauselrisiken|Abrechnungsfehler/);
  }
});

test("Skript: Anfrage-ID bleibt bei Wiederholung gleich, Dateianzahl wird mitgeschickt, 409 wird behandelt", () => {
  assert.match(js, /var requestId = newRequestId\(\);/);
  assert.match(js, /data\.set\('anfrage_id', requestId\)/);
  assert.match(js, /data\.set\('dateien_anzahl', String\(files\.length\)\)/);
  assert.match(js, /r\.status === 409/);
  assert.equal((js.match(/= newRequestId\(\)/g) || []).length, 1, "keine neue ID pro Versuch");
});
