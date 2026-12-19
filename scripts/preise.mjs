// Zentrale Preisreferenz (PREIS-001). Liest data/preise.json, berechnet Bruttopreise und formatiert Beträge.
// Wird in PR 1 nur von Tests genutzt; die Seiten zeigen ihre Preise unverändert.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function ladePreise(datei = path.join(ROOT, "data/preise.json")) {
  return JSON.parse(readFileSync(datei, "utf8"));
}

// Brutto in Cent: kaufmännisch auf ganze Cent gerundet (ganzzahlig gerechnet, keine Gleitkommafehler).
export function bruttoCent(nettoCent, ustProzent) {
  if (!Number.isInteger(nettoCent) || !Number.isInteger(ustProzent)) throw new TypeError("Cent und Prozent als ganze Zahlen");
  return Math.floor((nettoCent * (100 + ustProzent) + 50) / 100);
}

// Deutsches Format ohne Währungszeichen: 14800 → "148", 599 → "5,99", 649000 → "6.490", 117691 → "1.176,91"
export function formatBetrag(cent, { immerCent = false } = {}) {
  const euro = Math.floor(cent / 100);
  const rest = cent % 100;
  const tausend = String(euro).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return rest === 0 && !immerCent ? tausend : `${tausend},${String(rest).padStart(2, "0")}`;
}

export function position(daten, id) {
  const p = daten.positionen.find((x) => x.id === id);
  if (!p) throw new Error(`Preis-ID unbekannt: ${id}`);
  return p;
}
