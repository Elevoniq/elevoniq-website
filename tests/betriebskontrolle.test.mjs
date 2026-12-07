// Leistungsseite Aufzugswärter & Betriebskontrolle: Kostenrechner, SEO, Struktur,
// kaufmännische Vorgaben, fachliche Aussagen und Übergabe ins Anfrageformular.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("laufende-betreuung/betriebskontrolle/index.html", root), "utf8");
const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const plain = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const mainText = plain(main);

const src = readFileSync(new URL("assets/js/betriebskontrolle.js", root), "utf8");
const ctx = { window: {} };
vm.runInNewContext(src, ctx);
const B = ctx.window.ElevonIQBetriebskontrolle;

test("Rechner: Preise und Formeln laut Vorgabe (Cent-genau)", () => {
  assert.equal(B.PRICE_CENTS.app, 599);
  assert.equal(B.PRICE_CENTS.fullService, 3900);
  for (const n of [1, 2, 3, 7, 10, 25, 100, 999]) {
    const r = B.calculate(n);
    assert.equal(r.appMonthly, n * 599);
    assert.equal(r.appYearly, n * 599 * 12);
    assert.equal(r.fullMonthly, n * 3900);
    assert.equal(r.fullYearly, n * 3900 * 12);
  }
  const r = B.calculate("10");
  assert.equal(B.formatEuro(r.appMonthly), "59,90 €");
  assert.equal(B.formatEuro(r.appYearly), "718,80 €");
  assert.equal(B.formatEuro(r.fullMonthly), "390,00 €");
  assert.equal(B.formatEuro(r.fullYearly), "4.680,00 €");
  assert.equal(B.formatEuro(B.calculate(999).fullYearly), "467.532,00 €");
});

test("Rechner: ungültige Eingaben ergeben kein Ergebnis", () => {
  for (const v of ["", "0", "-1", "1.5", "2,5", "abc", "1000", " ", null, undefined]) {
    assert.equal(B.calculate(v), null, String(v));
  }
  assert.equal(B.parseCount(" 12 "), 12);
});

test("Startwerte im HTML stimmen mit dem Rechner überein (1 Aufzug)", () => {
  const r = B.calculate(1);
  for (const key of ["appMonthly", "appYearly", "fullMonthly", "fullYearly"]) {
    const m = main.match(new RegExp(`data-bk-out="${key}">([^<]+)<`));
    assert.ok(m, key);
    assert.equal(m[1].replace(/&nbsp;/g, " "), B.formatEuro(r[key]), key);
  }
});

test("SEO: Titel, Meta-Description, H1, Canonical, indexierbar", () => {
  assert.match(html, /<title>Aufzugswärter ab 39 € im Monat \| ElevonIQ<\/title>/);
  assert.match(html, /<meta name="description" content="Aufzugswärter für 39 € monatlich inklusive Mängelverfolgung oder digitale Betriebskontrolle per App für 5,99 €\. Jetzt kostenlos beraten lassen\.">/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(html, /<h1>Aufzugswärter &amp; Betriebskontrolle<\/h1>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/elevoniq\.de\/laufende-betreuung\/betriebskontrolle\/">/);
  assert.doesNotMatch(html, /noindex|nofollow/i);
});

test("keine übersprungenen Überschriftenebenen", () => {
  const levels = [...main.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i++) {
    assert.ok(levels[i] <= levels[i - 1] + 1, `Sprung von h${levels[i - 1]} auf h${levels[i]}`);
  }
});

test("Seitenstruktur: acht Abschnitte in vorgegebener Reihenfolge", () => {
  const order = ['class="page-hero"', 'id="leistungsmodelle"', 'id="kostenrechner"', 'id="ablauf"',
    'id="betreiberpflichten"', 'id="elevator-hub"', 'id="faq"', 'id="anfragen"'];
  let last = -1;
  for (const marker of order) {
    const i = main.indexOf(marker);
    assert.ok(i > last, `${marker} fehlt oder steht an falscher Stelle`);
    last = i;
  }
});

test("Primäre und sekundäre Keywords im Inhalt", () => {
  for (const k of ["Aufzugswärter", "Betriebskontrolle", "Aufzugswärter Kosten", "Aufzugswärter beauftragen",
    "Aufzugswärter App", "TRBS 3121", "Aufzugswärter Pflicht", "Inaugenscheinnahme", "Aufzugswärter-Checkliste", "Betreiberpflichten"]) {
    assert.ok(mainText.includes(k), k);
  }
});

test("kaufmännische Vorgaben: Preise, Laufzeit, Ausschlüsse", () => {
  assert.ok(mainText.includes("5,99 € netto je Aufzug und Betriebskontrolle"));
  assert.ok(mainText.includes("39 € netto je Aufzug und Monat"));
  assert.ok(mainText.includes("Mindestvertragslaufzeit 24 Monate"));
  assert.ok(mainText.includes("Reparaturkosten und die eigentliche Mängelbeseitigung sind nicht im Preis enthalten"));
  assert.ok(mainText.includes("Nicht enthalten: aktive Mängelverfolgung und Einholung von Angeboten durch ElevonIQ"));
  assert.ok(mainText.includes("eigene Personal- und Organisationskosten"));
  assert.ok(mainText.includes("Wir kontrollieren nicht nur. Wir kümmern uns auch darum, was danach passiert."));
  // Vertriebspartner-Kondition und Wettbewerber nicht auf der Seite
  assert.doesNotMatch(html, /facilioo|49\s?(€|&#x20AC;|Euro)/i);
  assert.doesNotMatch(main, /SAFECON|SÜSS|Süss|Die Aufzugwärter|KONE|Kone|Schindler|Haushahn|OTIS|TK Elevator/);
  // keine pauschalen Einsparversprechen
  assert.doesNotMatch(mainText, /sparen Sie|Ersparnis|Einsparung|günstiger als/i);
});

test("fachliche Aussagen: keine pauschale Monatspflicht, Umlage, Haftungsfreistellung, Ersatz durch ELEVATOR LIVE", () => {
  assert.doesNotMatch(html, /BetrSichV\s?§\s?10|§\s?10 BetrSichV/);
  assert.doesNotMatch(mainText, /vollständig (als Betriebskosten )?umlagefähig|Vollständig umlagefähig/i);
  assert.doesNotMatch(mainText, /(gesetzlich|vorgeschrieben)[^.]{0,40}(monatlich|wöchentlich)|(monatlich|wöchentlich)[^.]{0,40}(gesetzlich vorgeschrieben|Pflicht ist)/i);
  assert.doesNotMatch(mainText, /haftungsfrei|von der Haftung befreit|keine Haftung mehr/i);
  assert.doesNotMatch(mainText, /ELEVATOR LIVE ersetzt (den Aufzugswärter|die Betriebskontrolle|sämtliche)/);
  assert.ok(mainText.includes("Eine pauschale gesetzliche Monatsfrist gibt es nicht"));
  assert.ok(mainText.includes("Das erforderliche Kontrollintervall richtet sich nach Art und Umfang der Nutzung der Aufzugsanlage sowie den anlagenspezifischen Anforderungen."));
  assert.ok(mainText.includes("Sind häufigere Kontrollen erforderlich, erhalten Sie ein individuelles Angebot"));
  assert.ok(mainText.includes("Sie ersetzt nicht sämtliche persönlichen Kontrollen vor Ort"));
  assert.ok(mainText.includes("eine vollständige Haftungsbefreiung ist damit nicht verbunden"));
  assert.ok(mainText.includes("Regelmäßige Aufzugsbetriebskontrollen können grundsätzlich zu den umlagefähigen Betriebskosten gemäß § 2 Nr. 7 BetrKV gehören. Maßgeblich sind der konkrete Leistungsumfang und die mietvertraglichen Regelungen."));
  assert.ok(mainText.includes("§ 1 Abs. 2 BetrKV"));
});

test("Rechtsgrundlagen laut geprüfter Quellenlage", () => {
  for (const ref of ["Anhang 1 Nr. 4.6", "§ 4 Abs. 5 Satz 3 BetrSichV", "TRBS 3121", "Abschnitt 3.3.2", "17.10.2025", "§ 3 BetrSichV"]) {
    assert.ok(mainText.includes(ref), ref);
  }
  // Anhang 2 Abschnitt 2 nicht als Grundlage der Aufzugswärterkontrollen
  assert.doesNotMatch(mainText, /Anhang 2 Abschnitt 2/);
  assert.ok(mainText.includes("ersetzt keine vorgeschriebenen Prüfungen durch eine zugelassene Überwachungsstelle (ZÜS) und keine erforderliche Instandhaltung"));
  // Dokumentation nur als Empfehlung der TRBS
  assert.ok(mainText.includes("Die TRBS 3121 empfiehlt, die Betriebskontrollen zu dokumentieren"));
  assert.doesNotMatch(mainText, /(gesetzlich|Pflicht)[^.]{0,30}(zu )?dokumentier|Dokumentationspflicht/i);
  // App: keine unbelegte Plattformangabe, keine Mindestlaufzeit
  assert.doesNotMatch(main, /iOS|Android/);
  assert.ok(mainText.includes("Mobile Betriebskontrolle per Smartphone"));
  for (const k of ["Zugänge", "Türfunktionen", "Haltegenauigkeit", "Fahrkorbbeleuchtung", "Notrufeinrichtung", "sichtbare Beschädigungen"]) assert.ok(mainText.includes(k), k);
});

test("strukturierte Daten: gültig, FAQ deckungsgleich mit sichtbaren Fragen, Preise im Service", () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
  for (const b of blocks) assert.doesNotMatch(JSON.stringify(b), /&#\d+;|&amp;/);
  const faq = blocks.find((b) => b["@type"] === "FAQPage");
  const visible = [...main.matchAll(/<summary>(.*?)<\/summary>\s*<div class="faq-answer">(.*?)<\/div>/gs)].map((m) => [plain(m[1]), plain(m[2])]);
  assert.ok(visible.length >= 8);
  assert.deepEqual(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), visible);
  const service = blocks.find((b) => b["@type"] === "Service");
  const prices = service.offers.map((o) => o.priceSpecification.price).sort((a, b) => a - b);
  assert.deepEqual(prices, [5.99, 39]);
  for (const o of service.offers) assert.equal(o.priceSpecification.valueAddedTaxIncluded, false);
});

test("Formular: Leistungsmodell-Auswahl passt zu Rechner und Server, Tracking unverändert", () => {
  const select = main.match(/<select[^>]*name="leistungsmodell"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(select, "Auswahl Leistungsmodell fehlt");
  const values = [...select[1].matchAll(/value="([^"]*)"/g)].map((m) => m[1]).filter(Boolean);
  assert.deepEqual(values, [...B.MODELS]);
  const api = readFileSync(new URL("api/contact.js", root), "utf8");
  for (const v of values) assert.match(api, new RegExp(`'${v}':`));
  for (const m of main.matchAll(/data-bk-model="([^"]+)"/g)) assert.ok(B.MODELS.includes(m[1]), m[1]);
  assert.match(main, /name="produkt" value="betriebskontrolle"/);
  assert.match(main, /name="anzahl_aufzuege" required/);
  assert.match(html, /assets\/js\/contact-form\.js" defer/);
  assert.match(html, /assets\/js\/betriebskontrolle\.js" defer/);
  // Seitenskript sendet keine Analytics-Events (keine personenbezogenen Daten an GA4)
  assert.doesNotMatch(src, /dataLayer|gtag/);
});

test("interne Links im Inhalt zeigen auf existierende Seiten", () => {
  const links = [...new Set([...main.matchAll(/href="(\/[^"#?]*)"/g)].map((m) => m[1]))];
  for (const l of ["/betreiberpflichten/", "/einzelleistungen/gefaehrdungsbeurteilung/", "/laufende-betreuung/elevator-hub/", "/laufende-betreuung/iot-monitoring/"]) {
    assert.ok(links.includes(l), `Link fehlt: ${l}`);
  }
  for (const l of links) assert.ok(existsSync(new URL("." + l + "index.html", root)), `Seite existiert nicht: ${l}`);
});

test("Bilder haben Alt-Text und feste Abmessungen", () => {
  for (const img of main.matchAll(/<img[^>]*>/g)) {
    assert.match(img[0], /alt="[^"]{8,}"/);
    assert.match(img[0], /width="\d+" height="\d+"/);
  }
});
