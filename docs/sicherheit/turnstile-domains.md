# Turnstile und Domains – Prüfung vom 11.12.2026

| Prüfpunkt | Ergebnis | Maßnahme |
|---|---|---|
| Einheitlicher Sitekey | Alle Formulare mit `/api/upload` oder `/api/contact` rendern über `assets/js/turnstile.js` mit dem zentralen Sitekey (Produktion: elevoniq.de und www.elevoniq.de; sonst Cloudflare-Test-Sitekey). Vertragscheck und /kontakt/ (mailto) sowie Störungsmeldung (Salesforce WebToCase) haben kein Turnstile. | keine |
| Secret passend | Produktive Uploads und Kontaktanfragen werden angenommen (seit PR #66). | keine |
| Origin beider Domains | Allowlist enthält beide Domains. Der Referer wurde per `startsWith` verglichen und hätte `elevoniq.de.example.com` zugelassen. | exakter Vergleich der Herkunft (`new URL(referer).origin`) |
| Hostname, action, Gültigkeit, Einmalverwendung | Gültigkeit (300 s) und Einmalverwendung prüft Cloudflare (`timeout-or-duplicate`). Hostname und action wurden nicht geprüft, remoteip nicht übergeben. | Hostname ∈ {elevoniq.de, www.elevoniq.de}; action `upload` bzw. `contact`; remoteip. Fehlende action wird bis 18.12.2026 nur protokolliert (gecachte Seiten). Cloudflare-Test-Secrets prüfen nur `success`. |
| Reset ohne Datenverlust | Widget mit `refresh-expired: auto`; nach jedem Serverversuch `turnstile.reset()`, Eingaben bleiben erhalten. | keine |
| Weiterleitung auf Hauptdomain | www.elevoniq.de → 308 → elevoniq.de. elevoniq-website.vercel.app liefert Produktion ohne Weiterleitung aus (canonical zeigt auf elevoniq.de; Formulare dort scheitern an der Herkunftsprüfung). | Empfehlung: Weiterleitung in Vercel einrichten |
| localhost / 127.0.0.1 | Code nutzt außerhalb der Produktionshosts den Test-Sitekey; der Server lehnt diese Hostnamen jetzt ab. | Im Cloudflare-Dashboard aus dem Widget entfernen (manuell) |
