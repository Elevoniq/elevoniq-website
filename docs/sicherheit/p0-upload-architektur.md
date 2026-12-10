# P0 – Sichere Upload-Architektur: Gap-Analyse und Vorschlag

Stand: 10.12.2026 · Branch `feature/p0-secure-upload` (eigener PR, unabhängig von PR #61 und #63)

Grundlage: Website-Repository `Elevoniq/elevoniq-website` (Branch `main`). Das hub-backend-Repository war nicht zugänglich; alles, was das Backend betrifft, ist als **offen** markiert und mit Sha zu klären. Es wurden keine produktiven Anfragen gesendet und keine Secret-Werte gelesen oder ausgegeben.

## 1. Technische Gap-Analyse

### Bestand

| Baustein | Ist-Zustand (main) |
|---|---|
| Upload-Endpoint | `api/upload.js`, Edge Function, same-origin `POST /api/upload`. Browser lädt **nicht** direkt zum Hub hoch. |
| Backend-Ziel | fest `https://hub-backend.elevoniq.de/api/v1/landing-page-documents/upload/{queue}`, Queue-Allowlist `assessment-report`, `quotation`, `other-documents` |
| API-Key | `HUB_API_KEY` aus Runtime-Env, Header `x-api-key`. `quickAnalysisApiKey` kommt im Repository nicht vor. |
| Upstream-Request | wird neu aufgebaut; Client-Header werden nicht kopiert |
| Formulare | Prüfbericht-Check (`assessment-report`), Angebotsprüfung (`quotation`, Angebot Pflicht, Prüfbericht optional), Frequenzumrichter (`other-documents`, PDF/JPG/PNG, Datei optional); Vertragscheck folgt mit PR #61 (`other-documents`) |
| Bot-Schutz | Turnstile serverseitig geprüft (nur `success`) |
| Rate-Limit | Vercel KV, 10 Uploads/IP/Stunde; bei KV-Fehler **fail-open** |
| Client-IP | erster Wert aus `x-forwarded-for` |
| Dateiprüfung | Magic Bytes PDF/JPEG/PNG, PDF-Stolperdraht `/JavaScript`, max. 5 Dateien |
| E-Mail-Versand | `api/contact.js` → `hub-backend …/api/v1/emails/send` mit `EMAIL_SEND_API_KEY`. Letzter bekannter Stand (Produktions-Logs): **HTTP 403 `NotAuthorized`**. Seitdem nicht erneut getestet (keine produktiven Testanfragen). |

### Environment Variables (nur Namen, keine Werte)

| Variable | Verwendet in | Zweck |
|---|---|---|
| `HUB_API_KEY` | `api/upload.js` | Upload an hub-backend |
| `EMAIL_SEND_API_KEY` | `api/contact.js` | Mailversand über hub-backend |
| `TURNSTILE_SECRET_KEY` | `api/upload.js`, `api/contact.js` | Turnstile-Siteverify |
| `CONTACT_MAIL_TO` | `api/contact.js` | Empfänger Kontaktanfragen |
| `CONTACT_AUTOREPLY` | `api/contact.js` | Bestätigungsmail an/aus |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | implizit über `@vercel/kv` | Rate-Limits |

Stand Vercel-Dashboard (Screenshot 10.12.2026, nur Namen):

| Variable | Umgebungen | Typ | Zuletzt geändert |
|---|---|---|---|
| `TURNSTILE_SECRET_KEY` | Production, Preview | Secret | 02.11. |
| `EMAIL_SEND_API_KEY` | Production, Preview | Secret | 01.11. |
| `HUB_API_KEY` | Production, Preview | Secret | 18.06. |
| `GLOBAL_CONFIG` | Production, Preview, Development | Config | 14.09. (im Website-Code nicht verwendet) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_REST_API_READ_ONLY_TOKEN`, `KV_URL`, `REDIS_URL` | Production, Preview | Secret (Upstash) | 14.09. |

Folgerungen:
- `CONTACT_MAIL_TO` und `CONTACT_AUTOREPLY` sind nicht gesetzt: Empfänger ist der Code-Standard `anfragen@elevoniq.de`, Bestätigungsmail aus.
- `EMAIL_SEND_API_KEY` wurde seit 01.11. nicht geändert; der 403 seit 04.12. liegt also auf Backend-Seite (Key widerrufen/geändert oder Berechtigung entzogen).
- KV ist in Production vorhanden: Rate-Limits fail-closed sind möglich.
- Produktions-Keys stehen auch in Preview. Jeder Branch-Deploy läuft damit mit Produktionszugang. Da `/api/upload` und `/api/contact` Anfragen von Preview-Domains ohnehin ablehnen (Origin-Prüfung), geht durch „nur Production“ keine Funktion verloren.

### Abgleich mit Shas Anforderungen

| # | Anforderung | Status | Lücke |
|---|---|---|---|
| 1 | Same-origin Endpoint, fester Host, Allowlist, kein Proxy, kein Key im Browser | **erfüllt** | – |
| 2 | E-Mail-Verifizierung vor teuren Uploads, Challenge gehasht, Upload-Session (Cookie) | **fehlt** | komplett neu; braucht funktionierenden Mailversand bzw. Magic-Link des Backends |
| 3 | Bot-Schutz für Challenge und Upload, Hostname/Action, Replay | **teilweise** | Hostname-Prüfung jetzt umgesetzt; Action fehlt (Widgets setzen keine `data-action`); Replay deckt Cloudflare ab (`timeout-or-duplicate`) |
| 4 | Quoten vor dem Puffern: IP, E-Mail/Session, global; Shared Store; vertrauenswürdige IP; 429 | **teilweise** | nur IP-Limit nach dem Lesen der Header; kein E-Mail-/Session-Limit, kein globales Budget; fail-open; IP-Ermittlung zu bestätigen; kein `Retry-After` |
| 5 | Nur unterstützte Typen, Gesamtgröße vor Parsen, 5 PDF × 4.000.000 Byte, ≤ 10 Textfelder à 16 KiB; Angebotsvergleich genau 1 + 1 | **teilweise** | jetzt: 4.000.000 Byte, Gesamtgröße vor Parsen, 16 KiB je Feld. Offen: JPG/PNG (Frequenzumrichter, Angebotsprüfung) vs. „nur PDF“; 10 Felder (Formulare senden heute mehr, daher Übergangswert 40); Dokumentrollen gehen beim Weiterleiten verloren (alle Dateien als `files`) |
| 6 | Upstream selbst bauen, Client-Header verwerfen, Key aus Secrets, E-Mail nur aus verifizierter Session | **teilweise** | Header und Key erfüllt; `userInfo` (inkl. E-Mail) kommt weiterhin ungeprüft vom Client |

## 2. Bestätigte API-Endpunkte und Anforderungen

Bestätigt ist nur, was der Website-Code nutzt und die Logs zeigen:

| Endpoint | Methode / Auth | Format | Status |
|---|---|---|---|
| `/api/v1/landing-page-documents/upload/assessment-report` | POST, `x-api-key` | multipart: `files` (n), `userInfo` (JSON) | produktiv genutzt |
| `/api/v1/landing-page-documents/upload/quotation` | wie oben | wie oben | produktiv genutzt |
| `/api/v1/landing-page-documents/upload/other-documents` | wie oben | wie oben | produktiv genutzt |
| `/api/v1/emails/send` | POST, `x-api-key` | JSON | **403 NotAuthorized** (letzter Stand) |

**Nicht bestätigt (mit Sha klären):**
- Für welche Endpoints gilt der neue API-Key (Upload, E-Mail, neue Session-Endpunkte)? Ersetzt er `HUB_API_KEY`, `EMAIL_SEND_API_KEY` oder beide?
- Gibt es Endpunkte für Einzel-Upload mit Submission-ID und Finalisierung?
- Gibt es einen Endpoint für Verifizierungscode bzw. Magic Link, den die Website auslösen darf?
- Wie werden Dokumentrollen (z. B. `assessmentReport`, `quotation`) übergeben?
- Welche Antwortcodes liefert das Backend bei Größe, Quote, Duplikat?

## 3. Vorgeschlagene Architektur

Eine gemeinsame Upload-Schicht für alle Leistungen; jede Seite liefert nur ihre Produktkonfiguration.

```
Browser                         Website (Vercel Edge)                    hub-backend
───────                         ─────────────────────                    ───────────
E-Mail + Turnstile(action=     POST /api/upload/challenge
  upload_challenge)  ────────▶   Turnstile, Quoten (IP, E-Mail, global)
                                 Code erzeugen, SHA-256 in KV (TTL 10 min,
                                 max. 5 Versuche, max. 3 Neuversand)  ──▶  Mail mit Code/Link
Code eingeben ─────────────▶   POST /api/upload/verify
                                 Hash vergleichen, Challenge löschen
                                 Session in KV {email, produkt, quota}
                         ◀────   Set-Cookie __Host-eiq_upload (HttpOnly,
                                 Secure, SameSite=Strict, 30 min)
je Datei (≤ 4 MB) ─────────▶   POST /api/upload/file  (Session, Rolle)
                                 Content-Length, Typ, Rolle, Quote    ──▶  Datei zur Submission
Turnstile(action=              POST /api/upload/finalize
  upload_submit) ──────────▶     Pflichtrollen vollständig?           ──▶  Finalisieren, Verarbeitung
                         ◀────   201 → Browser feuert form_submit_kontakt
```

**Produktkonfiguration (serverseitige Allowlist):**

| Produkt | Queue | Rollen | Typen | Dateien |
|---|---|---|---|---|
| Prüfbericht-Check | assessment-report | `assessmentReport` (1–5) | PDF | ≤ 5 |
| Angebotsprüfung | quotation | `quotation` (1), `assessmentReport` (0–1) | PDF (JPG/PNG offen) | ≤ 5 |
| Prüfbericht-Angebotsvergleich | quotation | genau 1 `assessmentReport` + 1 `quotation` | PDF | 2 |
| Wartungsvertragscheck | other-documents | `contract` (1–5) | PDF | ≤ 5 |
| Frequenzumrichter-Analyse | other-documents | `typeplate`, `document` (0–5) | PDF, JPG/PNG (mit Sha klären) | ≤ 5 |

**Regeln:**
- E-Mail im Upstream ausschließlich aus der Session; `userInfo.email` wird überschrieben.
- Session berechtigt nur zum Upload für ein Produkt und eine E-Mail, **nie** zum HUB-Zugang.
- Keine Zwischenspeicherung von Dateien auf der Website: jede Datei geht sofort ans Backend (Submission). Ohne Backend-Submission kein Einzel-Upload.
- Idempotenz: Client erzeugt `uploadId` je Datei; Website speichert `uploadId` in der Session, Wiederholungen werden erkannt. Finalize nur einmal pro Session.
- Abbruch: unfertige Submissions verfallen im Backend (TTL, Cleanup dort).
- Quoten in KV, **fail-closed** für Challenge und Upload; 429 mit `Retry-After`.
- Client-IP aus dem von Vercel gesetzten Header (vor Umsetzung gegen die aktuelle Vercel-Dokumentation bestätigen), keine frei übernommenen Proxy-Header.
- Logs nur mit Produkt, Status, Fehlercode; keine E-Mail, keine Dateinamen.

**HUB-Zugang:** bevorzugt den vorhandenen Magic-Link des HUB nutzen: Die Website übergibt dem Backend nur „E-Mail verifiziert am …“; ob daraus ein HUB-Onboarding folgt, entscheidet das Backend mit seiner bestehenden Authentifizierung. Keine eigene HUB-Anmeldung auf der Website.

## 4. Unmittelbar umsetzbare Änderungen

**In diesem PR umgesetzt** (`api/upload.js`, ohne Änderung der Formulare):
- Limit je Datei 4.000.000 Byte (vorher 9 MB; Formularseiten nennen bereits 4 MB)
- Gesamtgröße über `Content-Length` vor dem Parsen: > 4.500.000 Byte → 413, fehlend → 411
- Textfelder max. 16 KiB je Feld, max. 40 Felder (Übergang, Ziel 10)
- Turnstile: Hostname muss `elevoniq.de`/`www.elevoniq.de` sein; `remoteip` wird mitgeschickt
- Antworten des Backends werden nicht mehr ungefiltert an den Browser gegeben (2xx → `{ok:true}`, 413/429 durchgereicht, sonst 502 mit neutralem Text); Log nur Queue und Status
- Tests: Größe, Gesamtgröße, Textfelder, fremder Hostname, Replay, manipulierte Header (`x-api-key`, `Authorization`, `x-upload-email`), Backend-Fehlertexte

**Ohne Backend umsetzbar, aber Entscheidung nötig:**
- Rate-Limit fail-closed statt fail-open (setzt sicher konfiguriertes KV in Production voraus)
- Globales Stundenbudget für Uploads (Schwellenwert festlegen)
- `Retry-After` bei 429
- Turnstile-Action je Formular (`data-action` in den Seiten; betrifft die Seiten aus PR #61/#63 → erst nach deren Merge)
- PDF-only für Prüfbericht-Check (Formular erlaubt heute JPG/PNG)

## 5. Offene Backend-Abhängigkeiten (Sha)

1. Geltungsbereich des neuen API-Keys; Ablösung von `HUB_API_KEY` / `EMAIL_SEND_API_KEY`
2. Ursache der 403 beim Mailversand und ob der neue Key sie behebt
3. Versand des Verifizierungscodes: über `emails/send` oder eigener Endpoint/Magic Link
4. Submission-Modell: anlegen, Einzeldatei mit Rolle, finalisieren, TTL/Cleanup, Idempotenz
5. Rollen-Feld im Upstream-Format; „genau 1 + 1“ beim Angebotsvergleich
6. JPG/PNG für Typenschildfotos (Frequenzumrichter) und für die Angebotsprüfung
7. Weitergabe „E-Mail verifiziert“ und Regeln für das HUB-Onboarding
8. Antwortcodes für Größe, Quote, Duplikat; maximale Verarbeitungskapazität für das globale Budget
9. Bestätigung der unvollständigen Anforderung zu 429/`Retry-After`

## 6. Test- und Abnahmeplan

**Automatisiert (gemockte Schnittstellen, synthetische Dateien):**
- Challenge: Ablauf, Einmalverwendung, Versuchslimit, Neuversandlimit, falscher Code, fremde E-Mail
- Session: Cookie-Attribute, Ablauf, falsches Produkt, Session einer anderen E-Mail
- Upload: Typ (Magic Bytes), leere Datei, > 4.000.000 Byte, > 5 Dateien, falsche Rolle, Angebotsvergleich ohne zweite Rolle
- Header-Manipulation: `x-api-key`, `Authorization`, `x-upload-email`, `X-Forwarded-For`
- Quoten: IP, E-Mail, global, KV nicht erreichbar → 429/503, `Retry-After`
- Turnstile: fremder Hostname, falsche Action, Replay
- Fehler: keine Stacktraces, keine Secrets, keine PII in Antwort und Log
- Analytics: `form_submit_kontakt` nur nach erfolgreichem Finalize; nicht bei Dateiauswahl, Verifizierung, Teilerfolg

**Abnahme auf Preview (nach Freigabe, mit Test-Key und Test-Queue):** je Produkt ein vollständiger Durchlauf mit synthetischen PDFs; Abbruch nach Datei 2; Wiederholung derselben Datei; Prüfung im HUB-Testmandanten.

**Produktion:** erst nach Freigabe; ein kontrollierter Durchlauf mit vereinbarter Test-E-Mail.

## 7. Sichere Vercel-Konfiguration des neuen API-Keys

Den Key setzt eine berechtigte Person direkt in Vercel; er gehört nicht in Chat, Git, Tickets oder Screenshots.

1. Vercel → Projekt `elevoniq-website` → Settings → Environment Variables.
2. Name nach Klärung von Punkt 5.1 festlegen (Vorschlag: bestehenden Namen `HUB_API_KEY` weiterverwenden, wenn der Key ihn ersetzt; sonst z. B. `HUB_UPLOAD_API_KEY`).
3. Wert einfügen, als **Sensitive** markieren (danach nicht mehr auslesbar).
4. Umgebung: nur **Production**. Für Preview einen separaten Test-Key des Backends verwenden, nie den Produktions-Key. Nicht für Development.
5. Neu deployen; Env-Änderungen gelten erst für neue Deployments.
6. Alten Key erst nach erfolgreichem Test widerrufen (Rotation: neu setzen → deployen → prüfen → alt widerrufen).
7. Kontrolle ohne Wert: Vercel-Logs zeigen bei fehlendem Key „Serverkonfiguration unvollständig“; nie den Key loggen.
8. Zugriff auf das Vercel-Projekt auf die nötigen Personen beschränken.
