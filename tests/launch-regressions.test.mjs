import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Portabel: Repo-Wurzel relativ zum Speicherort dieser Testdatei (tests/ -> Repo-Root),
// nicht mehr gegen einen fremden Klon per Absolutpfad.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Betreiberpflichten GBU CTAs no longer point to missing /gutachten", () => {
  const html = read("betreiberpflichten/index.html");

  assert.ok(
    !html.includes('href="/gutachten"'),
    "GBU CTAs should not point to the missing /gutachten route",
  );
  assert.ok(
    html.includes('href="/einzelleistungen/gefaehrdungsbeurteilung/"'),
    "GBU CTAs should point to the Gefaehrdungsbeurteilung service page",
  );
});

test("Vercel redirects legacy /gutachten requests to the GBU service page", () => {
  const vercel = JSON.parse(read("vercel.json"));
  const redirect = (vercel.redirects || []).find(
    (entry) => entry.source === "/gutachten",
  );

  assert.ok(redirect, "Missing legacy redirect for /gutachten");
  assert.equal(
    redirect.destination,
    "/einzelleistungen/gefaehrdungsbeurteilung/",
    "Legacy /gutachten should redirect to the GBU service page",
  );
});

// INT-03/04-Regression: Sticky-CTA sprang hinter die fixierte Nav. Gewählte Lösung ist
// die globale CSS-Regel scroll-padding-top (nicht ein JS-scrollIntoView-Interceptor).
// Diese Tests sichern die tatsächlich ausgelieferte Lösung ab.
test("Global CSS offsets in-page anchor jumps below the sticky nav (INT-03/04)", () => {
  const css = read("assets/css/style.css");

  assert.ok(
    /scroll-padding-top\s*:/.test(css),
    "Expected global scroll-padding-top so anchor jumps land below the fixed nav",
  );
});

test("Pruefbericht sticky CTA anchors to the form section", () => {
  const html = read("einzelleistungen/pruefbericht-check/index.html");

  assert.ok(
    html.includes('href="#pruefbericht-formular"'),
    "Expected sticky CTA to link to the pruefbericht form anchor",
  );
  assert.ok(
    html.includes('id="pruefbericht-formular"'),
    "Expected the pruefbericht form section to expose the matching anchor id",
  );
});

test("Angebotspruefung sticky CTA anchors to the form section", () => {
  const html = read("einzelleistungen/angebotspruefung/index.html");

  assert.ok(
    html.includes('href="#angebotspruefung-formular"'),
    "Expected sticky CTA to link to the angebot form anchor",
  );
  assert.ok(
    html.includes('id="angebotspruefung-formular"'),
    "Expected the angebot form section to expose the matching anchor id",
  );
});

test("Pruefbericht form validates required fields before upload fetch", () => {
  const html = read("einzelleistungen/pruefbericht-check/index.html");

  assert.ok(
    html.includes("function getFirstInvalidField(form){"),
    "Expected pruefbericht form to include a deterministic required-field validator",
  );
  assert.ok(
    html.includes("Bitte füllen Sie alle Pflichtfelder aus und laden Sie Ihren Prüfbericht hoch."),
    "Expected pruefbericht form to show a validation message before upload",
  );
});

// Sammelupload: Das Formular versprach "Sammelupload", liess aber nur eine Datei zu.
// Vercel lehnt Requests ueber 4,5 MB mit 413 ab (gemessen 24.09.2026), daher 4 MiB gesamt im Client.
test("Pruefbericht upload accepts multiple files within the Vercel payload limit", () => {
  const html = read("einzelleistungen/pruefbericht-check/index.html");

  assert.ok(
    /<input type="file" id="pb-file-input"[^>]*\bmultiple\b/.test(html),
    "Expected the pruefbericht file input to allow selecting multiple files",
  );
  assert.ok(
    html.includes("bis zu 5 Dateien · max. 4 MB gesamt"),
    "Expected the dropzone hint to state the real file count and total size limit",
  );
  assert.ok(
    !html.includes("max. 9 MB"),
    "The 9 MB claim exceeds the 4.5 MB Vercel request limit and must not be shown",
  );
  // Grenzwerte, 413 und Meldungstexte liegen seit dem Upload-Fehler-PR zentral in assets/js/upload-form.js
  const uploadJs = read("assets/js/upload-form.js");
  assert.ok(
    html.includes('src="../../assets/js/upload-form.js"') &&
      uploadJs.includes("var MAX_FILES = 5;") && uploadJs.includes("var MAX_TOTAL_BYTES = 4 * 1024 * 1024;"),
    "Expected client-side limits matching api/upload.js (5 files) and the Vercel payload limit",
  );
  assert.ok(
    html.includes('id="pb-file-status" class="ev-file-status" aria-live="polite"'),
    "Expected the file selection to be announced via a polite live region",
  );
  assert.ok(
    uploadJs.includes("r.status === 413 ? 'PAYLOAD_TOO_LARGE'"),
    "Expected a dedicated message when Vercel rejects the payload as too large",
  );
  assert.ok(
    uploadJs.includes(".toFixed(1).replace('.', ',')") && uploadJs.includes("Möglich sind 4 MB."),
    "Expected the size error with a German decimal comma",
  );
});

// Gleiche Vercel-Grenze wie beim Pruefbericht-Check: 4,5 MB pro Request inkl. aller Felder.
// Angebotspruefung (Angebot + optionaler Pruefbericht) und Frequenzumrichter (mehrere Anhaenge)
// teilen sich dieses Budget, daher "gesamt" an den Upload-Feldern.
test("Angebotspruefung and Frequenzumrichter state the real upload size limit", () => {
  const angebot = read("einzelleistungen/angebotspruefung/index.html");
  const fu = read("einzelleistungen/frequenzumrichter/index.html");

  for (const [page, html] of [["angebotspruefung", angebot], ["frequenzumrichter", fu]]) {
    assert.ok(
      !html.includes("max. 9 MB"),
      `${page}: the 9 MB claim exceeds the 4.5 MB Vercel request limit and must not be shown`,
    );
  }
  assert.equal(
    (angebot.match(/<small>PDF, JPG oder PNG · max\. 4 MB gesamt · Fotos wandeln wir automatisch in ein PDF um<\/small>/g) || []).length,
    2,
    "Expected both Angebotspruefung upload fields to state the shared 4 MB limit",
  );
  assert.ok(
    angebot.includes("<li>Angebot als PDF, JPG oder PNG · max. 4 MB</li>") &&
      angebot.includes("<p>PDF, JPG oder PNG · max. 4 MB. Mehr braucht es für den Start nicht.</p>"),
    "Expected the Angebotspruefung checklist and step copy to state max. 4 MB",
  );
  assert.ok(
    /<div class="form-hint"[^>]*>PDF, JPG oder PNG &middot; max\. 4 MB gesamt &middot;/.test(fu),
    "Expected the Frequenzumrichter attachment hint to state the shared 4 MB limit",
  );
});

// Unterlagen per Mail gehen an documents@, nicht an support@ (Vorgabe Ludwig, 24.09.2026).
// Der Anbieterkontakt in den Pflichtinformationen nach Art. 246a EGBGB ist bewusst nicht Teil davon.
test("Pruefbericht upload fallbacks point to documents@elevoniq.de", () => {
  const html = read("einzelleistungen/pruefbericht-check/index.html");

  assert.ok(
    html.includes("Größere Unterlagen: documents@elevoniq.de</small>"),
    "Expected the dropzone hint to name documents@elevoniq.de",
  );
  assert.ok(
    html.includes('<a href="mailto:documents@elevoniq.de">documents@elevoniq.de</a>'),
    "Expected the default upload error to link documents@elevoniq.de",
  );
  const uploadJs = read("assets/js/upload-form.js");
  assert.ok(
    uploadJs.includes("var MAIL = 'documents@elevoniq.de';") && !uploadJs.includes("support@elevoniq.de"),
    "Expected the error fallback link to point to documents@elevoniq.de",
  );
});

// Preise im Anliegen-Dropdown (Muster Frequenzumrichter-Seite, Copy von Nora).
// Kurze Labels, weil ein geschlossenes Select auf 360-px-Geraeten nur ca. 230 px Text zeigt.
// value-Attribute muessen unveraendert bleiben, der Hub wertet sie aus.
test("Pruefbericht Anliegen dropdown shows prices without changing option values", () => {
  const html = read("einzelleistungen/pruefbericht-check/index.html");

  assert.match(
    html,
    /<option value="einordnen" selected>[^<]*kostenlos<\/option>/,
    "Expected the free option to be preselected and to state that it is free",
  );
  assert.ok(
    /<option value="angebot_pruefen"[^>]*>[^<]*(Angebot|Mängelangebot) prüfen: 148 €[^<]*<\/option>/.test(html),
    "Expected the Angebot pruefen option to show 148 €",
  );
  assert.ok(
    /<option value="angebote_einholen"[^>]*>[^<]*Angebote einholen: 249 €[^<]*<\/option>/.test(html),
    "Expected the Angebote einholen option to show 249 €",
  );
  assert.ok(
    html.includes('aria-describedby="pb-anliegen-hint"') &&
      /<p id="pb-anliegen-hint" class="ev-field-hint"[^>]*>[^<]*je Aufzug zzgl\. MwSt\./.test(html),
    "Expected the per-elevator and VAT note to be linked to the dropdown",
  );
});

test("Pruefbericht FAQ names the correct price for Angebote einholen", () => {
  const html = read("einzelleistungen/pruefbericht-check/index.html");

  assert.ok(
    !/Angebote einholen[^<]{0,40}148 €/.test(html),
    "Angebote einholen costs 249 €, 148 € belongs to the Abgleich mit dem Reparaturangebot",
  );
  assert.ok(
    html.includes("<summary>Was ist in „Angebote einholen“ für 249 € enthalten?</summary>"),
    "Expected the FAQ to match the 249 € price shown everywhere else on the page",
  );
});

test("Upload API keeps all file names of a Sammelupload in userInfo", () => {
  const api = read("api/upload.js");

  assert.ok(
    !api.includes("filesByKey[key] = value.name;"),
    "Overwriting per field keeps only the last file name of a multi-file upload",
  );
  assert.ok(
    api.includes("filesByKey[key].push(value.name);"),
    "Expected file names to be collected per form field",
  );
  assert.ok(
    api.includes("sf_pruefbericht_dateiname: filesByKey['sf_pruefbericht_datei'].join(', ')"),
    "Expected sf_pruefbericht_dateiname to stay a string (comma-separated) for the Hub",
  );
});

test("Pruefbericht file input stays keyboard reachable (WCAG 2.1.1)", () => {
  const html = read("einzelleistungen/pruefbericht-check/index.html");

  assert.ok(
    !html.includes('.ev-field-upload input[type="file"]{display:none;}'),
    "display:none removes the file input from the tab order",
  );
  assert.ok(
    html.includes(".ev-field-upload:focus-within{"),
    "Expected a visible focus indicator on the dropzone when the file input has focus",
  );
});

test("Angebotspruefung form validates required fields before upload fetch", () => {
  const html = read("einzelleistungen/angebotspruefung/index.html");

  assert.ok(
    html.includes("function getFirstInvalidField(form){"),
    "Expected angebotspruefung form to include a deterministic required-field validator",
  );
  assert.ok(
    html.includes("Bitte füllen Sie alle Pflichtfelder aus und laden Sie Ihr Angebot hoch."),
    "Expected angebotspruefung form to show a validation message before upload",
  );
});

test("Kontakt form no longer fakes a successful empty submission", () => {
  const html = read("kontakt/index.html");

  assert.ok(
    html.includes("var firstInvalid = form.querySelector(':invalid');"),
    "Expected kontakt form to validate required fields before submit",
  );
  assert.ok(
    html.includes("mailto:anfragen@elevoniq.de"),
    "Expected kontakt form to use an explicit mail fallback instead of fake success",
  );
  assert.ok(
    !html.includes("this.querySelector('.btn-submit').textContent = 'Gesendet';"),
    "Kontakt form should no longer mark empty submissions as sent",
  );
});

test("Vertragscheck uses explicit mail fallback instead of backend placeholder submit", () => {
  const html = read("einzelleistungen/vertragscheck/index.html");

  assert.ok(
    html.includes('id="vertragscheck-form"'),
    "Expected vertragscheck form to have a concrete JS hook id",
  );
  assert.ok(
    html.includes("mailto:anfragen@elevoniq.de"),
    "Expected vertragscheck form to open a mail fallback",
  );
  assert.ok(
    html.includes("Bitte hängen Sie den Wartungsvertrag und weitere Unterlagen in Ihrer E-Mail an"),
    "Expected vertragscheck form to explain the attachment fallback",
  );
  assert.ok(
    !html.includes('onsubmit="return false;"'),
    "Vertragscheck form should no longer rely on a dead placeholder submit",
  );
});

test("Ueber uns no longer shows fake testimonial placeholders", () => {
  const html = read("ueber-uns/index.html");

  assert.ok(
    !html.includes("Kundenlogo einsetzen"),
    "Expected ueber-uns to remove visible customer-logo placeholder copy",
  );
  assert.ok(
    !html.includes("„Beispiel:"),
    "Expected ueber-uns to remove fake example quote wording",
  );
  assert.ok(
    html.includes("Kundenreferenz ElevonIQ"),
    "Expected ueber-uns to show real named customer references (not placeholder copy)",
  );
});

test("Datenschutz no longer exposes internal go-live review notes", () => {
  const html = read("datenschutz/index.html");

  assert.ok(
    !html.includes("Vor Go-Live sind folgende Punkte zu klären"),
    "Expected datenschutz page to remove visible internal go-live checklist copy",
  );
  assert.ok(
    !html.includes("Ohne unterzeichnete AVVs darf diese Erklärung nicht veröffentlicht werden"),
    "Expected datenschutz page to remove internal publication warning text",
  );
  assert.ok(
    !html.includes('class="pending-note"'),
    "Expected datenschutz page to remove the pending-note block from rendered content",
  );
});

test("Smart Flap no longer ships unused placeholder styles", () => {
  const html = read("laufende-betreuung/smart-flap/index.html");

  assert.ok(
    !html.includes(".problem-graphic-placeholder"),
    "Expected smart-flap page to remove old problem placeholder styles",
  );
  assert.ok(
    !html.includes(".video-placeholder"),
    "Expected smart-flap page to remove old video placeholder styles",
  );
});
