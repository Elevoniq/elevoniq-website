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
| 10 | Dateien | Nur PDF, höchstens 5 Dateien, zusammen höchstens 4 MiB (Browser), PDF-Signatur und 5-Dateien-Grenze serverseitig; Hinweis für größere Unterlagen ohne documents@ |
| 11 | Löschfrist | Nicht veröffentlicht (noch nicht implementiert) |
| 12 | Kundenbestätigung | Nicht aktiviert |
| – | Kostenrechner | Nicht enthalten |

## Technische Details

**Formular → `/api/upload`:** `queueType=other-documents`, `produkt=vertragscheck`, Felder `name`, `unternehmen`, `email` (Pflicht), `telefon`, `anzahl_aufzuege`, `nachricht` (optional), Dateien `vertrag_dateien`, Turnstile-Token.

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
6. **Aussage „keine Weitergabe an Wartungsunternehmen“** und „Google Cloud Platform, Region Frankfurt“ bestätigen (stammen aus der bisherigen Seite bzw. Datenschutzerklärung).
7. **Übertragungslimit auf Production bestätigen** (siehe Messung unten); Preview-Messung ersetzt keinen Upload-Test bis hub-backend.
8. **Produktive Abnahme** mit freigegebener Testanfrage und synthetischem PDF: Eingang im zuständigen Postfach, Zuordnung, kein Versand an simplifa.de, GA4-Event in DebugView.
9. **Anreißertexte auf anderen Seiten abstimmen** (nicht geändert, Entscheidung 6):
   - `einzelleistungen/index.html`: „Wir prüfen auf Klauselrisiken, Abrechnungsfehler und BetrSichV-Konformität — schriftlicher Befund in 48 h.“
   - `index.html`: „Wir prüfen kostenlos, ob der Preis marktgerecht ist. Lohnt sich eine Verhandlung, zahlen Sie ein Erfolgshonorar nur auf die nachgewiesene Einsparung.“
10. **Kundenbestätigung** erst nach Reparatur und Abnahme des E-Mail-Dienstes (HTTP 403, separat). Ein Fehlschlag der Bestätigung darf den Upload nicht rückgängig machen oder eine erneute Übermittlung verlangen.
11. GA4: Dimension `produkt` existiert bereits; nur `form_submit_kontakt` ist Schlüsselereignis.

## Tests

- `npm test`: `tests/vertragscheck.test.mjs` (Seite, SEO, Inhalte, Formular, Verlinkung, strukturierte Daten, Tracking, Auswahlprüfung) und `tests/vertragscheck-upload.test.mjs` (Upload-API mit Mock, keine Netzaufrufe)
- `npm run test:e2e`: `tests/e2e/vertragscheck.e2e.mjs` (Mehrfachupload, Drag-and-drop, Event genau einmal ohne PII, Fehlerfall ohne Event, Validierung, ohne Consent, mobil 375 px). `/api/upload` wird im Browser simuliert; nur synthetische PDFs.
