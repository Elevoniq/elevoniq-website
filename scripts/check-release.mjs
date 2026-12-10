#!/usr/bin/env node
/**
 * Release-Pruefung fuer die Komponente Vorher-Nachher (eiq-ba).
 * Ausfuehren vor jedem Merge nach main: `npm run check:release`
 *
 * Bricht ab (Exit 1), wenn
 * - eine Seite noch Platzhalter enthaelt ([data-eiq-ba-placeholder]),
 * - ein Bild in der Komponente keinen Alternativtext, keine width/height,
 *   kein loading="lazy" oder kein decoding="async" hat,
 * - ein vergroesserbares Bild kein Ziel (data-eiq-ba-full) hat.
 */
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Prueft den HTML-Text einer Seite. Gibt eine Liste von Befunden zurueck (leer = in Ordnung). */
export function checkBeforeAfter(html) {
  const problems = [];
  const sections = html.match(/<section[^>]*class="[^"]*\beiq-ba\b[^"]*"[\s\S]*?<\/section>/g) || [];
  for (const section of sections) {
    const id = (section.match(/\sid="([^"]+)"/) || [])[1] || "(ohne id)";
    const placeholders = (section.match(/data-eiq-ba-placeholder/g) || []).length;
    if (placeholders) problems.push(`#${id}: ${placeholders} Platzhalter – vor dem Merge durch echte Bilder ersetzen`);
    for (const img of section.match(/<img\b[^>]*>/g) || []) {
      const src = (img.match(/\ssrc="([^"]+)"/) || [])[1] || "?";
      if (!/\salt="[^"]+"/.test(img)) problems.push(`#${id}: Bild ${src} ohne Alternativtext`);
      if (!/\swidth="\d+"/.test(img) || !/\sheight="\d+"/.test(img)) problems.push(`#${id}: Bild ${src} ohne width/height`);
      if (!/\sloading="lazy"/.test(img)) problems.push(`#${id}: Bild ${src} ohne loading="lazy"`);
      if (!/\sdecoding="async"/.test(img)) problems.push(`#${id}: Bild ${src} ohne decoding="async"`);
    }
    for (const btn of section.match(/<button[^>]*class="[^"]*\beiq-ba__media\b[^"]*"[^>]*>/g) || []) {
      if (!/\sdata-eiq-ba-full="[^"]+"/.test(btn)) problems.push(`#${id}: vergroesserbares Bild ohne data-eiq-ba-full`);
    }
  }
  return problems;
}

function main() {
  const files = execSync("git ls-files '*.html'", { encoding: "utf8" }).split("\n").filter(Boolean)
    // docs/ wird nicht ausgeliefert (.vercelignore); dort liegen Vorlagen mit Platzhaltern
    .filter((f) => !f.startsWith("docs/"));
  let total = 0;
  for (const file of files) {
    const problems = checkBeforeAfter(readFileSync(file, "utf8"));
    for (const p of problems) console.error(`${file} ${p}`);
    total += problems.length;
  }
  if (total) {
    console.error(`\nRelease-Pruefung: ${total} Befund(e). Nicht nach main mergen.`);
    process.exit(1);
  }
  console.log("Release-Pruefung: keine Platzhalter, Bilder vollstaendig ausgezeichnet.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
