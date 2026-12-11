// Erzeugt die katalogbasierten Bereiche von /betreiberpflichten/ und /betreiberpflichten/schaubild/
// aus scripts/betreiberpflichten/katalog.mjs. Aufruf: node scripts/build-betreiberpflichten.mjs
// Die Bereiche stehen zwischen <!-- BP:<name>:START --> und <!-- BP:<name>:END -->.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PFLICHTEN, LEISTUNGEN, WIRTSCHAFTLICH, FAQ, QUELLEN, STAND } from "./betreiberpflichten/katalog.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nr = (i) => String(i + 1).padStart(2, "0");

function leistungLink(key, label, position, cls) {
  const l = LEISTUNGEN[key];
  if (!l) throw new Error(`Unbekannte Leistung: ${key}`);
  return `<a class="${cls}" href="${l.url}" data-bp-cta="${position}" data-bp-ziel="${key}">${esc(label || l.name)}</a>`;
}

export function renderPflichten() {
  const cards = PFLICHTEN.map((p, i) => {
    const [ctaKey, ctaLabel] = p.cta;
    const l = LEISTUNGEN[ctaKey];
    const weitere = p.weitere.length
      ? `\n          <p class="bp-weitere">Außerdem: ${p.weitere.map((k) => `${leistungLink(k, null, "pflicht-" + p.id, "bp-link")} (${esc(LEISTUNGEN[k].preis)})`).join(", ")}</p>`
      : "";
    return `      <article class="bp-card" id="${p.id}">
        <div class="bp-card-head">
          <span class="bp-num">${nr(i)}</span>
          <h3 class="bp-title">${esc(p.titel)}</h3>
        </div>
        <p class="bp-desc">${esc(p.beschreibung)}</p>
        <dl class="bp-meta">
          <div><dt>Für wen?</dt><dd>${esc(p.fuerWen)}</dd></div>
          <div><dt>Was ist zu tun?</dt><dd><ul>${p.tun.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></dd></div>
          <div><dt>Wann?</dt><dd>${esc(p.wann)}</dd></div>
          <div><dt>Unterlagen</dt><dd>${esc(p.unterlagen)}</dd></div>
          <div><dt>Rechtsgrundlage</dt><dd>${esc(p.recht)}</dd></div>
        </dl>
        <div class="bp-leistung">
          <span class="bp-leistung-label">Passende Leistung: ${esc(l.name)} · ${esc(l.preis)}</span>
          ${leistungLink(ctaKey, ctaLabel, "pflicht-" + p.id, "pflicht-cta-btn")}${weitere}
        </div>
      </article>`;
  }).join("\n");
  return `\n    <div class="bp-grid">\n${cards}\n    </div>\n    `;
}

export function renderWirtschaftlich() {
  const items = WIRTSCHAFTLICH.map((w) => {
    const l = LEISTUNGEN[w.key];
    return `      <li class="bp-wl-item">
        <div><strong>${esc(l.name)}</strong> <span class="bp-preis">${esc(l.preis)}</span></div>
        <p>${esc(w.text)}</p>
        ${leistungLink(w.key, "Mehr erfahren", "wirtschaftlich", "bp-link")}
      </li>`;
  }).join("\n");
  return `\n    <ul class="bp-wl">\n${items}\n    </ul>\n    `;
}

export function renderFaq() {
  const items = FAQ.map((f) => `      <details class="bp-faq-item">
        <summary>${esc(f.frage)}</summary>
        <p>${esc(f.antwort)}</p>
      </details>`).join("\n");
  return `\n    <div class="bp-faq">\n${items}\n    </div>\n    `;
}

export function renderFaqSchema() {
  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.frage, acceptedAnswer: { "@type": "Answer", text: f.antwort } })),
  };
  return `\n  <script type="application/ld+json">\n  ${JSON.stringify(data, null, 2).replace(/\n/g, "\n  ")}\n  </script>\n  `;
}

export function renderQuellen() {
  return `\n    <p class="bp-stand">Stand: ${STAND}. Diese Übersicht ersetzt keine Rechtsberatung und keine Gefährdungsbeurteilung im Einzelfall. Amtliche Quellen:</p>
    <ul class="bp-quellen">
${QUELLEN.map((q) => `      <li><a href="${q.url}" target="_blank" rel="noopener">${esc(q.name)}</a></li>`).join("\n")}
    </ul>\n    `;
}

// Druckbare Uebersicht (Schaubild): eine Zeile je Pflicht
export function renderSchaubild() {
  const rows = PFLICHTEN.map((p, i) => {
    const l = LEISTUNGEN[p.cta[0]];
    return `        <tr>
          <th scope="row"><span class="sb-nr">${nr(i)}</span> <a href="/betreiberpflichten/#${p.id}">${esc(p.titel)}</a><span class="sb-kurz">${esc(p.kurz)}</span></th>
          <td data-label="Wann?">${esc(p.wann)}</td>
          <td data-label="Unterlagen">${esc(p.unterlagen)}</td>
          <td data-label="Rechtsgrundlage">${esc(p.recht)}</td>
          <td data-label="Passende Leistung"><a href="${l.url}" data-bp-cta="schaubild" data-bp-ziel="${p.cta[0]}">${esc(l.name)}</a></td>
        </tr>`;
  }).join("\n");
  return `\n    <div class="sb-table-wrap">
      <table class="sb-table">
        <caption>Betreiberpflichten für Aufzugsanlagen nach BetrSichV, Stand ${STAND}</caption>
        <thead>
          <tr><th scope="col">Pflicht</th><th scope="col">Wann?</th><th scope="col">Unterlagen</th><th scope="col">Rechtsgrundlage</th><th scope="col">Passende ElevonIQ-Leistung</th></tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>\n    `;
}

const REGIONS = {
  "betreiberpflichten/index.html": { pflichten: renderPflichten, wirtschaftlich: renderWirtschaftlich, faq: renderFaq, "faq-schema": renderFaqSchema, quellen: renderQuellen },
  "betreiberpflichten/schaubild/index.html": { schaubild: renderSchaubild, quellen: renderQuellen },
};

export function apply(html, regions) {
  let out = html;
  for (const [name, fn] of Object.entries(regions)) {
    const re = new RegExp(`(<!-- BP:${name}:START -->)[\\s\\S]*?(<!-- BP:${name}:END -->)`);
    if (!re.test(out)) throw new Error(`Bereich BP:${name} fehlt`);
    out = out.replace(re, (_, a, b) => a + fn() + b);
  }
  return out;
}

export function build({ write = false } = {}) {
  const result = {};
  for (const [file, regions] of Object.entries(REGIONS)) {
    const p = path.join(root, file);
    const before = readFileSync(p, "utf8");
    const after = apply(before, regions);
    result[file] = { before, after };
    if (write && after !== before) writeFileSync(p, after);
  }
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = build({ write: true });
  for (const [f, { before, after }] of Object.entries(r)) console.log(`${f}: ${before === after ? "unverändert" : "aktualisiert"}`);
}
