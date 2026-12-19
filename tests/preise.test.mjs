// PREIS-001 PR 1: zentrale Preisdatei und automatische Preisprüfung.
// Prüft die Datei selbst und dass jede Produktseite genau die Beträge zeigt, die in der Datei stehen.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { ladePreise, bruttoCent, formatBetrag } from "../scripts/preise.mjs";

const daten = ladePreise();
const P = daten.positionen;
const W = daten.werte;

const datei = (pfad) => (pfad === "/" ? "index.html" : pfad.replace(/^\//, "") + "index.html");
const roh = (pfad) => readFileSync(datei(pfad), "utf8");
const sichtbar = (html) => {
  const b = html.slice(html.indexOf("<body"));
  return b
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&euro;|&#x20AC;|&#8364;/gi, "€")
    .replace(/\s+/g, " ");
};
const BETRAG = /(?<![\d.,])(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)\s?(?:€|Euro)(?!\w)|€\s?(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)/g;
const betraegeAuf = (pfad) => new Set([...sichtbar(roh(pfad)).matchAll(BETRAG)].map((m) => m[1] || m[2]));

test("Preis-IDs sind eindeutig und folgen dem festen Schema", () => {
  const ids = P.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, "doppelte Preis-ID");
  for (const id of ids) assert.match(id, /^EIQ-[A-Z]+-[A-Z0-9]+(?:-[A-Z0-9]+)*$/, id);
});

test("Preis-IDs bleiben stabil: alle bisher vergebenen IDs sind vorhanden", () => {
  // Diese Liste darf nur wachsen. Eine ID zu entfernen oder umzubenennen bricht Salesforce und HUB.
  const vergeben = ["EIQ-PBC-AUSWERTUNG", "EIQ-PBC-MAENGELANGEBOT", "EIQ-PBC-ANGEBOTE-EINHOLEN", "EIQ-APR-ERSTEINSCHAETZUNG", "EIQ-APR-PLUS", "EIQ-APR-ERFOLG-PREIS", "EIQ-APR-ERFOLG-ALTERNATIVE", "EIQ-VCK-BEFUND", "EIQ-FU-ALTERNATIVANGEBOT", "EIQ-FU-VOR-ORT-CHECK", "EIQ-FU-ANGEBOTSPRUEFUNG", "EIQ-GBU-STANDARD", "EIQ-GBU-ZUSCHLAG-HALTESTELLE", "EIQ-ZB-STANDARD", "EIQ-ZB-ZUSCHLAG-HALTESTELLE", "EIQ-ZB-PORTFOLIO", "EIQ-WVA-AUSSCHREIBUNG", "EIQ-WVA-ERFOLG", "EIQ-MOD-ERSTGESPRAECH", "EIQ-MOD-BEGLEITUNG", "EIQ-NOT-PRUEFUNG", "EIQ-NOT-UMRUESTUNG", "EIQ-ESS-BETREUUNG", "EIQ-BK-APP", "EIQ-BK-FULLSERVICE", "EIQ-SF-QUICKCHECK", "EIQ-SF-MACHBARKEIT", "EIQ-SF-INSTALLATION", "EIQ-WK-WARTUNG", "EIQ-LIVE-MONITORING", "EIQ-HUB-PLATTFORM"];
  const ids = new Set(P.map((p) => p.id));
  for (const id of vergeben) assert.ok(ids.has(id), `Preis-ID fehlt: ${id}`);
});

test("Pflichtfelder je Position sind gesetzt und gültig", () => {
  for (const p of P) {
    const n = p.id;
    for (const f of ["produkt", "leistung", "einheit", "waehrung", "preisbuch", "gueltig_ab", "abschluss"]) assert.ok(p[f], `${n}: ${f}`);
    assert.equal(p.waehrung, "EUR", n);
    assert.equal(p.ust_prozent, 19, n);
    assert.ok(W.preisart.includes(p.preisart), `${n}: preisart`);
    assert.ok(W.verguetung.includes(p.verguetung), `${n}: verguetung`);
    assert.ok(W.abschluss.includes(p.abschluss), `${n}: abschluss`);
    assert.ok(W.preisbuch.includes(p.preisbuch), `${n}: preisbuch`);
    assert.ok(W.freigabestatus.includes(p.freigabe.status), `${n}: freigabestatus`);
    assert.match(p.gueltig_ab, /^\d{4}-\d{2}-\d{2}$/, n);
    assert.ok(p.gueltig_bis === null || p.gueltig_bis > p.gueltig_ab, n);
    assert.ok([0, 1, 2, 3].includes(p.stufe), `${n}: stufe`);
    // Netto als kaufmännische Basis
    if (["festpreis", "ab_preis", "zuschlag"].includes(p.preisart)) assert.ok(Number.isInteger(p.netto_cent) && p.netto_cent > 0, `${n}: netto_cent`);
    if (p.preisart === "kostenlos") assert.equal(p.netto_cent, 0, n);
    if (["individuell", "erfolgsabhaengig"].includes(p.preisart)) assert.equal(p.netto_cent, null, n);
    if (p.preisart === "erfolgsabhaengig") assert.ok(p.erfolgshonorar_prozent > 0 && p.bezugsgroesse, `${n}: Honorar und Bezugsgröße`);
    if (p.verguetung === "wiederkehrend" && p.preisart !== "kostenlos" && p.preisart !== "individuell") assert.ok(p.intervall, `${n}: intervall`);
    // keine Bruttowerte in der Datei: brutto wird immer berechnet
    assert.ok(!Object.keys(p).some((k) => /brutto/i.test(k)), `${n}: brutto darf nicht gespeichert werden`);
    // Salesforce-Zuordnung vorbereitet, noch ohne Salesforce-IDs
    assert.equal(p.salesforce.product_code, n);
    assert.equal(p.salesforce.sync_status, "vorbereitet");
    assert.ok(p.seiten.length > 0, `${n}: seiten`);
    for (const s of p.seiten) assert.ok(existsSync(datei(s)), `${n}: Seite ${s} fehlt`);
  }
});

test("Bruttoberechnung: ganze Cent, kaufmännisch gerundet", () => {
  assert.equal(bruttoCent(19900, 19), 23681);
  assert.equal(bruttoCent(24900, 19), 29631);
  assert.equal(bruttoCent(98900, 19), 117691);
  assert.equal(bruttoCent(599, 19), 713); // 7,1281 → 7,13
  assert.equal(bruttoCent(0, 19), 0);
  assert.equal(formatBetrag(117691), "1.176,91");
  assert.equal(formatBetrag(649000), "6.490");
  assert.equal(formatBetrag(599), "5,99");
});

test("Jeder Preis der Datei steht auf jeder zugeordneten Seite", () => {
  for (const p of P) {
    if (!p.netto_cent) continue;
    const betrag = formatBetrag(p.netto_cent);
    for (const s of p.seiten) assert.ok(betraegeAuf(s).has(betrag), `${p.id}: ${betrag} € fehlt auf ${s}`);
  }
  for (const p of P.filter((x) => x.preisart === "erfolgsabhaengig")) {
    for (const s of p.seiten) assert.match(sichtbar(roh(s)), new RegExp(`${p.erfolgshonorar_prozent}\\s?%`), `${p.id} auf ${s}`);
  }
});

test("Kein Betrag auf einer Produktseite ohne Eintrag in der Preisdatei", () => {
  const seiten = new Set([...P.flatMap((p) => p.seiten), ...Object.keys(daten.weitere_betraege), "/leistungen/"]);
  for (const s of seiten) {
    const erlaubt = new Set(["0", ...(daten.weitere_betraege[s]?.betraege || [])]);
    for (const p of P.filter((x) => x.seiten.includes(s) && x.netto_cent)) erlaubt.add(formatBetrag(p.netto_cent));
    // angezeigte Bruttopreise sind erlaubt, weil sie aus dem Nettopreis berechnet und gesondert geprüft werden
    for (const b of daten.brutto_angezeigt.filter((x) => x.seite === s)) erlaubt.add(b.text.replace(/\s?€$/, ""));
    for (const b of betraegeAuf(s)) assert.ok(erlaubt.has(b), `${s}: ${b} € steht auf der Seite, aber nicht in data/preise.json`);
  }
});

test("Bereits angezeigte Bruttopreise stimmen mit der Berechnung überein", () => {
  for (const b of daten.brutto_angezeigt) {
    const p = P.find((x) => x.id === b.id);
    assert.equal(b.text, `${formatBetrag(bruttoCent(p.netto_cent, p.ust_prozent), { immerCent: true })} €`, b.id);
    assert.ok(roh(b.seite).includes(b.text), `${b.id}: ${b.text} fehlt auf ${b.seite}`);
  }
});

test("Bekannte Abweichungen sind dokumentiert und noch vorhanden", () => {
  // Wird eine Abweichung korrigiert, schlägt dieser Test fehl: dann den Eintrag in data/preise.json entfernen.
  for (const a of daten.bekannte_abweichungen) {
    const p = P.find((x) => x.id === a.id);
    assert.ok(p, a.id);
    assert.ok(roh(a.seite).includes(a.angezeigt), `${a.id}: Abweichung „${a.angezeigt}“ nicht mehr auf ${a.seite}, Eintrag entfernen`);
    assert.ok(a.richtig.startsWith(formatBetrag(bruttoCent(p.netto_cent, p.ust_prozent), { immerCent: true })), a.id);
  }
});

test("Preisdatei wird nicht öffentlich ausgeliefert", () => {
  const ignore = readFileSync(".vercelignore", "utf8").split("\n").map((l) => l.trim());
  assert.ok(ignore.includes("data") || ignore.includes("data/"), ".vercelignore muss data enthalten");
  for (const bestehend of ["docs", "scripts"]) assert.ok(ignore.includes(bestehend), `.vercelignore: ${bestehend} fehlt`);
});
