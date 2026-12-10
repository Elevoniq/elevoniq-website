import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

// Kostenlose Angebote muessen im Menue (mobil und Desktop) auf jeder Seite als kostenlos gekennzeichnet sein,
// auch dort, wo der Menueeintrag auf die aktuelle Seite selbst zeigt (href="index.html").
// Kostenpflichtige Leistungen mit nur kostenlosem Vorab-Check (GBU, SMART FLAP) bewusst ohne Hinweis.
const root = new URL("../", import.meta.url);
const FREE = ["pruefbericht-check", "angebotspruefung", "vertragscheck", "notruf-umruestung", "frequenzumrichter", "elevator-hub"];
const PAID = ["gefaehrdungsbeurteilung", "wartungsvertrag-ausschreiben", "zustandsbericht", "modernisierung"];
const SERVICE_DIRS = ["einzelleistungen", "laufende-betreuung"];
const pages = execSync("git ls-files '*.html'", { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f && !f.startsWith("docs/"));
const servicePages = pages.filter((f) => SERVICE_DIRS.some((d) => f.startsWith(`${d}/`)) && /\/[^/]+\/index\.html$/.test(f));

function links(html, cls) {
  return [...html.matchAll(new RegExp(`<a href="([^"]+)" class="${cls}"[^>]*>([\\s\\S]*?)</a>`, "g"))];
}
// Relative Links (z. B. "index.html" auf der eigenen Seite) gegen den Seitenpfad aufloesen.
function resolve(page, href) {
  if (/^https?:/.test(href)) return href;
  if (href.startsWith("/")) return href;
  return "/" + path.posix.normalize(path.posix.join(path.posix.dirname(page), href));
}
const slugOf = (url) => [...FREE, ...PAID].find((k) => url.includes(`/${k}/`));
const entries = (page, html, cls) =>
  links(html, cls)
    .map(([, href, inner]) => ({ slug: slugOf(resolve(page, href)), free: /kostenlos/i.test(inner) }))
    .filter((e) => e.slug);

test("Menü: kostenlose Angebote überall gekennzeichnet, kostenpflichtige nicht (inkl. Selbstlinks)", () => {
  let checked = 0;
  const errors = [];
  for (const f of pages) {
    const html = fs.readFileSync(new URL(f, root), "utf8");
    for (const cls of ["mobile-nav-link", "dropdown-item"]) {
      for (const { slug, free } of entries(f, html, cls)) {
        checked++;
        if (FREE.includes(slug) && !free) errors.push(`${f}: ${cls} ${slug} ohne „kostenlos“`);
        if (PAID.includes(slug) && free) errors.push(`${f}: ${cls} ${slug} fälschlich „kostenlos“`);
      }
    }
  }
  assert.ok(checked > 300, `nur ${checked} Menüeinträge geprüft`);
  assert.deepEqual(errors, []);
});

test("Leistungsseiten: Desktop- und Mobile-Navigation kennzeichnen identisch", () => {
  assert.ok(servicePages.length >= 15, `nur ${servicePages.length} Leistungsseiten gefunden`);
  const errors = [];
  for (const f of servicePages) {
    const html = fs.readFileSync(new URL(f, root), "utf8");
    const desktop = new Map(entries(f, html, "dropdown-item").map((e) => [e.slug, e.free]));
    const mobile = entries(f, html, "mobile-nav-link");
    const mobileSlugs = new Set(mobile.map((e) => e.slug));
    for (const [slug, free] of desktop) {
      if (!mobileSlugs.has(slug)) errors.push(`${f}: ${slug} fehlt in Mobile-Navigation`);
    }
    for (const { slug, free } of mobile) {
      if (desktop.has(slug) && desktop.get(slug) !== free) {
        errors.push(`${f}: ${slug} Desktop ${desktop.get(slug) ? "kostenlos" : "ohne"} / Mobile ${free ? "kostenlos" : "ohne"}`);
      }
    }
  }
  assert.deepEqual(errors, []);
});

test("Menü: Frequenzumrichter nicht als kostenlose Reparatur missverständlich", () => {
  for (const f of pages) {
    const html = fs.readFileSync(new URL(f, root), "utf8");
    for (const [, href, inner] of links(html, "mobile-nav-link")) {
      if (resolve(f, href).includes("/frequenzumrichter/")) assert.match(inner, /Angebot kostenlos/, f);
    }
  }
});
