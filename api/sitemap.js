/**
 * api/sitemap.js — liefert https://elevoniq.de/sitemap.xml (Rewrite in vercel.json).
 * Logik und Auswahlregeln: api/_seo.mjs
 */
import { collectPages, buildSitemap } from './_seo.mjs';

export default function handler(req, res) {
  try {
    const xml = buildSitemap(collectPages(process.cwd()));
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    res.status(200).send(xml);
  } catch {
    res.status(500).send('Sitemap konnte nicht erzeugt werden.');
  }
}
