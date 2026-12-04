/**
 * build-seo.mjs — erzeugt sitemap.xml und robots.txt beim Vercel-Deployment.
 *
 * Wird als "build"-Script von Vercel vor jedem Deployment ausgeführt
 * (package.json). Die Dateien werden nicht eingecheckt (.gitignore), damit es
 * keine zweite, manuell gepflegte Seitenliste gibt.
 *
 * Sitemap: jede HTML-Seite im Projekt, deren <link rel="canonical"> auf ihre
 * eigene Produktions-URL zeigt und die kein "noindex" trägt. Damit fallen
 * automatisch heraus: Danke-/Rechtsseiten mit noindex, Testvarianten
 * (index-A.html), Seiten mit Canonical auf eine andere URL und Seiten ohne
 * Canonical. Kein <lastmod>: ein zuverlässiges Änderungsdatum gibt es beim
 * Deployment nicht (Git-Historie ist dort flach).
 *
 * robots.txt: Nur Produktion (VERCEL_ENV=production) erlaubt das Crawlen und
 * verweist auf die Sitemap. Preview- und lokale Builds sperren alles.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const BASE = "https://elevoniq.de";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
export function urlPathFor(file, root = ROOT) {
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
export function collectPages(root = ROOT) {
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

export function buildRobots(env) {
  if (env !== "production") {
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = process.env.VERCEL_ENV || "local";
  const pages = collectPages();
  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), buildSitemap(pages));
  fs.writeFileSync(path.join(ROOT, "robots.txt"), buildRobots(env));
  console.log(`[build-seo] ${pages.length} URLs in sitemap.xml, robots.txt für "${env}"`);
}
