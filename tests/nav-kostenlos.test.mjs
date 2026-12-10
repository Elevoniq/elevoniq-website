import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execSync } from "node:child_process";

// Kostenlose Angebote muessen im Menue (mobil und Desktop) auf jeder Seite als kostenlos gekennzeichnet sein.
// Kostenpflichtige Leistungen mit nur kostenlosem Vorab-Check (GBU, SMART FLAP) bewusst ohne Hinweis.
const root = new URL("../", import.meta.url);
const FREE = ["pruefbericht-check", "angebotspruefung", "vertragscheck", "notruf-umruestung", "frequenzumrichter", "elevator-hub"];
const PAID = ["gefaehrdungsbeurteilung", "wartungsvertrag-ausschreiben", "zustandsbericht", "modernisierung"];
const pages = execSync("git ls-files '*.html'", { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f && !f.startsWith("docs/"));

function links(html, cls) {
  return [...html.matchAll(new RegExp(`<a href="([^"]+)" class="${cls}"[^>]*>([\\s\\S]*?)</a>`, "g"))];
}
const slugOf = (href) => [...FREE, ...PAID].find((k) => href.includes(k));

test("Menü: kostenlose Angebote überall gekennzeichnet, kostenpflichtige nicht", () => {
  let checked = 0;
  const errors = [];
  for (const f of pages) {
    const html = fs.readFileSync(new URL(f, root), "utf8");
    for (const cls of ["mobile-nav-link", "dropdown-item"]) {
      for (const [, href, inner] of links(html, cls)) {
        const k = slugOf(href);
        if (!k || (href === "index.html")) continue;
        checked++;
        const free = /kostenlos/i.test(inner);
        if (FREE.includes(k) && !free) errors.push(`${f}: ${cls} ${k} ohne „kostenlos“`);
        if (PAID.includes(k) && free) errors.push(`${f}: ${cls} ${k} fälschlich „kostenlos“`);
      }
    }
  }
  assert.ok(checked > 300, `nur ${checked} Menüeinträge geprüft`);
  assert.deepEqual(errors, []);
});

test("Menü: Frequenzumrichter nicht als kostenlose Reparatur missverständlich", () => {
  for (const f of pages) {
    const html = fs.readFileSync(new URL(f, root), "utf8");
    for (const [, href, inner] of links(html, "mobile-nav-link")) {
      if (href.includes("frequenzumrichter")) assert.match(inner, /Angebot kostenlos/, f);
    }
  }
});
