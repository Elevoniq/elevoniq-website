# Tests

## `npm test` (schnell, ohne Browser)

Führt `tests/**/*.test.mjs` mit `node:test` aus: Routing, PDF-Filter, Upload-API (57 Tests) und die statische GA4/Consent-Prüfung `ga4-consent-static.test.mjs` (4 Tests). Die statische Prüfung stellt für jede HTML-Seite mit GA4 sicher: `cookie-consent.js` ist mit gültigem Pfad eingebunden, der Footer enthält den Link "Cookie-Einstellungen", und gtag.js wird nicht per festem `<script src>` geladen.

## `npm run test:e2e` (Browser, getrennt)

Führt `tests/e2e/**/*.e2e.mjs` aus (nicht Teil von `npm test`). `consent.e2e.mjs` prüft im Headless-Chrome:

- (a) ohne Einwilligung 0 Anfragen an googletagmanager.com / google-analytics.com, Banner sichtbar
- (b) nach "Alle akzeptieren" genau 1 Anfrage (gtag.js)
- (c) nach "Nur notwendige" 0 Anfragen, auch nach Reload; nach Widerruf über den Footer-Link erscheint der Banner erneut, 0 Anfragen
- (d) Reload mit gespeicherter Einwilligung: 1 Anfrage ohne Klick
- (e) Seiten mit selbst gehosteten Schriften: keine Anfrage an fonts.googleapis.com / fonts.gstatic.com

Die Tests starten einen eigenen statischen Server auf einem freien Port und brechen jede Anfrage an fremde Hosts ab (sie werden nur gezählt). Es werden keine Daten an Google gesendet. Laufzeit ca. 20 s.

### Browser bereitstellen

Abhängigkeit ist nur `playwright-core` (devDependency). Das Paket lädt bei `npm install` keinen Browser herunter. Die Tests nutzen das installierte Google Chrome (`channel: "chrome"`).

- macOS/Windows: Google Chrome installieren, fertig.
- Andere Binary (Chromium, Chrome for Testing): `CHROME_PATH=/pfad/zur/binary npm run test:e2e`
- Ohne Browser bricht `test:e2e` mit der Meldung "Kein Browser fuer test:e2e verfuegbar" ab.

Manuelle Sichtprüfung im echten Browser: `tests/manual/ga4-consent-pruefung.md`.

## GBU-Bedarfscheck

- `gbu-bedarfscheck.test.mjs` (in `npm test`): Entscheidungslogik für alle 28 möglichen Antwortpfade, Übergabetext ans Formular, Einbindung in die Seite (SEO-Tags unverändert).
- `e2e/gbu-bedarfscheck.e2e.mjs` (in `npm run test:e2e`): Ablauf im Browser – Hero-Link, Fortschritt, Zurück/Neustart, Tastatur, Mobilansicht, Übergabe ins Anfrageformular. Mit `SCREENSHOT_DIR=/pfad` werden Screenshots abgelegt.
## Formular-Tracking `form_submit_kontakt`

`e2e/form-submit-tracking.e2e.mjs` (in `npm run test:e2e`) prüft auf **allen** Seiten, die `assets/js/contact-form.js` einbinden (automatisch ermittelt):

- mit Analytics-Einwilligung genau ein Event `form_submit_kontakt` pro erfolgreicher Anfrage, Parameter nur `produkt`, danach Weiterleitung auf `/danke/?produkt=…`
- Doppelklick auf den Absende-Button erzeugt keine zweite Anfrage und kein zweites Event
- ohne Einwilligung bzw. ohne Banner-Entscheidung kein Event und keine Anfrage an Google, Weiterleitung ohne Wartezeit
- fehlgeschlagene Übermittlung: kein Event, keine Weiterleitung
- gtag.js blockiert: Weiterleitung spätestens nach ca. 2 s

`/api/contact` wird im Browser simuliert, gtag.js durch einen lokalen Stellvertreter ersetzt. Es wird nichts verschickt.

## Pflichtfelder Anfrageformular

- `contact-api.test.mjs` (in `npm test`): Server lehnt Anfragen ohne Anzahl Aufzüge, Standort oder Leistungsempfänger ab (400, keine Mail); Ausnahme Produkt `sonstiges`; Längenlimits.
- `e2e/form-pflichtfelder.e2e.mjs` (in `npm run test:e2e`): auf allen Seiten mit `contact-form.js` wird ein unvollständiges Formular nicht gesendet, fehlende Felder werden markiert und genannt, Fokus auf das erste Feld; nach Ausfüllen wird gesendet.

## SEO GBU-Seite

`gbu-seo.test.mjs` (in `npm test`): genau eine H1, keine übersprungenen Überschriftenebenen, optimierte Zwischenüberschriften, Titel/Meta/Canonical unverändert und indexierbar, JSON-LD gültig und ohne HTML-Entities, Alt-Texte der Beispielseiten, interne Links zeigen auf existierende Seiten.

## Sitemap und robots.txt

`sitemap-robots.test.mjs` (in `npm test`) prüft `api/_seo.mjs` sowie die Funktionen `api/sitemap.js` und `api/robots.js`: Auswahl der Seiten (Canonical = eigene URL, kein noindex), gültiges Sitemap-XML ohne lastmod, robots.txt je nach aufgerufener Domain (nur elevoniq.de/www erlaubt), Rewrites in `vercel.json`. Die Seitenliste wird bei jeder Anfrage aus den HTML-Dateien des Deployments ermittelt.
## Vollständigkeit der Formularangaben

- `contact-api.test.mjs`: jedes Feld der Anfrageformulare (`contact-form.js`-Seiten) wird von `api/contact.js` übernommen; Baujahr und Vertragsende stehen in der Mail; Kontakt- und Vertragscheck-Mail nutzen echte Zeilenumbrüche.
- `e2e/form-felder.e2e.mjs`: Frequenzumrichter-Formular sendet alle Angaben im `userInfo` an `/api/upload`.
## Fachliche Aussagen websiteweit

`fachaussagen.test.mjs` (in `npm test`): gültiges JSON-LD auf allen Seiten; kein „seit 2023“ zur TRBS 1115-1; keine absoluten Aussagen zu Versicherungsschutz und persönlicher Haftung (außer Rechtstexte AGB/Datenschutz/Impressum/Widerruf); GBU-Intervalle 2/5 Jahre nur als Empfehlung.

## SMART FLAP Quick Check

- `smart-flap-quick-check.test.mjs` (in `npm test`): Berechnungslogik mit Grenzfällen (Netto ≤ 0, Obergrenze, ungültige Eingaben, mehrere Anlagen ohne lineare Hochrechnung, CO₂ nur mit Emissionsfaktor, Modell nicht freigegeben/ungültig), Trennung Energie/Kaufmännisch, Übergabetext, SEO und Inhalte der Seite, Tracking ohne PII.
- `contact-api.test.mjs`: SMART FLAP nur mit Name/E-Mail, Quick-Check-Block und Feld Unternehmen in der Mail, Längenlimits.
- Manueller Go-Live-Test (echte Anfrage, E-Mail-Eingang, GA4 DebugView): `docs/smart-flap-quick-check.md`, Abschnitt 9.
- `e2e/smart-flap-quick-check.e2e.mjs` (in `npm run test:e2e`): Ablauf im Browser mit/ohne Consent, Lead-Event nur nach Server-Erfolg und genau einmal, Tastatur, Mobil 360 px. Mit `SCREENSHOT_DIR=/pfad` werden Screenshots abgelegt.
- Fachliche Doku und Freigabeliste: `docs/smart-flap-quick-check.md` (nicht deployt, `.vercelignore`).

## Aufzugswärter & Betriebskontrolle

- `betriebskontrolle.test.mjs` (in `npm test`): Kostenrechner (Preise in Cent, Formeln, ungültige Eingaben, Startwerte im HTML), SEO-Titel/Meta/H1/Canonical, Reihenfolge der acht Abschnitte, Keywords, kaufmännische Vorgaben (keine Vertriebspartner-Kondition, keine Wettbewerber), fachliche Aussagen (keine pauschale Monatspflicht, keine pauschale Umlagefähigkeit, keine Haftungsbefreiung, ELEVATOR LIVE ersetzt nicht alle Kontrollen), FAQ-JSON-LD deckungsgleich mit sichtbarer FAQ, Leistungsmodell-Werte passend zu Rechner und `api/contact.js`.
- `e2e/betriebskontrolle.e2e.mjs` (in `npm run test:e2e`): Rechner im Browser, Übernahme von Leistungsmodell und Anzahl ins Formular (ohne Absenden, ohne Überschreiben eigener Eingaben), mobil 360 px ohne Überlauf. Mit `SCREENSHOT_DIR=/pfad` Screenshots.

## Wartungsvertragscheck

- `vertragscheck.test.mjs` und `vertragscheck-upload.test.mjs` (in `npm test`): Seite, SEO, Formular, Tracking, Upload-Validierung (Mock, kein Netz).
- `e2e/vertragscheck.e2e.mjs` (in `npm run test:e2e`): Mehrfachupload, Drag-and-drop, Event genau einmal, Fehlerfälle, mobil. `/api/upload` wird simuliert, nur synthetische PDFs. Details: `docs/vertragscheck.md`.
