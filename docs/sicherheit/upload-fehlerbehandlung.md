# Upload-Fehlerbehandlung (alle Dokumenten-Uploads)

Stand: 11.12.2026 · Anlass: Sha meldet Backend-Fehler `HTTP 400 PDF_REQUIRED "Documents must be PDF files."`

## Formate je Leistung

| Leistung | Queue | Formular erlaubt | Backend nimmt an | Umsetzung |
|---|---|---|---|---|
| Prüfbericht-Check | `assessment-report` | PDF, JPG, PNG (1–5 Dateien, Pflicht) | nur PDF | Fotos werden im Browser in ein PDF umgewandelt |
| Angebotsprüfung | `quotation` | Angebot Pflicht, Prüfbericht optional; PDF, JPG, PNG | nur PDF | wie oben |
| Frequenzumrichter | `other-documents` | 0–5 Dateien optional; PDF, JPG, PNG (Typenschildfotos) | nur PDF | wie oben |
| Vertragscheck | – | E-Mail-Programm (mailto), kein Upload | – | nicht betroffen; PR #61 geparkt |

JPG und PNG bleiben in allen Formularen erlaubt. Der Kunde muss nichts selbst umwandeln.

## Foto zu PDF (`assets/js/upload-form.js`)

- Die Umwandlung passiert lokal im Browser (Canvas → JPEG → einseitiges PDF 1.4). Kein Dienst eines Dritten, keine zusätzliche Datenübertragung.
- Lange Kante höchstens 2.400 px, JPEG-Qualität 0,85. Große Handyfotos werden dabei verkleinert, damit sie in die 4-MB-Grenze passen.
- Das erzeugte PDF enthält keine Skripte und Aktionen. Es durchläuft unverändert die Serverprüfung in `api/upload.js` (Magic Bytes, `/JavaScript`-Stolperdraht).
- HEIC wird umgewandelt, wenn der Browser es lesen kann (Safari). iPhones liefern über die Dateiauswahl ohnehin JPEG. Sonst erscheint eine konkrete Anleitung.
- Kommt trotzdem ein Bild beim Server an (z. B. alter Browser-Cache), lehnt `api/upload.js` es mit `PDF_REQUIRED` ab, bevor es ans Backend geht. Erlaubt das Backend später Bilder für eine Queue, wird sie in `IMAGE_QUEUES` eingetragen.

## Fehlercodes

`/api/upload` antwortet bei Fehlern immer mit `{ error, code }`. Antworten des Hub-Backends werden nie ungefiltert weitergegeben. Nur bekannte Backend-Codes (derzeit `PDF_REQUIRED`) gehen 1:1 durch, alles andere wird zu `UPSTREAM_REJECTED` oder `UPSTREAM_UNAVAILABLE`.

| Code | HTTP | Ursache | Anzeige | Lösungsvorschlag an den Kunden |
|---|---|---|---|---|
| `PDF_REQUIRED` | 400 | Backend oder Server: kein PDF | Upload-Feld + Button | Datei erneut wählen, Fotos werden umgewandelt; andere Dokumente als PDF speichern |
| `FILE_TYPE` | 400 | unbekanntes Format | Upload-Feld + Button | PDF, JPG oder PNG wählen |
| `FILE_TYPE_OFFICE` | Browser | Word/Excel erkannt | Upload-Feld, sofort bei Auswahl | als PDF speichern |
| `FILE_TYPE_HEIC` | Browser | HEIC nicht lesbar | Upload-Feld | auf dem iPhone auswählen oder als JPG exportieren |
| `IMAGE_CONVERSION_FAILED` | Browser | Foto nicht umwandelbar | Upload-Feld | anderes Foto oder per E-Mail |
| `FILE_EMPTY` | Browser | 0 Byte | Upload-Feld | erneut wählen |
| `FILE_REQUIRED` | 400 / Browser | Pflichtdatei fehlt | Upload-Feld | Datei auswählen |
| `TOO_MANY_FILES` | 400 / Browser | mehr als 5 Dateien | Upload-Feld | wichtigste wählen, Rest per E-Mail |
| `FILE_TOO_LARGE`, `PAYLOAD_TOO_LARGE` | 413 / Browser | über 4 MB | Upload-Feld, mit Größe in MB | nötige Seiten oder per E-Mail |
| `PDF_ACTIVE_CONTENT` | 400 | PDF mit `/JavaScript` | Upload-Feld | „Drucken > Als PDF speichern“ und Kopie hochladen |
| `EMAIL_INVALID` | 400 | E-Mail ungültig | E-Mail-Feld + Button | Schreibweise prüfen |
| `TURNSTILE_MISSING`, `TURNSTILE_FAILED`, `TURNSTILE_UNAVAILABLE` | 400 / 403 / 502 | Sicherheitsprüfung | Button | erneut bestätigen bzw. später senden |
| `RATE_LIMIT` | 429 | über 10 Uploads/Stunde und IP | Button | später oder per E-Mail |
| `NETWORK` | Browser | Verbindung abgebrochen | Button | Verbindung prüfen, erneut senden |
| `UPSTREAM_UNAVAILABLE`, `UPSTREAM_REJECTED`, `SERVER_CONFIG`, `FORM_INVALID`, `ORIGIN_DENIED` | 5xx/4xx | Server/Backend | Button | erneut senden oder per E-Mail |

Jede Meldung nennt das Problem, einen konkreten nächsten Schritt und, wo sinnvoll, documents@elevoniq.de. Servertexte werden nur per `textContent` gesetzt.

## Verhalten im Fehlerfall

- Alle Eingaben und die Dateiauswahl bleiben erhalten; der Button wird wieder aktiv.
- Fehler stehen am betroffenen Feld (`aria-invalid`, `aria-describedby`) und zusätzlich beim Absende-Button.
- Turnstile wird nach jedem Serverversuch zurückgesetzt.
- Keine Conversion: `form_submit_kontakt` nur nach HTTP 2xx (`onSuccess`).
- Fehlerereignis `form_upload_fehler` nur mit Einwilligung: `produkt`, `fehler_code`, `phase` (client/server). Keine E-Mail, kein Name, kein Dateiname.

## Protokollierung (Vercel-Logs)

- `[upload] Datei abgelehnt {queueType, code}`
- `[upload] Backend lehnt ab {queueType, status, upstreamCode, code}`; `upstreamCode` nur, wenn er dem Muster `A-Z0-9_` entspricht.
- Keine E-Mail-Adressen, Dateinamen, Formularinhalte oder Schlüssel.

## Abstimmung mit PR #64 (P0)

PR #64 ändert dieselben Stellen am Ende von `api/upload.js` (Backend-Antwort filtern) und setzt 4.000.000 Byte je Datei. Dieser PR übernimmt das Filtern der Backend-Antwort in erweiterter Form (Fehlercodes). Beim Rebase von #64 gilt: Fehlerantworten über `err(code, message)` aus `api/_upload-errors.js`; die P0-Prüfungen (Content-Length, Textfelder, Hostname) kommen mit Codes `PAYLOAD_TOO_LARGE` bzw. `FORM_INVALID` dazu. Sicherheitsprüfungen werden durch diesen PR nicht verändert oder umgangen.

## Offene Fragen an Sha

1. Vollständige Liste der Backend-Fehlercodes (Name, HTTP-Status, Bedeutung), damit wir sie verständlich übersetzen können.
2. Bestätigung: Ist ein im Browser aus einem Foto erzeugtes PDF (Bild als JPEG im PDF, 2.400 px lange Kante) für Typenschildfotos und Prüfberichtsfotos auswertbar? Reicht die Auflösung für OCR?
3. Soll das Backend Bilder für `other-documents` künftig selbst annehmen und umwandeln? Dann `IMAGE_QUEUES` anpassen.
4. Gibt es Codes für passwortgeschützte oder beschädigte PDFs? Diese würden wir mit eigener Anleitung anzeigen.
5. Erfährt der Kunde per E-Mail, wenn die Auswertung im ELEVATOR HUB® bereitsteht? Dann kann die Danke-Seite das sagen.
