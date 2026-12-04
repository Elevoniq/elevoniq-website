/**
 * _seo.mjs — Logik für /sitemap.xml und /robots.txt (Unterstrich: keine eigene Vercel-Funktion).
 *
 * Ausgeliefert über api/sitemap.js und api/robots.js (Rewrites in vercel.json).
 * Die Seitenliste wird bei jeder Anfrage aus den HTML-Dateien des Deployments
 * ermittelt – keine zweite, manuell gepflegte Liste.
 *
 * Sitemap: jede HTML-Seite, deren <link rel="canonical"> auf ihre eigene
 * Produktions-URL zeigt und die kein "noindex" trägt. Damit fallen automatisch
 * heraus: Danke-/Rechtsseiten mit noindex, Testvarianten (index-A.html), Seiten
 * mit Canonical auf eine andere URL und Seiten ohne Canonical. Redirect-Quellen
 * aus vercel.json werden ausgeschlossen. Kein <lastmod>: ein zuverlässiges
 * Änderungsdatum steht im Deployment nicht zur Verfügung.
 *
 * robots.txt: Nur die Produktionsdomains (elevoniq.de, www.elevoniq.de) erlauben
 * das Crawlen und verweisen auf die Sitemap. Alle anderen Hosts (Vercel-Previews
 * *.vercel.app, lokal) sperren alles. Bewusst über den Host statt VERCEL_ENV:
 * VERCEL_ENV stand zur Laufzeit nicht zur Verfügung (robots.txt war live gesperrt).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const BASE = "https://elevoniq.de";
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set(["node_modules", "tests", "api", "assets", "scripts", ".git", ".claude", ".github", ".vercel"]);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") && e.isDirectory()) continue;
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out);
    } else if (e.name.endsWith(".html")) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

/** Öffentliche URL einer Datei: /a/b/index.html → /a/b/, /a/x.html → /a/x.html */
export function urlPathFor(file, root) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return "/" + rel.slice(0, -"index.html".length);
  return "/" + rel;
}

function redirectSources(root) {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
    return (cfg.redirects || []).map((r) => r.source.replace(/\{\/\}\?$/, "").replace(/\/$/, ""));
  } catch {
    return [];
  }
}

/** Liste der Seiten für die Sitemap: [{ loc, file }] sortiert nach URL. */
export function collectPages(root) {
  const redirects = redirectSources(root);
  const pages = [];
  for (const file of walk(root)) {
    const html = fs.readFileSync(file, "utf8");
    const head = html.slice(0, html.search(/<\/head>/i) + 1 || html.length);
    const canonical = (head.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i) || [])[1];
    const robots = (head.match(/<meta\s+name="robots"\s+content="([^"]+)"/i) || [])[1] || "";
    const urlPath = urlPathFor(file, root);
    const own = BASE + urlPath;
    if (!canonical || canonical !== own) continue;
    if (/noindex/i.test(robots)) continue;
    if (redirects.includes(urlPath.replace(/\/$/, ""))) continue;
    pages.push({ loc: own, file: path.relative(root, file) });
  }
  return pages.sort((a, b) => a.loc.localeCompare(b.loc));
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buildSitemap(pages) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + pages.map((p) => `  <url><loc>${esc(p.loc)}</loc></url>`).join("\n")
    + "\n</urlset>\n";
}

export const PRODUCTION_HOSTS = ["elevoniq.de", "www.elevoniq.de"];

/** true, wenn die Anfrage über eine Produktionsdomain kommt (Port/Groß-Klein ignoriert). */
export function isProductionHost(host) {
  const h = String(host || "").toLowerCase().split(",")[0].trim().replace(/:\d+$/, "");
  return PRODUCTION_HOSTS.includes(h);
}

export function buildRobots(isProduction) {
  if (isProduction !== true) {
    return "# Kein Produktions-Deployment: Indexierung gesperrt\nUser-agent: *\nDisallow: /\n";
  }
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "",
    `Sitemap: ${BASE}/sitemap.xml`,
    "",
  ].join("\n");
}
