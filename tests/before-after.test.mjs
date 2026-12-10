import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { checkBeforeAfter } from "../scripts/check-release.mjs";

// Vorher-Nachher-Komponente (eiq-ba): Release-Pruefung und Produktionsschutz
const src = fs.readFileSync(new URL("../assets/js/before-after.js", import.meta.url), "utf8");

function loadOn(hostname) {
  const hidden = [];
  const section = { hidden: false, querySelector: () => ({}) };
  const ctx = {
    window: { location: { hostname } },
    document: {
      readyState: "complete",
      querySelectorAll: (sel) => (sel === ".eiq-ba" ? [section] : []),
      addEventListener: () => {},
    },
  };
  ctx.window.document = ctx.document;
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return { api: ctx.window.ElevonIQBeforeAfter, section };
}

test("isProductionHost: nur elevoniq.de und www.elevoniq.de", () => {
  const { api } = loadOn("localhost");
  assert.equal(api.isProductionHost("elevoniq.de"), true);
  assert.equal(api.isProductionHost("www.elevoniq.de"), true);
  assert.equal(api.isProductionHost("elevoniq-website-abc.vercel.app"), false);
  assert.equal(api.isProductionHost("localhost"), false);
});

const real = `<section class="eiq-ba" id="x"><button type="button" class="eiq-ba__media" data-eiq-ba-full="/a.webp"><picture><img src="/a.jpg" width="1600" height="1200" alt="Auswertung" loading="lazy" decoding="async"></picture></button></section>`;

test("check:release: Komponente mit echten, optimierten Bildern besteht", () => {
  assert.deepEqual(checkBeforeAfter(real), []);
});

test("check:release: Platzhalter blockieren den Merge", () => {
  const f = checkBeforeAfter(`<section class="eiq-ba" id="y"><div class="eiq-ba__placeholder" data-eiq-ba-placeholder role="img" aria-label="x"></div></section>`);
  assert.equal(f.length, 1);
  assert.match(f[0], /Platzhalter/);
});

test("check:release: fehlende Bildattribute und Zoom-Ziel werden gemeldet", () => {
  const bad = real.replace(' alt="Auswertung"', "").replace(' loading="lazy"', "").replace(' data-eiq-ba-full="/a.webp"', "");
  const f = checkBeforeAfter(bad).join("\n");
  assert.match(f, /Alternativtext/);
  assert.match(f, /lazy/);
  assert.match(f, /data-eiq-ba-full/);
});

test("check:release: Seiten ohne Komponente bleiben unberuehrt", () => {
  assert.deepEqual(checkBeforeAfter("<main><p>Text</p></main>"), []);
});
