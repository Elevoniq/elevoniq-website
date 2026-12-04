// sitemap.xml / robots.txt (scripts/build-seo.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { collectPages, buildSitemap, buildRobots, BASE, REPO_ROOT } from "../api/_seo.mjs";

const pages = collectPages(REPO_ROOT);
const locs = pages.map((p) => p.loc);

test("relevante öffentliche Seiten sind enthalten", () => {
  for (const p of ["/", "/einzelleistungen/gefaehrdungsbeurteilung/", "/einzelleistungen/pruefbericht-check/",
    "/laufende-betreuung/elevator-hub/", "/betreiberpflichten/", "/betreiberpflichten/schaubild/", "/faq/",
    "/wissen/", "/wissen/podcast/", "/kontakt/", "/fuer-hausverwaltungen/"]) {
    assert.ok(locs.includes(BASE + p), p);
  }
});

test("noindex-, Test-, Danke- und fremd-kanonische Seiten fehlen", () => {
  for (const p of ["/danke/", "/stoerungsmeldung/", "/stoerungsmeldung/danke/", "/impressum/", "/datenschutz/", "/agb/",
    "/index-A.html", "/laufende-betreuung/elevator-hub/lifecycle/", "/wissen/2g-abschaltung-aufzug/",
    "/wissen/frequenzumrichter/", "/einzelleistungen/frequenzumrichter/nachhaltigkeitsnachweis.html"]) {
    assert.ok(!locs.includes(BASE + p), p);
  }
});

test("nur kanonische Produktions-URLs, keine Duplikate", () => {
  assert.equal(new Set(locs).size, locs.length);
  for (const l of locs) assert.match(l, /^https:\/\/elevoniq\.de\/([a-z0-9-]+\/)*$/);
});

test("Sitemap ist gültiges XML nach sitemaps.org, ohne lastmod", () => {
  const xml = buildSitemap(pages);
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.equal((xml.match(/<url><loc>/g) || []).length, pages.length);
  assert.doesNotMatch(xml, /lastmod/);
});

test("robots.txt: Produktion erlaubt Crawlen und nennt Sitemap, Preview sperrt alles", () => {
  const prod = buildRobots("production");
  assert.match(prod, /^User-agent: \*$/m);
  assert.match(prod, /^Allow: \/$/m);
  assert.match(prod, /^Sitemap: https:\/\/elevoniq\.de\/sitemap\.xml$/m);
  assert.doesNotMatch(prod, /^Disallow: \/(assets|einzelleistungen|laufende-betreuung|wissen)?$/m);
  for (const env of ["preview", "development", "local", undefined]) {
    assert.match(buildRobots(env), /^Disallow: \/$/m, String(env));
    assert.doesNotMatch(buildRobots(env), /Sitemap:/);
  }
});

// Vercel-Funktionen (Node-Runtime) mit nachgebildetem res-Objekt
function mockRes() {
  const r = { headers: {}, code: 0, body: "" };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; };
  r.status = (c) => { r.code = c; return r; };
  r.send = (b) => { r.body = b; return r; };
  return r;
}

test("api/sitemap liefert XML mit allen Seiten", async () => {
  const { default: handler } = await import("../api/sitemap.js");
  const res = mockRes();
  handler({}, res);
  assert.equal(res.code, 200);
  assert.match(res.headers["content-type"], /application\/xml/);
  assert.equal((res.body.match(/<loc>/g) || []).length, pages.length);
});

test("api/robots richtet sich nach VERCEL_ENV", async () => {
  const { default: handler } = await import("../api/robots.js");
  const prev = process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV = "production";
    let res = mockRes(); handler({}, res);
    assert.match(res.body, /Sitemap: https:\/\/elevoniq\.de\/sitemap\.xml/);
    process.env.VERCEL_ENV = "preview";
    res = mockRes(); handler({}, res);
    assert.match(res.body, /^Disallow: \/$/m);
    assert.match(res.headers["content-type"], /text\/plain/);
  } finally {
    if (prev === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = prev;
  }
});

test("vercel.json: Rewrites und HTML-Dateien für die Sitemap-Funktion", async () => {
  const { readFileSync } = await import("node:fs");
  const cfg = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(cfg.rewrites.find((r) => r.source === "/sitemap.xml"), { source: "/sitemap.xml", destination: "/api/sitemap" });
  assert.deepEqual(cfg.rewrites.find((r) => r.source === "/robots.txt"), { source: "/robots.txt", destination: "/api/robots" });
  assert.equal(cfg.functions["api/sitemap.js"].includeFiles, "**/*.html");
});
