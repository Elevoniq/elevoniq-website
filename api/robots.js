/**
 * api/robots.js — liefert https://elevoniq.de/robots.txt (Rewrite in vercel.json).
 * Nur die Produktionsdomains erlauben das Crawlen; Previews sperren alles. Logik: api/_seo.mjs
 */
import { buildRobots, isProductionHost } from './_seo.mjs';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
  const host = (req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '';
  res.status(200).send(buildRobots(isProductionHost(host)));
}
