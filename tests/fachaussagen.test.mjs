// Websiteweite Konsistenz fachlicher Aussagen (Referenz: freigegebene Formulierungen aus PR #49)
// und gültige strukturierte Daten auf allen Seiten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const walk = (d) => readdirSync(d).flatMap((n) => {
  if (["node_modules", "tests", ".git"].includes(n)) return [];
  const f = path.join(d, n);
  return statSync(f).isDirectory() ? walk(f) : f.endsWith(".html") ? [f] : [];
});
const pages = walk(root).map((f) => ({ f: path.relative(root, f), html: readFileSync(f, "utf8") }));
const legal = new Set(["agb/index.html", "datenschutz/index.html", "impressum/index.html", "widerrufsrecht/index.html"]);

test("strukturierte Daten (JSON-LD) sind auf allen Seiten gültiges JSON", () => {
  for (const { f, html } of pages) {
    for (const m of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
      assert.doesNotThrow(() => JSON.parse(m[1]), f);
    }
  }
});

test("TRBS 1115-1 wird nicht als 'seit 2023 Pflicht' bzw. 'gilt seit 2023' dargestellt", () => {
  for (const { f, html } of pages) {
    assert.doesNotMatch(html, /[Ss]eit 2023|gilt seit 2023|ist seit 2023 Pflicht/, f);
  }
});

test("keine absoluten Aussagen zu Versicherungsschutz und persönlicher Haftung", () => {
  for (const { f, html } of pages) {
    if (legal.has(f)) continue;
    assert.doesNotMatch(html, /entfällt in vielen Fällen der Versicherungsschutz|Kein Versicherungsschutz/, f);
    assert.doesNotMatch(html, /haftet der Betreiber persönlich|droht persönliche Haftung|Persönliche Haftung des Betreibers|Im Schadensfall haftet der Betreiber\./, f);
  }
});

test("GBU-Intervalle 2/5 Jahre stehen nur als Empfehlung, nicht als gesetzliche Frist", () => {
  for (const { f, html } of pages) {
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    for (const m of text.matchAll(/[^.]{0,220}(alle (zwei|2) Jahre)[^.]{0,220}(alle (fünf|5) Jahre)[^.]{0,120}/g)) {
      const ctx = m[0];
      if (/ZÜS|Hauptprüfung/.test(ctx) && !/Gefährdungsbeurteilung|Erneuerung/.test(ctx)) continue;
      assert.match(ctx, /Empfehlung|empfiehlt/, `${f}: ${ctx.trim().slice(0, 160)}`);
    }
  }
});

test("Betriebskontrolle: keine pauschale Wochen-/Monatspflicht, keine vollständige Umlage, § 10 BetrSichV nicht als Grundlage der Betriebskontrolle, kein 5,99 € pro Woche", () => {
  for (const { f, html } of pages) {
    if (legal.has(f)) continue;
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    assert.doesNotMatch(text, /(wöchentlich|monatlich)e? Betriebskontrolle[^.]{0,80}gesetzlich vorgeschrieben/i, f);
    assert.doesNotMatch(text, /Wöchentlich,? (—|–|-)? ?mind(\.|estens)( jedoch einmal pro Monat| monatlich)/i, f);
    assert.doesNotMatch(text, /[Vv]ollständig umlagefähig|100 ?% umlagefähig|100 ?% \(§ ?2 BetrKV\)/, f);
    // § 10 BetrSichV regelt die Instandhaltung (Wartung), nicht die Betriebskontrolle.
    // Erlaubt fuer Wartung/Instandhaltung, verboten als Grundlage der Betriebskontrolle.
    if (f === path.join("laufende-betreuung", "betriebskontrolle", "index.html")) assert.doesNotMatch(text, /BetrSichV ?§ ?10|§ ?10 BetrSichV/, f);
    for (const m of text.matchAll(/[^.]{0,160}(BetrSichV ?§ ?10|§ ?10 BetrSichV)[^.]{0,160}/g)) {
      assert.doesNotMatch(m[0], /Betriebskontrolle|Inaugenscheinnahme|Aufzugswärter/, `${f}: ${m[0].trim().slice(0, 160)}`);
    }
    assert.doesNotMatch(text, /5,99 ?€ ?\/ ?(Aufzug ?\/ ?)?Woche|5,99 ?€\/Woche/, f);
  }
});
