// Betreiberpflichten: gemeinsamer Pflichtenkatalog, fachliche Korrekturen (Vorgabe 11.12.2026),
// SEO-Vorgaben, Leistungslinks, Tracking und druckbare Übersicht.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { build } from "../scripts/build-betreiberpflichten.mjs";
import { PFLICHTEN, LEISTUNGEN, FAQ, WIRTSCHAFTLICH } from "../scripts/betreiberpflichten/katalog.mjs";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const MAIN = "betreiberpflichten/index.html";
const SB = "betreiberpflichten/schaubild/index.html";
const main = read(MAIN);
const sb = read(SB);
const body = (h) => h.slice(h.indexOf("<main>"), h.indexOf("</main>"));
const text = (h) => body(h).replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ")
  .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const mainText = text(main);
const sbText = text(sb);
const head = (h) => h.slice(0, h.indexOf("</head>"));

test("Seiten entsprechen dem Pflichtenkatalog (Build ist aktuell)", () => {
  for (const [f, { before, after }] of Object.entries(build({ write: false }))) {
    assert.equal(before, after, `${f} veraltet: node scripts/build-betreiberpflichten.mjs ausführen`);
  }
});

test("SEO: Title, Meta-Description und H1 laut Vorgabe; URL und Canonical unverändert", () => {
  assert.match(main, /<title>Betreiberpflichten für Aufzüge: Vorschriften &amp; Checkliste \| ElevonIQ<\/title>/);
  assert.match(main, /<meta name="description" content="Welche Pflichten haben Aufzugsbetreiber\? Erfahren Sie alles zu Prüfungen, Wartung, Betriebskontrolle, Notruf und Dokumentation\. Mit praktischer Checkliste\.">/);
  const h1 = [...main.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)];
  assert.equal(h1.length, 1);
  assert.equal(h1[0][1].trim(), "Betreiberpflichten für Aufzüge – was Eigentümer und Hausverwaltungen beachten müssen");
  assert.match(main, /<link rel="canonical" href="https:\/\/elevoniq\.de\/betreiberpflichten\/">/);
  assert.match(sb, /<link rel="canonical" href="https:\/\/elevoniq\.de\/betreiberpflichten\/schaubild\/">/);
});

test("Katalog: jede Pflicht vollständig, mit amtlicher Rechtsgrundlage und Leistung", () => {
  for (const p of PFLICHTEN) {
    for (const k of ["titel", "kurz", "beschreibung", "fuerWen", "wann", "unterlagen", "recht"]) assert.ok(p[k] && p[k].length > 5, `${p.id}.${k}`);
    assert.ok(p.tun.length >= 2, `${p.id}.tun`);
    assert.match(p.recht, /BetrSichV|TRBS/, p.id);
    assert.ok(LEISTUNGEN[p.cta[0]], `${p.id}: Leistung ${p.cta[0]}`);
    for (const k of p.weitere) assert.ok(LEISTUNGEN[k], `${p.id}: ${k}`);
    assert.match(main, new RegExp(`<article class="bp-card" id="${p.id}">`));
  }
});

test("Fundstellen laut fachlicher Vorgabe", () => {
  const recht = Object.fromEntries(PFLICHTEN.map((p) => [p.id, p.recht]));
  assert.match(recht.instandhaltung, /§ 10 BetrSichV, Anhang 1 Nr\. 4\.2 BetrSichV, TRBS 3121 Abschnitt 3\.4\.1/);
  assert.match(recht.betriebskontrolle, /Anhang 1 Nr\. 4\.6 i\. V\. m\. § 4 Abs\. 5 BetrSichV; TRBS 3121 Abschnitt 3\.3\.2/);
  assert.match(recht["notruf-notfallplan"], /Anhang 1 Nr\. 4\.1/);
  assert.match(recht.gefaehrdungsbeurteilung, /§ 3 BetrSichV/);
  assert.match(recht.gefaehrdungsbeurteilung, /§ 3 Abs\. 8/);
  assert.match(recht["pruefung-vor-inbetriebnahme"], /§ 15 BetrSichV, Anhang 2 Abschnitt 2 Nr\. 3/);
  assert.match(recht["wiederkehrende-pruefungen"], /§ 16 BetrSichV, Anhang 2 Abschnitt 2 Nr\. 4/);
  assert.match(recht.dokumentation, /§ 17 BetrSichV/);
  assert.match(recht.unfallmeldung, /§ 19 BetrSichV/);
  const wp = PFLICHTEN.find((p) => p.id === "wiederkehrende-pruefungen");
  assert.match(wp.wann, /spätestens nach zwei Jahren/);
  assert.match(wp.wann, /Zwischenprüfung/);
  assert.match(PFLICHTEN.find((p) => p.id === "maengel").beschreibung, /außer Betrieb zu nehmen und gegen Benutzung zu sichern/);
});

test("Keine pauschalen oder unbelegten Aussagen mehr (beide Seiten)", () => {
  const bad = [/11 festgelegten Punkten/, /12 definierten Punkten/, /[Ss]eit 2020/, /analoge Übertragung/, /monatl(\.|iche) (Funktions)?[Pp]rüfung/,
    /2–4 ?(Mal|×)/, /§ ?2 BetrSichV:/, /BetrSichV §14/, /ÜAnlG/, /haften Sie persönlich/, /Kein anderer einzelner Dienstleister/,
    /bevor die Behörde/, /rechtssicher/, /geringfügige[^.]{0,40}innerhalb eines Jahres/, /Prüfplakette/, /DIN EN 13015/,
    /Nach ca\. 10 Betriebsjahren/, /Für alles\. Immer\./, /Schulung[^.]{0,30}alle 2–3 Jahre/, /Betriebsuntersagung/, /OWiG/];
  for (const [name, t, h] of [["Hauptseite", mainText, head(main)], ["Schaubild", sbText, head(sb)]]) {
    for (const re of bad) {
      assert.doesNotMatch(t, re, `${name}: ${re}`);
      assert.doesNotMatch(h, re, `${name} (head): ${re}`);
    }
  }
});

test("Fachliche Vorgaben 12.12.2026: neutral, ohne ElevonIQ-Empfehlungen; Intervalle nach Regelwerk", () => {
  const by = Object.fromEntries(PFLICHTEN.map((p) => [p.id, p]));
  // Keine ElevonIQ-Empfehlungen im gesetzlichen Pflichtenkatalog und auf der Betreiberpflichten-Seite
  assert.doesNotMatch(JSON.stringify(PFLICHTEN), /ElevonIQ empfiehlt|Empfehlung/);
  assert.doesNotMatch(mainText + sbText, /ElevonIQ empfiehlt|[Uu]nsere Empfehlung/);
  // Kein pauschales Mindestintervall
  assert.doesNotMatch(JSON.stringify(PFLICHTEN) + mainText + sbText, /mindestens einmal im (Monat|Jahr)/);
  assert.match(by.betriebskontrolle.wann, /Die Kontrollintervalle richten sich nach Art und Umfang der Verwendung der Aufzugsanlage/);
  assert.match(by.betriebskontrolle.beschreibung, /zwölf Kontrollpunkte/);
  assert.match(by.betriebskontrolle.unterlagen, /Dokumentation empfohlen/);
  assert.match(by.instandhaltung.beschreibung, /regelmäßig und entsprechend ihrer Nutzung, Bauart sowie den Herstellervorgaben fachkundig zu warten/);
  for (const w of ["VDI 3810 Blatt 6 (Ausgabe Januar 2022, Anhang A)", "hochfrequentierte und sicherheitsrelevante Anlagen monatlich",
    "stark frequentierte Anlagen alle zwei Monate", "normal frequentierte Anlagen alle drei Monate", "gering frequentierte Anlagen alle sechs Monate",
    "Herstellervorgaben sind vorrangig zu berücksichtigen"]) assert.ok(by.instandhaltung.wann.includes(w), w);
  assert.match(by["wiederkehrende-pruefungen"].wann, /jährlich im Wechsel/);
  assert.match(by["notruf-notfallplan"].beschreibung, /zertifizierte Notrufleitstelle aufgeschaltet/);
  assert.match(by.gefaehrdungsbeurteilung.wann, /aktuell halten und anlassbezogen aktualisieren/);
  for (const w of ["vor Ort vollständig und aktuell", "VDE-Prüfprotokolle", "Schaltpläne", "elektrische Unterlagen", "Konformitätserklärung"]) {
    assert.ok(by.dokumentation.beschreibung.includes(w), w);
  }
});

test("Betriebskontrolle-Leistungsseite: monatliche Kontrolle als Leistung, nicht als gesetzliche Vorgabe", () => {
  const t = read("laufende-betreuung/betriebskontrolle/index.html").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(t, /Eine pauschale gesetzliche Monatsfrist gibt es nicht/);
  assert.match(t, /Full-Service umfasst eine monatliche persönliche Betriebskontrolle/);
});

test("Wissen-Seite: Pflichten-Box widerspricht dem Katalog nicht", () => {
  const w = read("wissen/index.html");
  for (const bad of [/2[–-]4x\/Jahr/, /Zwischenprüfung \(jährlich\)/, /Die 8 Pflichten/, /mindestens einmal im (Monat|Jahr)/]) assert.doesNotMatch(w, bad, String(bad));
  for (const ok of ["jährlich im Wechsel", "nach Nutzung, Bauart und Herstellervorgaben", "nach Art und Umfang der Verwendung", "zertifizierte Notrufleitstelle", "anlassbezogen aktualisieren", "vollständig und aktuell"]) {
    assert.ok(w.includes(ok), ok);
  }
});

test("Kostenumlage ist kaufmännisches Thema, keine Pflicht", () => {
  assert.ok(!PFLICHTEN.some((p) => /BetrKV|[Uu]mlage/.test(JSON.stringify(p))));
  assert.match(mainText, /Kaufmännisch: Kostenumlage auf Mieter/);
  assert.match(mainText, /keine Betreiberpflicht/);
});

test("Wirtschaftliche Leistungen sind als solche gekennzeichnet", () => {
  assert.match(mainText, /Diese Leistungen sind keine gesetzlichen Pflichten/);
  for (const w of WIRTSCHAFTLICH) assert.ok(main.includes(`href="${LEISTUNGEN[w.key].url}"`), w.key);
});

test("Wer ist Betreiber: freigegebene Formulierung (TRBS 3121 Abschnitt 2.1)", () => {
  assert.match(mainText, /Wer ist Betreiber: Eigentümer oder Hausverwaltung\?/);
  assert.match(mainText, /Maßgeblich hierbei ist die privatrechtliche Ausgestaltung der Verantwortung für die Sicherheit einer Aufzugsanlage/);
});

test("Leistungslinks: alle geforderten Leistungen verlinkt, nur existierende Seiten", () => {
  for (const url of ["/einzelleistungen/gefaehrdungsbeurteilung/", "/einzelleistungen/pruefbericht-check/", "/laufende-betreuung/betriebskontrolle/",
    "/einzelleistungen/notruf-umruestung/", "/einzelleistungen/vertragscheck/", "/einzelleistungen/wartungsvertrag-ausschreiben/",
    "/einzelleistungen/zustandsbericht/", "/einzelleistungen/angebotspruefung/", "/laufende-betreuung/elevator-hub/", "/laufende-betreuung/all-inclusive/",
    "/betreiberpflichten/schaubild/"]) {
    assert.ok(body(main).includes(`href="${url}`), url);
  }
  for (const h of [main, sb]) {
    for (const m of body(h).matchAll(/href="(\/[^"#?]*)/g)) {
      assert.ok(existsSync(new URL("." + m[1] + "index.html", root)), `Seite existiert nicht: ${m[1]}`);
    }
  }
});

test("FAQ: Schema entspricht genau den sichtbaren Fragen", () => {
  const blocks = [...main.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const faq = blocks.find((b) => b["@type"] === "FAQPage");
  const visible = [...main.matchAll(/<summary>(.*?)<\/summary>/g)].map((m) => m[1]);
  assert.deepEqual(faq.mainEntity.map((q) => q.name), visible);
  assert.equal(visible.length, FAQ.length);
  assert.ok(blocks.some((b) => b["@type"] === "WebPage" && b.dateModified));
});

test("HUB: keine Pflichtanmeldung, nur vorhandene Funktionen", () => {
  assert.match(mainText, /Für eine Leistungsanfrage brauchen Sie keine Anmeldung/);
  for (const f of ["Digitale Akte", "Fristen-Management", "Kommunikation"]) {
    assert.ok(read("laufende-betreuung/elevator-hub/index.html").includes(f), `HUB-Seite nennt ${f} nicht`);
  }
});

test("Tracking: CTA-Klicks nur mit Einwilligung, nicht als Anfrage gezählt", () => {
  for (const h of [main, sb]) {
    assert.match(h, /'betreiberpflichten_cta_click'/);
    assert.match(h, /hasAnalytics\(\)/);
    assert.doesNotMatch(h, /form_submit_kontakt/);
  }
  assert.ok((main.match(/data-bp-cta="/g) || []).length >= PFLICHTEN.length + 4);
});

test("Schaubild: druckbare Übersicht ohne Registrierung", () => {
  assert.match(sb, /id="sb-print"/);
  assert.match(sb, /window\.print\(\)/);
  assert.match(sb, /@media print/);
  assert.equal((sb.match(/<tr>\s*<th scope="row">/g) || []).length, PFLICHTEN.length);
  assert.doesNotMatch(body(sb), /<form|type="email"/);
  assert.match(sbText, /ohne Registrierung/);
  assert.ok(main.includes('href="/betreiberpflichten/schaubild/"'));
});
