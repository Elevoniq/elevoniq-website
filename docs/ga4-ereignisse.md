# GA4: Ereignisse und Parameter (Stand 07.12.2026)

Property: neue ElevonIQ-Property, Web-Datenstream `https://www.elevoniq.de`, Mess-ID `G-S7R8NWTDN6`, Stream-ID `16498877564`.
Die Mess-ID steht zentral in `assets/js/cookie-consent.js` (`ga4MeasurementId`). Der GA4-Loader jeder Seite liest sie erst nach Analytics-Consent und lädt gtag.js höchstens einmal je Seitenaufruf.

Alle Ereignisse werden nur mit Analytics-Consent gesendet. Es werden keine personenbezogenen Daten übertragen (keine Namen, E-Mail-Adressen, Telefonnummern, Adressen, PLZ, Freitexte aus Formularen).

## Benutzerdefinierte Ereignisse

| Ereignis | Seite / Auslöser | Parameter |
|---|---|---|
| `form_submit_kontakt` | Alle Seiten mit Anfrageformular (`assets/js/contact-form.js`); nur nach erfolgreicher Server-Antwort von `/api/contact`, genau einmal je Anfrage | `produkt` |
| `form_submit_kontakt` | `/einzelleistungen/pruefbericht-check/`; erst nachdem `/api/upload` die Annahme durch hub-backend bestätigt hat (HTTP 2xx), genau einmal je Anfrage, danach `/danke/?produkt=pruefbericht-check` | `produkt` = `pruefbericht-check` |
| `form_submit_kontakt` | `/einzelleistungen/frequenzumrichter/`; erst nachdem `/api/upload` die Annahme durch hub-backend bestätigt hat (HTTP 2xx), genau einmal je Anfrage, danach `/danke/?produkt=frequenzumrichter`. Leistungsauswahl und Dateien werden nicht übertragen | `produkt` = `frequenzumrichter` |
| `form_submit_kontakt` | `/einzelleistungen/angebotspruefung/`; erst nachdem `/api/upload` die Annahme durch hub-backend bestätigt hat (HTTP 2xx), genau einmal je Anfrage, danach `/danke/?produkt=angebotspruefung` | `produkt` = `angebotspruefung` |
| `form_upload_fehler` | Upload-Formulare (`assets/js/upload-form.js`: Prüfbericht-Check, Frequenzumrichter, Angebotsprüfung), wenn eine Prüfung im Browser oder die Server-Annahme scheitert. Fehler, **keine** Anfrage | `produkt`, `fehler_code`, `phase` |
| `pruefbericht_cta_click` | `/einzelleistungen/pruefbericht-check/`: Klick auf einen CTA mit `data-pb-cta` (Hero, Sticky-Leiste, Ablauf, Abschluss, Folgeleistungen) | `cta_position` |
| `pruefbericht_upload_start` | `/einzelleistungen/pruefbericht-check/`: erste Dateiauswahl im Upload-Feld, höchstens einmal je Seitenaufruf | keine |
| `smart_flap_lead_submit` | `/laufende-betreuung/smart-flap/`; zusätzlich zu `form_submit_kontakt`, nur nach erfolgreicher Übermittlung | `quelle`, `entry_point` (nur wenn `quelle = quick_check`) |
| `smart_flap_check_start` | SMART FLAP Quick Check gestartet (höchstens einmal je Seitenaufruf) | `entry_point` |
| `smart_flap_check_complete` | Quick Check abgeschlossen | `gebaeudetyp`, `nutzung`, `aufzuege`, `entry_point` |
| `smart_flap_result_cta_click` | Klick auf den CTA im Quick-Check-Ergebnis | `gebaeudetyp`, `nutzung`, `aufzuege`, `entry_point` |
| `gbu_check_started` | GBU-Bedarfscheck gestartet (`/einzelleistungen/gefaehrdungsbeurteilung/`, nicht bei Neustart) | keine |
| `gbu_check_completed` | GBU-Bedarfscheck abgeschlossen | `result` |
| `gbu_check_result_clicked` | Klick auf den Ergebnis-Button | `result` |
| `gbu_combined_service_selected` | Ergebnis-Button bei Empfehlung Kombileistung | `result` |
| `gbu_single_service_selected` | Ergebnis-Button bei Empfehlung Einzelleistung | `result` |
| `notruf_cta_click` | Klick auf einen CTA mit `data-cta` auf `/einzelleistungen/notruf-umruestung/` | `cta_position`, `cta_variant`, `cta_label`, `page_topic` |
| `betreiberpflichten_cta_click` | Klick auf einen CTA mit `data-bp-cta` auf `/betreiberpflichten/` und `/betreiberpflichten/schaubild/` (Hero, Pflichtkarten, Verwechslungen, HUB, Leistungen, Abschluss, Drucken). Misst Interesse, **keine** abgeschlossene Anfrage; die Conversion bleibt `form_submit_kontakt` auf der Zielseite | `cta_position`, `ziel` |

Automatisch von GA4 erfasst (Standard/Optimierte Messung, nicht im Code): `page_view`, `session_start`, `first_visit`, `user_engagement` sowie je nach Einstellung `scroll`, `click` (ausgehend), `file_download`, `form_start`, `form_submit`, `video_*`, `view_search_results`.

## Parameter und Werte

| Parameter | Ereignisse | Werte |
|---|---|---|
| `fehler_code` | `form_upload_fehler` | Fehlerschlüssel aus `upload-form.js`, z. B. `PDF_REQUIRED`, `TOO_MANY_FILES`, `FILE_TOO_LARGE`, `PAYLOAD_TOO_LARGE`, `NETWORK`, `UNKNOWN` |
| `phase` | `form_upload_fehler` | `client` (Prüfung im Browser), `server` (Annahme durch `/api/upload` gescheitert) |
| `produkt` | `form_submit_kontakt`, `form_upload_fehler` | `angebotspruefung`, `all-inclusive`, `betriebskontrolle`, `frequenzumrichter`, `gefaehrdungsbeurteilung`, `modernisierung`, `pruefbericht-check`, `smart-flap`, `wartungsvertrag-ausschreiben`, `zustandsbericht` |
| `cta_position` | `pruefbericht_cta_click` | `hero`, `sticky`, `ablauf`, `abschluss`, `angebotspruefung`, `aufzugsmanagement`, `elevator-hub` |
| `quelle` | `smart_flap_lead_submit` | `quick_check`, `formular` |
| `entry_point` | `smart_flap_*` | `hero`, `calculator` |
| `gebaeudetyp` | `smart_flap_check_complete`, `smart_flap_result_cta_click` | `wohnen`, `buero`, `hotel`, `klinik`, `handel`, `sonstige`, `k_a` |
| `nutzung` | wie oben | `eigen`, `vermietung`, `gemischt`, `k_a` |
| `aufzuege` | wie oben | `1`, `2_5`, `6_plus`, `k_a` (Klassen, keine exakte Anzahl) |
| `result` | `gbu_*` (außer `gbu_check_started`) | `A` bis `H` |
| `cta_position` | `notruf_cta_click` | `hero`, `rechtslage`, `selbsttest`, `leistung`, `abschluss` |
| `cta_position` | `betreiberpflichten_cta_click` | `hero`, `pflichten-intro`, `pflicht-<id>` (z. B. `pflicht-instandhaltung`), `verwechslungen`, `hub`, `wirtschaftlich`, `abschluss`, `schaubild`, `schaubild-drucken`, `schaubild-abschluss` |
| `ziel` | `betreiberpflichten_cta_click` | Schlüssel der Leistung aus `scripts/betreiberpflichten/katalog.mjs` (z. B. `gbu`, `pruefbericht`, `hub`) sowie `checkliste`, `schaubild`, `hub-registrierung`, `erstgespraech`, `drucken`, `hauptseite` |
| `cta_variant` | `notruf_cta_click` | `primary`, `secondary` |
| `cta_label` | `notruf_cta_click` | Beschriftung des Buttons, max. 60 Zeichen |
| `page_topic` | `notruf_cta_click` | `notruf-umruestung` |

## Einrichtung der neuen Property

1. **Benutzerdefinierte Dimensionen** (Bereich: Ereignis), jeweils Name = Parametername: `produkt`, `quelle`, `entry_point`, `gebaeudetyp`, `nutzung`, `aufzuege`, `result`, `cta_position`, `cta_variant`, `cta_label`, `page_topic`.
2. **Schlüsselereignis:** nur `form_submit_kontakt`. `smart_flap_lead_submit` nicht als Schlüsselereignis markieren (sonst Doppelzählung).
3. **Google Ads:** Im Code ist kein eigener Google-Ads-Tag (AW-…) eingebunden; Conversions kommen über den GA4-Import. In Google Ads die neue Property verknüpfen und nur `form_submit_kontakt` importieren. Bestehende Ads-Conversions aus der alten Property erst nach Prüfung umstellen.
4. **Datenstream:** Domain `elevoniq.de` und `www.elevoniq.de` gelten als eigene Domain (Einstellungen für Tag → Domains konfigurieren), falls beide erreichbar sind; unerwünschte Verweise (`challenges.cloudflare.com`, `outlook.office.com`) prüfen.
5. **Datenaufbewahrung:** auf 14 Monate stellen, falls gewünscht (Standard 2 Monate).
6. Die bisherige Property `G-RPSDHVCT33` bleibt bestehen; sie erhält nach dem Deployment keine Daten mehr von der Website.

## Künftige systemübergreifende Messpunkte (Prüfbericht-Check)

Noch nicht umgesetzt, abhängig von ELEVATOR HUB und Salesforce:

- HUB-Aktivierung: erste Anmeldung im ELEVATOR HUB nach einem Website-Upload
- Abruf der Auswertung im HUB (Ansicht oder PDF-Download)
- Beauftragung einer Folgeleistung aus dem HUB (Abgleich 148 €, Angebote einholen 249 €)

Voraussetzung ist eine serverseitig erzeugte Anfrage-ID, die Website (GA4, ohne personenbezogene Daten), HUB und Salesforce gemeinsam nutzen.

## Auswertung im ElevonIQ SEO Master Sheet

Das Google Sheet „ElevonIQ SEO Master Sheet“ liest diese Ereignisse täglich über die GA4 Data API (Script und Zählregeln: [`docs/seo/seo-master-sheet/`](seo/seo-master-sheet/README.md)). Als erfolgreiche Anfrage zählt dort ausschließlich `form_submit_kontakt`; CTA-Klicks, `form_start`/`form_submit` (automatische Formularversuche) und `smart_flap_lead_submit` (Teilmenge) werden nicht als Anfrage gezählt. Wer ein neues Ereignis einführt, ergänzt die Klassifizierung in `Code.gs` (Objekt `GA4`).
