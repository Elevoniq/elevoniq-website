# Cloudflare Turnstile

Stand: 10.12.2026

## Ursache des Hotfixes

Seit 02.11.2026 nutzten die Kontaktformulare das Widget „elevoniq.de“ (`0x4AAAAAAFwxF5…`), die Upload-Formulare (Prüfbericht-Check, Angebotsprüfung, Frequenzumrichter) noch den Sitekey `0x4AAAAAADixn7…` aus Juni 2026. Der Server prüft beide mit demselben `TURNSTILE_SECRET_KEY`, der am 02.11.2026 auf das neue Widget umgestellt wurde. Ein Secret passt nur zu einem Sitekey: Uploads wurden deshalb mit 403 „Sicherheitsverifikation fehlgeschlagen“ abgelehnt, bevor sie hub-backend erreichten. Laut Cloudflare-Dashboard (Bestätigung 10.12.2026) gibt es nur noch das Widget „elevoniq.de“ (Managed; Hostnames `elevoniq.de` inkl. Subdomains, `localhost`, `127.0.0.1`).

## Aufbau

| Teil | Datei | Aufgabe |
|---|---|---|
| Client | `assets/js/turnstile.js` | Sitekey je Umgebung, explizites Rendern, Callbacks, Absenden ohne Nachweis anhalten |
| Seiten | `<div class="cf-turnstile" data-eiq-turnstile></div>` + `<script src="…/assets/js/turnstile.js" defer>` | kein Sitekey und kein `api.js` im HTML |
| Server | `api/_turnstile.js` | `siteverify` für `api/upload.js` und `api/contact.js`, Diagnose-Logs |

## Umgebungen

| Umgebung | Hosts | Sitekey (Client) | Secret (Vercel `TURNSTILE_SECRET_KEY`) |
|---|---|---|---|
| Production | `elevoniq.de`, `www.elevoniq.de` | Widget „elevoniq.de“ | Secret des Widgets „elevoniq.de“ (unverändert) |
| Preview / lokal | alle anderen (`*.vercel.app`, `localhost`, `127.0.0.1`) | Cloudflare-Test-Sitekey `1x00000000000000000000AA` (besteht immer) | **vorbereitet, noch nicht umgestellt:** Cloudflare-Test-Secret `1x0000000000000000000000000000000AA` für Preview/Development |

Die Cloudflare-Testschlüssel sind öffentlich dokumentiert und keine Geheimnisse. Bis das Preview-Secret umgestellt ist, scheitert die Turnstile-Prüfung auf Preview-Deployments am Server; Formulare auf Preview-Domains lehnt die Origin-Prüfung ohnehin ab.

Umstellung später (in Vercel, nur Namen/Umgebungen ändern):
1. `TURNSTILE_SECRET_KEY` auf **Production** beschränken.
2. Eine zweite Variable `TURNSTILE_SECRET_KEY` nur für **Preview** (und optional Development) mit dem Test-Secret anlegen.

## Verhalten im Browser

| Zustand | Auslöser | Anzeige | Absenden |
|---|---|---|---|
| `pending` | Prüfung läuft, nach `reset()` | Hinweis nur bei Absendeversuch | angehalten |
| `ok` | `callback` | – | erlaubt |
| `expired` | `expired-callback` (Turnstile erneuert automatisch) | „abgelaufen und wird erneuert“ | angehalten |
| `timeout` | `timeout-callback` | Hinweis + „Sicherheitsprüfung wiederholen“ | angehalten |
| `error` | `error-callback(code)` | Hinweis mit Code + „Sicherheitsprüfung wiederholen“ | angehalten |
| nicht geladen | `api.js` blockiert | – | erlaubt; Server antwortet 400 „Sicherheitsverifikation fehlt“ |

Formulareingaben werden in keinem Fall geleert. Nach jedem Serverfehler wird ein neues Token angefordert (Upload-Seiten und `contact-form.js`), damit kein verbrauchtes Token erneut gesendet wird.

## Diagnose in den Vercel-Logs

| Log | Bedeutung |
|---|---|
| `[turnstile] Token fehlt {context}` | Formular ohne Token gesendet (Turnstile nicht geladen/blockiert) |
| `[turnstile] Token abgelehnt {context, errorCodes, hostname, action}` | `invalid-input-response`: Token passt nicht zum Secret (Sitekey/Secret aus verschiedenen Widgets); `timeout-or-duplicate`: abgelaufen oder wiederverwendet; `invalid-input-secret`: Secret falsch |
| `[turnstile] siteverify nicht erreichbar` | Cloudflare nicht erreichbar → 502 |

Geloggt werden nie Token, Secret, IP oder Formulardaten.

## Offene Punkte

- Hostname- und Action-Prüfung serverseitig: P0, PR #64 (nach diesem Hotfix auf `api/_turnstile.js` umstellen).
- PR #61 (Vertragscheck) nutzt noch den alten Sitekey und das direkte `api.js`; beim Wiederaufnehmen auf `data-eiq-turnstile` umstellen (Test `tests/turnstile.test.mjs` meldet es).
