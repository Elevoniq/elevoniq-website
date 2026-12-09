# Kostenloser Wartungsvertragscheck – Phase 1 (Stand 09.12.2026)

Seite: `/einzelleistungen/vertragscheck/` (URL unverändert)
Skript: `assets/js/vertragscheck.js` · Schnittstelle: `api/upload.js` (vorhandene Upload-Schnittstelle, keine neue Infrastruktur)

## Status

Nur Preview. **Nicht mergen, bevor alle Go-live-Voraussetzungen unten erfüllt und bestätigt sind.**
Auf der Preview ist der Upload technisch gesperrt: `/api/upload` akzeptiert nur Anfragen von `elevoniq.de` / `www.elevoniq.de` (Herkunftsprüfung). Von der Preview geht daher nichts an hub-backend.

## Umgesetzte Entscheidungen (09.12.2026)

| Nr. | Entscheidung | Umsetzung |
|---|---|---|
| 1 | Bearbeitungszeit | „In der Regel innerhalb von zwei Arbeitstagen nach Eingang vollständiger Unterlagen“, Hinweis auf abweichende Bearbeitungszeit bei größeren Portfolios (Ablauf, FAQ, Danke-Seite) |
| 2 | Zielgruppe, kein Online-Vertragsabschluss | AGB-Häkchen, Verbraucher-Auswahl und Widerrufsverzicht entfernt; Zielgruppe professionelle Auftraggeber, WEG-Verwaltungen ausdrücklich genannt |
| 3 | Unbelegte Aussagen | 80 %, 20 %, „kostet wahrscheinlich zu viel“ sowie 48-h-, Normreferenz- und BetrSichV/ZÜS-Konformitätsaussagen entfernt |
| 4 | Marktpreisvergleich | Wortlaut wie vorgegeben, keine Zahlen, keine Einsparversprechen |
| 5 | Ergebnis | Schriftliche Einschätzung per E-Mail; kein Versprechen zum ELEVATOR HUB |
| 6 | Erfolgshonorar | Auf dieser Seite nicht genannt; „Umfang und Vergütung vereinbaren wir individuell“. Andere Seiten unverändert |
| 9 | Queue | Phase 1 über `other-documents`, Kennzeichnung `produkt=vertragscheck` und `anfrage=Kostenloser Wartungsvertragscheck (Website)` in `userInfo` |
| 10 | Dateien | Nur PDF, höchstens 5 Dateien, zusammen höchstens 4 MB = 4.000.000 Byte (dezimal, Browser und Server gleich), PDF-Signatur serverseitig; Hinweis für größere Unterlagen ohne documents@ |
| 11 | Löschfrist | Nicht veröffentlicht (noch nicht implementiert) |
| 12 | Kundenbestätigung | Nicht aktiviert |
| – | Kostenrechner | Nicht enthalten |

## Technische Details

**Formular → `/api/upload`:** `queueType=other-documents`, `produkt=vertragscheck`, Felder `name`, `unternehmen`, `email` (Pflicht), `telefon`, `anzahl_aufzuege`, `nachricht` (optional), Dateien `vertrag_dateien`, `dateien_anzahl`, `anfrage_id`, Turnstile-Token.

**Einheiten:** Alle Angaben dezimal. Grenze Vertragscheck 4 MB = 4.000.000 Byte (Seite, Browser, Server). Vercel-Grenze je Request 4,5 MB = 4.500.000 Byte (gemessen 09.12.2026 auf der Preview: 4.414.764 Byte angenommen, 4.514.764 Byte mit 413 abgelehnt). Höchste Anfrage des Formulars mit allen Feldern voll: ca. 4,02 MB. Hinweis: Die übrigen Upload-Formulare rechnen weiterhin mit 4 MiB (Browser) und 9 MiB je Datei (Server) bei Beschriftung „MB“; nicht Teil dieses PR.

**Vollständigkeit (keine Teilübertragung als Erfolg):** Alle Dateien gehen in einer einzigen Anfrage. Der Browser meldet `dateien_anzahl`; weicht die Zahl der empfangenen Dateien ab, oder ist eine Datei ungültig, wird **nichts** an hub-backend weitergeleitet (400). Erfolg und Conversion nur bei HTTP 2xx von hub-backend. Offen: ob hub-backend bei 2xx garantiert alle Dateien gespeichert hat (siehe Go-live-Punkt 12).

**Keine Duplikate bei erneutem Absenden:** Der Browser erzeugt je Seitenaufruf eine zufällige `anfrage_id` und verwendet sie bei Wiederholungen nach einem Fehler weiter. `/api/upload` sperrt die Kombination aus Anfrage-ID und Inhalts-Fingerabdruck (SHA-256 über Felder, Dateinamen und -größen) in Vercel KV: während der Übertragung `pending` (120 s, zweite Anfrage → 409), nach Erfolg `done` (24 h, Wiederholung → 200 ohne erneute Weiterleitung), nach Fehler wird die Sperre gelöst. Geänderte Inhalte mit derselben ID werden weitergeleitet; die gemeinsame `anfrage_id` in `userInfo` erlaubt die interne Zuordnung. Ist KV nicht erreichbar, wird ohne Duplikatschutz weitergeleitet (Warnung im Log). Im Browser zusätzlich Sperre gegen Doppelklick; das Event `form_submit_kontakt` fällt je Seitenaufruf höchstens einmal.

**`api/upload.js` (nur für `produkt=vertragscheck`):**
- nur Queue `other-documents`, mindestens eine Datei, nur PDF (Dateisignatur), Pflichtfelder, Längengrenzen
- `userInfo` wird serverseitig mit fester Feldstruktur gebaut (`produkt`, `anfrage`, `name`, `company`, `email`, `telefon`, `anzahl_aufzuege`, `nachricht`, `dateien_anzahl`); ein vom Browser gesendetes `userInfo` und das Turnstile-Token werden nicht übernommen

**`api/upload.js` (alle Upload-Formulare):**
- Lehnt hub-backend ab, loggt die Funktion `[upload] Upload abgelehnt {queue, status, errorClass, errorCode}` ohne personenbezogene Daten und gibt dem Browser eine neutrale Meldung (502). Die Antwort von hub-backend wird nicht mehr an den Browser durchgereicht (öffentliche Stacktraces).
- 413 von hub-backend bleibt 413 (Größenhinweis im Browser).
- Netzwerkfehler: `[upload] Dokumenten-Service nicht erreichbar {queue, error}`.
- Erfolgreiche Antworten (2xx) unverändert.

**Tracking:** `form_submit_kontakt` mit `produkt=vertragscheck`, genau einmal, nur nach HTTP 2xx von `/api/upload` (= Annahme durch hub-backend), nur mit Analytics-Consent, danach Weiterleitung `/danke/?produkt=vertragscheck`. Keine Dateinamen, Inhalte oder Kontaktdaten.

## Go-live-Voraussetzungen (offen)

1. **Blocker: Empfänger der Upload-Benachrichtigungen** in hub-backend prüfen (Shaheryar). Keine Weiterleitung an simplifa.de. Hintergrund: Azure-Versandprotokolle zeigen seit 04.12.2026 fehlgeschlagene Zustellungen von landing-page@elevoniq.de an simplifa.de.
2. **Zuordnung in hub-backend:** Vertragschecks in `other-documents` anhand `userInfo.produkt = vertragscheck` eindeutig erkennbar und dem Vertrieb zugeordnet; zuständiges Postfach und interne Zuständigkeit bestätigen. Langfristig eigene Queue `contract`.
3. **Bearbeitungskapazität** für „zwei Arbeitstage“ intern bestätigen.
4. **Rechtliche Freigabe** des Formulars ohne AGB/Widerrufsverzicht und der Datenschutzerklärung (§ 2a ergänzt).
5. **Datenschutzkonzept und Löschfrist** (Vorschlag 90 Tage nach Abschluss) umsetzen und bestätigen; erst danach auf Seite/Datenschutzerklärung nennen.
6. **Freigabe: „keine Weitergabe an Wartungsunternehmen“** (Formularhinweis und FAQ). Aussage aus der bisherigen Seite übernommen, nicht technisch prüfbar; Bestätigung durch Geschäftsführung/Datenschutz erforderlich. Bei fehlender Bestätigung streichen.
6a. **Hosting-Angabe nicht bestätigt:** „Google Cloud Platform, Region Frankfurt“ ließ sich am 09.12.2026 von außen nicht verifizieren. `hub-backend.elevoniq.de` löst auf Cloudflare-Adressen auf (104.21.85.210, 172.67.211.101; Antwort-Header `server: cloudflare`, `cf-ray`); dahinter antwortet eine Express-Anwendung. Folgen: (a) Angabe auf der Vertragscheck-Seite entfernt; (b) die bestehende Datenschutzerklärung (§ 2a, § 2c, Dienstleister) nennt weiterhin GCP Frankfurt und erwähnt Cloudflare nur für Turnstile, nicht als Reverse-Proxy vor hub-backend. Infrastruktur durch das Backend-Team bestätigen lassen und Datenschutzerklärung rechtlich prüfen (nicht in diesem PR geändert).
7. **Übertragungslimit auf Production bestätigen** (siehe Messung unten); Preview-Messung ersetzt keinen Upload-Test bis hub-backend.
8. **Produktive Abnahme** mit freigegebener Testanfrage und synthetischem PDF: Eingang im zuständigen Postfach, Zuordnung, kein Versand an simplifa.de, GA4-Event in DebugView.
9. **Teaser** auf Startseite und Einzelleistungen-Übersicht angepasst (kostenlos, unverbindlich, herstellerneutral, technisch und kaufmännisch, schriftliche Handlungsempfehlungen, zwei Arbeitstage). Die zwei Arbeitstage stehen unter dem Vorbehalt der internen Freigabe (Punkt 3). Nicht angepasst: `index-A.html` (alternative Startseite, nicht verlinkt, enthält noch den alten Text) und der Hinweis auf `wartungsvertrag-ausschreiben/` („Klauseln, Versteckte Kosten, Kündigungsfristen. Kostenlos.“).
10. **Kundenbestätigung** erst nach Reparatur und Abnahme des E-Mail-Dienstes (HTTP 403, separat). Ein Fehlschlag der Bestätigung darf den Upload nicht rückgängig machen oder eine erneute Übermittlung verlangen.
11. GA4: Dimension `produkt` existiert bereits; nur `form_submit_kontakt` ist Schlüsselereignis.
12. **hub-backend:** Bestätigen, dass HTTP 2xx bedeutet, dass alle übermittelten Dateien gespeichert und der Anfrage zugeordnet sind (keine Teilspeicherung bei 2xx), und wie `anfrage_id` intern genutzt werden kann.
13. **Sicherheitsarchitektur Upload/E-Mail (P0, separates Arbeitspaket):** PR #61 bleibt bis zur Klärung offen; Auswirkungen siehe Architekturkonzept.
14. **Separates Ticket:** frühe Ablehnung großer Uploads führt zu 500 statt 403/429 (GitHub-Issue #62).

## Tests

- `npm test`: `tests/vertragscheck.test.mjs` (Seite, SEO, Inhalte, Formular, Verlinkung, strukturierte Daten, Tracking, Auswahlprüfung) und `tests/vertragscheck-upload.test.mjs` (Upload-API mit Mock, keine Netzaufrufe)
- `npm run test:e2e`: `tests/e2e/vertragscheck.e2e.mjs` (Mehrfachupload, Drag-and-drop, Event genau einmal ohne PII, Fehlerfall ohne Event, Validierung, ohne Consent, mobil 375 px). `/api/upload` wird im Browser simuliert; nur synthetische PDFs.
