// SEO-Grundprüfung der GBU-Leistungsseite: Überschriften, Meta, Canonical,
// strukturierte Daten, Alt-Texte und interne Links.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("einzelleistungen/gefaehrdungsbeurteilung/index.html", root), "utf8");
const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const text = (s) => s.replace(/<[^>]+>/g, "").replace(/&#228;/g, "ä").replace(/&#252;/g, "ü").replace(/&amp;/g, "&").trim();

test("genau eine H1, keine übersprungenen Überschriftenebenen", () => {
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  const levels = [...main.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i++) {
    assert.ok(levels[i] <= levels[i - 1] + 1, `Sprung von h${levels[i - 1]} auf h${levels[i]}`);
  }
});

test("optimierte Zwischenüberschriften vorhanden, alte entfernt", () => {
  const h2 = [...main.matchAll(/<h2[^>]*>(.*?)<\/h2>/gs)].map((m) => text(m[1]));
  for (const t of [
    "Gefährdungsbeurteilung für Aufzüge – Beispiel und Muster",
    "Wann benötigen Sie eine Gefährdungsbeurteilung für Ihren Aufzug?",
    "Leistungsumfang Ihrer Gefährdungsbeurteilung",
    "Digitale Gefährdungsbeurteilung im ELEVATOR HUB",
    "Gefährdungsbeurteilung für Aufzüge: Pflichten und Konsequenzen",
    "So erstellen wir Ihre Gefährdungsbeurteilung",
    "Was kostet eine Gefährdungsbeurteilung für Aufzüge?",
    "Häufige Fragen zur Gefährdungsbeurteilung und TRBS 1115-1",
  ]) assert.ok(h2.includes(t), t);
  for (const old of ["So sieht Ihre Gefährdungsbeurteilung aus", "Für wen ist das?", "Was Sie bekommen",
    "GBU-Daten, die Dienstleister direkt nutzen können", "Was passiert ohne GBU?", "So läuft es ab",
    "Preis & Transparenz", "Häufige Fragen"]) assert.ok(!h2.includes(old), old);
  assert.match(main, /keine allgemein verwendbare Vorlage/);
});

test("SEO-Titel, Meta-Beschreibung, Canonical und Indexierbarkeit unverändert", () => {
  assert.match(html, /<title>Gef&#228;hrdungsbeurteilung Aufzug ab 649 &#x20AC; \| ElevonIQ<\/title>/);
  assert.match(html, /<meta name="description" content="Gefährdungsbeurteilung für Aufzüge inkl\. Cybersecurity nach TRBS 1115-1\. Herstellerunabhängig, prüffähig und ab 649 € netto\. Jetzt anfragen\.">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/elevoniq\.de\/einzelleistungen\/gefaehrdungsbeurteilung\/">/);
  assert.doesNotMatch(html, /noindex|nofollow/i);
});

test("strukturierte Daten gültig und ohne HTML-Entities", () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => m[1]);
  assert.ok(blocks.length >= 1);
  for (const b of blocks) {
    const data = JSON.parse(b);
    assert.doesNotMatch(JSON.stringify(data), /&#\d+;|&amp;/);
  }
});

test("Dokumentenbilder haben aussagekräftige Alt-Texte", () => {
  const imgs = [...main.matchAll(/<img[^>]*src="[^"]*gbu-seite-\d+\.png"[^>]*>/g)].map((m) => m[0]);
  assert.equal(imgs.length, 4);
  for (const i of imgs) assert.match(i, /alt="Beispiel einer Gefährdungsbeurteilung für einen Aufzug \(anonymisiert\), Seite \d+: [^"]{8,}"/);
});

test("interne Links im Inhalt zeigen auf existierende Seiten", () => {
  const links = [...new Set([...main.matchAll(/href="(\/[^"#?]*)"/g)].map((m) => m[1]))];
  for (const l of ["/laufende-betreuung/elevator-hub/", "/einzelleistungen/pruefbericht-check/", "/betreiberpflichten/"]) {
    assert.ok(links.includes(l), `Link fehlt: ${l}`);
  }
  for (const l of links) assert.ok(existsSync(new URL("." + l + "index.html", root)), `Seite existiert nicht: ${l}`);
});

test("fachlich freigegebene Formulierungen: keine absoluten Rechtsaussagen mehr", () => {
  for (const bad of [/30\.000/, /§25|&#167;25/, /[Ss]eit 2023/, /Kein Versicherungsschutz/, /Persönliche Haftung/,
    /Steuerberater/, /ohne eine eigene Bestandsaufnahme/, /ohne eigene Bestandsaufnahme/, /behördliche Anforderungen erfüllt/]) {
    assert.doesNotMatch(html, bad, String(bad));
  }
  assert.match(html, /Gefährdeter Versicherungsschutz/);
  assert.match(html, /Haftungsrisiko/);
  assert.match(html, /mietrechtlich prüfen/);
  assert.match(html, /TRBS 1115 Teil 1 ist eine technische Regel/);
});
