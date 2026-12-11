# Upload-Limits je IP und E-Mail (Spam-Schutz)

Stand: 11.12.2026 · Code: `api/_rate-limit.js`, eingebunden in `api/upload.js`

## Ablauf in `/api/upload`

1. Herkunft (elevoniq.de) prüfen
2. **Stufe 1, Flutschutz:** höchstens 30 Versuche je IP und Stunde und 100 je Tag, dazu höchstens 10 fehlgeschlagene Versuche je IP und Stunde. Gezählt vor jeder weiteren Prüfung; spart Turnstile-Aufrufe bei Bots.
3. Gesamtgröße der Anfrage (`Content-Length` höchstens 4.500.000 Byte inkl. Multipart-Overhead), Turnstile, Formular, Dateien (je Datei 4.000.000 Byte, zusammen 4 MiB), E-Mail prüfen. Jede Ablehnung mit 400/403/413 zählt als Fehlversuch der IP.
4. **Stufe 2, Kontingent:** erst unmittelbar vor der Weiterleitung ans Backend. Fehlversuche (falsches Format, fehlende Datei, Tippfehler) verbrauchen kein Kontingent.
5. Weiterleitung ans Hub-Backend (das zusätzlich 10 Uploads pro Minute je E-Mail begrenzt)

## Startwerte (konfigurierbar)

| Limit | Start | Umgebungsvariable |
|---|---|---|
| Uploads je IP und Stunde | 10 | `UPLOAD_LIMIT_IP_HOUR` |
| Uploads je IP und Tag | 50 | `UPLOAD_LIMIT_IP_DAY` |
| Uploads je E-Mail und Stunde | 5 | `UPLOAD_LIMIT_EMAIL_HOUR` |
| Uploads je E-Mail und Tag | 10 | `UPLOAD_LIMIT_EMAIL_DAY` |
| Versuche je IP und Stunde (Flutschutz) | 30 | `UPLOAD_ATTEMPT_LIMIT_IP_HOUR` |
| Versuche je IP und Tag | 100 | `UPLOAD_ATTEMPT_LIMIT_IP_DAY` |
| Fehlversuche je IP und Stunde | 10 | `UPLOAD_FAIL_LIMIT_IP_HOUR` |

Ein Upload kann bis zu 5 Dateien enthalten. Eine Hausverwaltung kann also je E-Mail-Adresse bis zu 25 Dokumente pro Stunde und 50 pro Tag senden; mehrere Mitarbeitende hinter einer Firmen-IP teilen sich 10 Uploads pro Stunde und 50 pro Tag. Bei Bedarf Werte per Umgebungsvariable anheben, ohne Code-Änderung.

Zeitfenster sind feste Stunden und Tage in UTC (Tageswechsel 01:00 Uhr MEZ, 02:00 Uhr MESZ).

## Technik

- **Atomar und instanzübergreifend:** Ein Lua-Skript in Vercel KV (Upstash Redis) prüft alle vier Zähler und erhöht sie nur, wenn keiner überschritten wäre. Parallele Anfragen auf verschiedenen Edge-Instanzen können das Limit deshalb nicht überholen; abgelehnte Uploads erhöhen keinen Zähler.
- **Datenschutz:** E-Mail-Adressen werden vor dem Zählen normalisiert (Kleinschreibung, Plus-Adressen, Gmail-Punkte) und wie IP-Adressen nur als HMAC-SHA-256 (128 Bit) im Schlüssel gespeichert. Schlüssel laufen nach 2 Stunden bzw. 2 Tagen ab. Keine Klartexte in KV oder Logs.
- **Hash-Schlüssel:** `RATE_LIMIT_PEPPER` (empfohlen: zufälliger Wert, „Sensitive“, nur Production/Preview). Ohne diesen Wert wird `TURNSTILE_SECRET_KEY` verwendet; ein Wechsel setzt dann die Zähler zurück.
- **KV-Ausfall: fail-closed.** Nach einem Wiederholungsversuch (150 ms) werden Uploads mit HTTP 503 `RATE_LIMIT_UNAVAILABLE` und `Retry-After: 60` abgewiesen; das Formular nennt den E-Mail-Ausweg, Eingaben bleiben. Das Log meldet `[rate-limit] ALARM: Limit-Speicher (Vercel KV) nicht erreichbar, Uploads werden abgewiesen`. Ein Zähler nur je Instanz wäre kein globales Limit und wird nicht verwendet. Bisher ließ `checkRateLimit` bei einem Ausfall alles durch.
- **Betriebsprüfung:** `GET /api/health-rate-limit` führt ein Lua-Skript (EVAL) auf einem festen Schlüssel aus und antwortet `{ kv: "ok", eval: true, pepper: true }` oder 503. Keine Personendaten, keine Fehlerdetails.
- **Antwort bei Limit:** HTTP 429, Header `Retry-After` (Sekunden bis Fensterende), JSON `{ error, code: RATE_LIMIT | RATE_LIMIT_DAY, retryAfter }`. Das Formular zeigt die Wartezeit („in etwa 20 Minuten“), den Tipp „bis zu 5 Dateien pro Upload“ und den E-Mail-Ausweg; Eingaben bleiben erhalten.
- **Backend-429:** `Retry-After` des Backends wird nur als ganze Sekundenzahl (1 bis 86.400) übernommen.

KV ist in Vercel eingerichtet (`KV_REST_API_URL`, `KV_REST_API_TOKEN` für Production und Preview). Preview und Production teilen sich denselben Speicher und damit dieselben Zähler.

## Request-Größe bei Vercel

| Grenze | Wert |
|---|---|
| Vercel, Request-Body je Funktionsaufruf | 4,5 MB; größere Anfragen beendet Vercel vor unserem Code mit 413 |
| Backend je Datei (`DOCUMENT_TOO_LARGE`) | 4.000.000 Byte |
| Formular je Datei | 4.000.000 Byte |
| Formular, alle Dateien zusammen | 4.194.304 Byte (4 MiB) |
| Multipart-Overhead (Felder, Trennzeilen) | wenige KB |

Mehrere Dateien passen damit zusammen in eine Anfrage, solange ihre Summe unter 4 MiB bleibt; eine einzelne Datei nahe 4 MB lässt kaum Platz für weitere. Fotos werden im Browser verkleinert und als PDF gesendet. Bei mehr Unterlagen: auf mehrere Uploads verteilen oder per E-Mail.

Geprüft wird dreifach: Das Formular misst vor dem Senden die exakte Größe der fertigen Anfrage (`new Response(formData).blob().size`) und stoppt über 4.500.000 Byte. Der Server weist eine `Content-Length` über 4.500.000 Byte vor dem Parsen ab und prüft danach die Summe der Dateien. Ein 413 von Vercel selbst wird als „zusammen zu groß“ angezeigt.

## Abstimmung mit PR #64

PR #64 ergänzt eine Prüfung der `Content-Length` (4.500.000 Byte) und Feldgrenzen, aber keine Rate-Limits. Beim Rebase von #64 bleibt der Ablauf oben erhalten: Content-Length-Prüfung vor Stufe 1, Fehler über `err(code, …)`. Kein Konflikt in der Logik, nur in benachbarten Zeilen von `api/upload.js`.
