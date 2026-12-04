/**
 * api/robots.js — liefert https://elevoniq.de/robots.txt (Rewrite in vercel.json).
 * Nur Produktion erlaubt das Crawlen; Previews sperren alles. Logik: api/_seo.mjs
 */
import { buildRobots } from './_seo.mjs';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
  res.status(200).send(buildRobots(process.env.VERCEL_ENV));
}
