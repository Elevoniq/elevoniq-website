# ElevonIQ SEO Master Sheet (SEO-012, SEO-011)

Ein privates Google Sheet, das täglich gegen 6 Uhr Search-Console- und GA4-Daten von elevoniq.de bekommt. Claude liest es über den Google-Sheets-Connector, ChatGPT über die Google-Drive-Anbindung. Das Script läuft als an das Sheet gebundenes Google Apps Script im Konto `anfragen@elevoniq.de` und ist **nicht** Teil des Website-Deployments (`docs/` steht in `.vercelignore`).

| Datei | Zweck |
|---|---|
| `Code.gs` | Vollständiges Apps Script (Search Console + GA4) |
| `appsscript.json` | Manifest mit den fünf Lese-Berechtigungen |
| `../../../tests/seo-master-sheet.test.mjs` | 29 lokale Tests mit nachgebildeten Apps-Script-Diensten und simulierten API-Antworten (`npm test`) |

Die Dateien hier sind die Referenzfassung. Im Apps-Script-Editor wird `Code.gs` vollständig ersetzt; Änderungen zuerst hier vornehmen und testen.

## Datenquellen und Berechtigungen

- Google Search Console, Property `sc-domain:elevoniq.de`: `webmasters.readonly`
- Google Analytics 4, Property `567715730`: `analytics.readonly`
- Nur das gebundene Sheet (`spreadsheets.currentonly`), externe Abrufe (`script.external_request`), täglicher Trigger (`script.scriptapp`)
- Google-Cloud-Projekt `elevoniq-seo-daten` mit Search Console API und Google Analytics Data API; OAuth-Zustimmungsbildschirm „In Produktion“
- Keine Schlüsseldatei, kein Web-App-Endpunkt (`doGet`/`doPost`), keine personenbezogenen Daten im Sheet

## Blätter

| Blatt | Inhalt |
|---|---|
| Status, Protokoll | Letzter Search-Console-Lauf, letzte erfolgreiche Aktualisierung, Fehler |
| Uebersicht, Seiten, Suchanfragen_je_Seite, Ueberschneidungen, Verlauf_Seiten_taeglich | Search Console je Zeitraum 7/28/90 Tage mit Vorzeitraum; Marke/Nicht-Marke; Keyword-Überschneidungen; Tagesverlauf |
| GA4_Status, GA4_Protokoll | Letzter GA4-Lauf, Datenbeginn, verfügbare Kennzahlen |
| GA4_Seiten | 46 Spalten: je Landingpage 14 Kennzahlen × (aktuell, Vorzeitraum, Δ) |
| GA4_Kanaele, GA4_Ereignisse, GA4_Verlauf_taeglich | Kanäle/Quellen (inkl. „KI-Assistenten“), klassifizierte Ereignisse, Tagesverlauf |
| SEO_GA4_Seiten | GSC und GA4 je Seitenpfad, mit organischen Google-Sitzungen für den direkten Vergleich |
| Datenbeschreibung, GA4_Datenbeschreibung | Spaltenerklärungen für Menschen und KI-Assistenten |

## Zählregeln

- **Anfrage** = nur `form_submit_kontakt`. Der Website-Code sendet es erst nach bestätigter Server-Antwort (`contact-form.js` bzw. `upload-form.js` `onSuccess`, HTTP 2xx); siehe [`docs/ga4-ereignisse.md`](../../ga4-ereignisse.md).
- **Kontaktanfrage / Dokumentenupload (vorläufige Zuordnung):** nach dem Seitenpfad, auf dem das Ereignis ausgelöst wurde. Upload-Seiten: `/einzelleistungen/pruefbericht-check/`, `/einzelleistungen/frequenzumrichter/`, `/einzelleistungen/angebotspruefung/`. Vorläufig, bis die Produkt-Dimension bzw. eine gemeinsame Anfrage-ID genutzt wird.
- **Nicht gezählt:** CTA-Klicks, `form_start`/`form_submit` (automatische Formularversuche), Interaktionsschritte, `form_upload_fehler`, `smart_flap_lead_submit` (Teilmenge von `form_submit_kontakt`).
- **Anfrage-Ereignisse je Sitzung** = Anfragen / Sitzungen (zählt Ereignisse). **Sitzungs-Conversion-Rate (GA4)** = `sessionKeyEventRate:form_submit_kontakt`, also der Anteil der Sitzungen mit mindestens einer Anfrage; leer, wenn GA4 das Ereignis nicht als Schlüsselereignis führt.
- **Seitenpfade** werden für beide Quellen gleich normalisiert (`pagePath_`): `/betreiberpflichten` und `/betreiberpflichten/` sind dieselbe Seite; Startseite `/`.
- **Organisch Google** = Kanal „Organic Search“ und Quelle `google`. Nur diese Werte sind direkt mit Search-Console-Klicks vergleichbar; „alle Suchmaschinen“ enthält zusätzlich Bing usw.
- **Fehlende Historie:** Liegt ein Vorzeitraum vor dem ersten Datentag (Search Console bzw. GA4), bleiben Vorzeitraum und Δ leer, nicht 0. Zeiträume, die selbst vor dem ersten GA4-Datentag beginnen, sind im Status und in `SEO_GA4_Seiten` („GA4-Datenbasis“) als unvollständig markiert.
- Die GA4-Zeitfenster enden am letzten Search-Console-Datentag, damit beide Quellen dieselben Tage abdecken. GA4 zählt nur Besuche mit Analytics-Einwilligung.

## Einrichtung und Aktualisierung

1. Im Sheet **Erweiterungen → Apps Script** öffnen; `Code.gs` und `appsscript.json` vollständig durch die Fassung hier ersetzen, speichern.
2. Sheet neu laden. Menü **SEO-Daten**: „Verbindung testen“ und „GA4-Verbindung testen“ (bei neuen Berechtigungen fragt Google einmal nach).
3. **SEO-Daten → Täglichen Abruf einrichten** legt genau einen Trigger (`aktualisieren`, täglich ca. 6 Uhr) an. Bei späteren Code-Updates reicht „Jetzt aktualisieren“; der Trigger bleibt.

Search Console und GA4 laufen nacheinander und unabhängig: ein Fehler im einen Teil lässt den anderen weiterlaufen; fehlgeschlagene Läufe meldet Google per E-Mail.

## Änderungsprotokoll

### 16.12.2026 – Abnahme des ersten produktiven Laufs (15.12.2026, 23:50)

Erster produktiver Abruf von Search Console und GA4 erfolgreich (GA4: 34 Sitzungen, 23 Nutzer, 22 neue Nutzer, 4 CTA-Interaktionen; beide Statusblätter OK; 46 Spalten). Korrekturen aus der Abnahme:

1. **Pfadnormalisierung (Join-Fehler):** GA4 liefert Landingpages ohne abschließenden Slash (`/betreiberpflichten`), die Search Console mit (`/betreiberpflichten/`). `SEO_GA4_Seiten` zeigte deshalb vorhandene GA4-Sitzungen als 0. Neu normalisiert `pagePath_()` beide Quellen gleich: ohne Host, Query und Fragment; führender Slash; doppelte Slashes zusammengefasst; `/index.html` → Verzeichnis; abschließender Slash außer bei Dateien; Startseite `/`.
2. **Gleiche Normalisierung überall:** GA4_Seiten, Kanäle, Ereignisse, Produkt-Zeilen, Upload-Zuordnung (`UPLOAD_PATHS`), GA4-Verlauf und GSC-Seite im Kombinationsblatt nutzen dieselbe Funktion. GA4-Varianten mit und ohne Slash werden zusammengefasst.
3. **Regressionstests:** Normalisierungsfälle, Join GSC↔GA4, gleiche Pfade in allen GA4-Blättern, Zusammenfassen von Varianten; insgesamt 29 Tests (die neuen schlagen mit der Vorfassung fehl).
4. **Sitzungs-Conversion-Rate leer bei 0 Anfragen:** Die GA4 Data API lässt Zeilen weg, deren Kennzahlen alle 0 sind. Mit nur `sessionKeyEventRate:form_submit_kontakt` kam bei 0 Anfragen keine Zeile zurück, die Spalte blieb leer. Jetzt wird `sessions` mit abgefragt; die Rate erscheint als 0 % und wird bei zusammengefassten Pfadvarianten nach Sitzungen gewichtet.
5. **GSC-Datenbeginn 05.10.2026:** geprüft, kein Fehler. Der Tagesverlauf wurde beim ersten Lauf ab 17.06.2026 angefordert; die Search Console lieferte lückenlos Daten ab 05.10.2026 (70 Tage, 1.531 Zeilen). „2026-09-15“ war nur der Beginn des 90-Tage-Fensters, keine Datenangabe. Der 90-Tage-Zeitraum enthält damit nur 70 Tage mit Daten; das Status-Blatt meldet dies jetzt zusätzlich unter „Unvollständige Zeiträume“.
6. Keine Architekturänderung, keine neuen Berechtigungen, `appsscript.json` unverändert.

### 15.12.2026 – Korrekturen vor der GA4-Installation (Prüfung durch ChatGPT)

1. **Blattgröße:** Neue `ensureSize_()` erweitert Zeilen und Spalten vor jedem Schreiben in `writeTable_`, `updateHistory_` und `updateGa4History_`. Neue Google-Blätter haben nur 1.000 × 26 Zellen; `GA4_Seiten` braucht 46 Spalten, die Verläufe wachsen täglich.
2. **Conversion-Rate getrennt:** „Conversion-Rate“ heißt jetzt „Anfrage-Ereignisse je Sitzung“. Neu: „Sitzungs-Conversion-Rate (GA4)“ aus `sessionKeyEventRate:form_submit_kontakt`, falls verfügbar; sonst leer mit Hinweis in GA4_Status.
3. **Vorläufige Zuordnung:** Spalten „Kontaktanfragen (vorläufige Zuordnung)“ und „Dokumentenuploads (vorläufige Zuordnung)“, Hinweis in GA4_Status und Datenbeschreibung.
4. **Organisch Google:** `SEO_GA4_Seiten` weist organische Google-Sitzungen, deren Engagement und Anfragen separat aus; die Kennzahl je GSC-Klick nutzt nur Google.
5. **Tests:** Blätter mit 26 Spalten (Bereichsfehler wie in Google Sheets), Verläufe über 1.000 Zeilen, fehlende Historie, fehlendes Schlüsselereignis; insgesamt 24 Tests.
6. **Fehlende Historie ≠ Nullwachstum:** Datenbeginn je Quelle wird ermittelt (`gscDataStart_`, `ga4DataStart_`); Vorzeitraum und Δ bleiben leer, wenn der Vorzeitraum vor dem ersten Datentag liegt. Gilt auch für die Search-Console-Blätter (90-Tage-Vergleich).
7. Keine neuen Berechtigungen, `appsscript.json` unverändert; keine Architekturänderung.

### 15.12.2026 – SEO-011 GA4-Erweiterung

GA4-Abruf über die Data API (`analytics.readonly`) in eigene Blätter; Search-Console-Teil unverändert, Hauptfunktion in `aktualisierenSearchConsole` umbenannt, `aktualisieren` ruft beide Teile nacheinander auf.

### 12.12.2026 – SEO-012 Search Console Master Sheet

Erste Fassung: Search Console je Landingpage und Suchanfrage, 7/28/90 Tage mit Vorzeitraum, Marke/Nicht-Marke, Überschneidungen, Tagesverlauf, Status, Protokoll, Datenbeschreibung. Live seit 15.12.2026.
