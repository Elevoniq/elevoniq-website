// sitemap.xml / robots.txt (scripts/build-seo.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { collectPages, buildSitemap, buildRobots, BASE } from "../scripts/build-seo.mjs";

const pages = collectPages();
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
