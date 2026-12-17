# FREQ-001 – Nachhaltigkeitsnachweis, Nachhaltigkeitsbonus und strategische Produktdifferenzierung

Priorität P1 · Seite `/einzelleistungen/frequenzumrichter/` · Stand 17.12.2026

## 1. Bestandsaufnahme

### Ursprüngliche Darstellung vor PR #67 (Stand bis 10.12.2026)

| Element | Ursprünglicher Inhalt | Quelle |
|---|---|---|
| H1 | „Ihr Aufzug steht? In 1 Woche zum Ersatzteil. Und dazu noch 250 € Nachhaltigkeitsbonus.“ | `index.html` vor Merge `1a22a4b` |
| Hero-Badges | „Generalüberholt“, „TÜV Süd-zertifizierter Prozess“, „2 Jahre Garantie“, „Bis zu 50 % günstiger“ | ebd. |
| Kennzahlenleiste | „250 € Nachhaltigkeitsbonus“ | ebd. |
| Abschnitt „Nachhaltigkeitsbonus & Zertifizierung“ | Lead „Der vom TÜV Süd zertifizierte Prozess …“; eingebetteter Nachhaltigkeitsnachweis (iframe); 6-Schritte-Aufbereitungsprozess; Vorteilsliste | ebd. |
| Bonusbedingung auf der Seite | „Bei erfolgreicher Empfehlung oder Beauftragung kann ein Nachhaltigkeitsbonus von 250 € berücksichtigt werden“ | ebd. |
| FAQ | „Der Nachhaltigkeitsbonus kann auch bei einzelnen Geräten berücksichtigt werden, sofern die jeweiligen Bedingungen erfüllt sind.“ | ebd. |
| Zertifikat / Nachweis | `einzelleistungen/frequenzumrichter/nachhaltigkeitsnachweis.html`: „ElevonIQ Nachhaltigkeitsnachweis“ ENW-2026-001 vom 02.06.2026, 250,00 € netto für den Kunden, „mit der zugehörigen Rechnung verrechnet“, Hinweis „Er ersetzt keine unabhängige Zertifizierung.“ | Commit `0a72cd2` (Ludwig, 02.06.2026) |
| Vorgänger bis 02.06.2026 | „Preview Zertifikat EZ-2026-250 … Zertifikat für nachhaltige Instandhaltung und Ressourcenschonung … 250 € Nachhaltigkeitsbonus bei geeigneten Fällen“ | ersetzt durch `0a72cd2` |
| Bilddateien | Hero-Foto `assets/images/frequenzumrichter/frequenzumrichter-schaltschrank-servicetechniker.jpg` (unverändert vorhanden); der Nachweis war als HTML eingebettet, eine eigene Bilddatei gab es nicht | Repository |

Ein TÜV-Süd-Zertifikat liegt weder im Repository noch in Outlook, SharePoint oder Google Drive vor.

### Entfernung

- **Wann:** PR #67 „Frequenzumrichter: SEO-Überarbeitung und kostenloses Alternativangebot“, gemergt am 10.12.2026 (Commit `f8c58e6`, Merge `1a22a4b`).
- **Begründung damals** (`docs/seo/frequenzumrichter.md`, Abschnitt 5): „Entfernt bis zum Nachweis“. TÜV Süd ohne eindeutigen Nachweis, „2 Jahre Garantie“ ohne bestätigte Bedingungen, Nachhaltigkeitsbonus ohne festgelegte und veröffentlichte Bedingungen.
- **Bewertung 17.12.2026 (Ludwig):** Die Entfernung von Nachweis und Bonus entsprach nicht der Produkt- und Marketingstrategie. Beides sind bewusst eingesetzte Differenzierungsmerkmale.

## 2. Freigaben der Geschäftsführung (Ludwig, 17.12.2026)

| Frage | Entscheidung |
|---|---|
| Welches Zertifikat? | **Nur der ElevonIQ-Nachhaltigkeitsnachweis (ENW).** Keine TÜV-Aussage. |
| Bonushöhe | **250 bis 500 €** (statt pauschal 250 €) |
| Bezugsgröße | **pro Gerät** |
| Empfänger | offen, im Einzelfall: Verwaltung, Eigentümer oder andere Kunden, auch eine Verwaltung, die ElevonIQ empfiehlt |
| Auszahlung | an den Empfänger übermittelt oder mit der Rechnung verrechnet |

Nicht wiederhergestellt, weil nicht Teil des Auftrags und weiterhin ohne Nachweis: „TÜV Süd-zertifizierter Prozess“, „2 Jahre Garantie“, „In 1 Woche“, „bis zu 50 % günstiger“, Kundenstimme.

## 3. Gegenüberstellung

| Element | Vor PR #67 | Bis heute | Neu (FREQ-001) |
|---|---|---|---|
| Bonus im Hero | in der H1, „250 €“ | – | eigener Hinweisblock unter dem Einleitungstext, über dem primären CTA: „250 bis 500 € Nachhaltigkeitsbonus je Gerät“, Link auf die Bedingungen. H1 bleibt suchmaschinenoptimiert. |
| Kennzahlenleiste | „250 € Nachhaltigkeitsbonus“ | „1 Upload“ | „250–500 € Nachhaltigkeitsbonus je Gerät“ |
| Nutzenversprechen | verstreut | Lösungswege | vier Karten: Verfügbarkeit, Wirtschaftlichkeit, Qualität und Vertrauen, Nachhaltigkeit |
| Nachweis | iframe, ohne Kennzeichnung als Muster, Bezug zu „TÜV Süd“ im selben Abschnitt | – | Bild des Musters (`nachhaltigkeitsnachweis-muster.jpg`), Link auf Vollansicht, Geltungsbereich ausdrücklich: „keine unabhängige Zertifizierung“ |
| Bonusbedingungen | „kann … berücksichtigt werden“ | – | Höhe, Voraussetzung, Empfänger, Auszahlung; „Höhe und Empfänger legen wir im Einzelfall fest.“ |
| FAQ | eine Frage zum Bonus | – | zwei Fragen (Bonus, Nachweis), auch im FAQPage-Schema |
| Meta-Description | „TÜV-geprüft, 2 Jahre Garantie …“ | Preis/Lieferzeit | Preis/Lieferzeit plus „250 bis 500 € Nachhaltigkeitsbonus je Gerät“; Title unverändert (rankt) |
| Nachweis-Seite | ENW-2026-001, 250,00 €, „Kunde“ | unverändert | als Muster gekennzeichnet, `noindex`, Empfänger offen, „[250 bis 500] €“ je Gerät, „ausgezahlt oder mit der zugehörigen Rechnung verrechnet“ |

Unverändert: Anfrageprozess, Formular und Pflichtfelder, Upload-Sicherheit (`api/upload.js`, Turnstile), Preise 0 € / 989 € / 249 €, Bestellungen bleiben deaktiviert, kostenlose Anfrage ist primärer CTA.

## 4. Marketingintegration

| Bereich | Umsetzung / Empfehlung |
|---|---|
| SEO | Title unverändert (rankt auf Preis/Lieferzeit). Meta-Description um den Bonus ergänzt; Suchbegriffe „Nachhaltigkeitsbonus“, „generalüberholt“ jetzt im Text. Nachweis-Seite `noindex`, nicht in der Sitemap. |
| GEO | Bonus und Nachweis als extrahierbare Fakten (Liste mit Höhe, Voraussetzung, Empfänger, Auszahlung) und als FAQPage-Schema. In den GEO-Fragenkatalog aufnehmen: „Gibt es einen Bonus für generalüberholte Frequenzumrichter?“ |
| SEA | Anzeigenzusatz „250–500 € Nachhaltigkeitsbonus je Gerät“ (Sitelink oder Callout auf `#nachhaltigkeit`). Nur zusammen mit der Bedingung „bei generalüberholtem Gerät über ElevonIQ“ verwenden. |
| Conversion-Optimierung | Bonus direkt über dem primären CTA; Nachweis als Vertrauenselement neben den Bedingungen; zusätzlicher CTA im Nutzen- und im Nachweis-Abschnitt. Keine neuen Pflichtfelder. |
| ESG-Kommunikation | Nachweis als Beleg für Eigentümerversammlung und Unterlagen. Keine CO₂- oder Einsparzahlen, solange keine belegte Berechnung vorliegt. |
| ELEVATOR HUB | Empfehlung: Nachweis je Anlage als Dokument im HUB ablegen (mit Sha klären). |
| Salesforce | Empfehlung: Felder „Nachhaltigkeitsbonus (Betrag)“, „Bonusempfänger“, „Nachweis-Nr. (ENW)“ und „Empfehlung durch Verwaltung“ an der Opportunity (mit Megan klären). Damit lassen sich Bonuskosten und Empfehlungsquote auswerten. |
| Vertriebsunterlagen | Musternachweis und Bonusbedingungen als Einseiter für Verwaltungen. |
| Erfolgsmessung | Vergleich `form_submit_kontakt` (`produkt=frequenzumrichter`) 28 Tage vor und nach Livegang im SEO Master Sheet; Bonusfälle und Empfehlungen über Salesforce. Ein eigenes Klick-Ereignis auf den Bonus-Link ist optional und nicht umgesetzt. |

### Angewendete Skills

offers (Bonus als konkreter Zusatz mit klaren Bedingungen, keine künstliche Verknappung, keine Garantieversprechen), marketing-psychology (Belohnung einer bereits sinnvollen Entscheidung, Nachweis als sozialer und dokumentarischer Beleg), cro (Platzierung über dem primären CTA, Vertrauenselement nahe am CTA, keine zusätzlichen Pflichtfelder), copywriting (konkrete Zahl, Bedingungen in Kundensprache, belegbare Aussagen), ai-seo (extrahierbare Fakten, FAQPage-Schema), seo-audit (Title und H1 unverändert, Meta ergänzt, Nachweis `noindex`), brand-review (keine TÜV- oder Garantieaussage ohne Nachweis, Geltungsbereich des Nachweises offen benannt), conversion-tracking (bestehendes Ereignis `form_submit_kontakt` bleibt Messgröße). ElevonIQ-Produktstrategie hat Vorrang vor generischen Skill-Empfehlungen.

## 5. Offene Punkte

1. **Bonus an empfehlende Verwaltungen:** rechtlich und steuerlich prüfen lassen, insbesondere Offenlegung gegenüber der Eigentümergemeinschaft, wenn eine Verwaltung für eine Empfehlung an ihre WEG einen Bonus erhält. Bis dahin steht die Möglichkeit nur allgemein auf der Seite.
2. AGB: Nachhaltigkeitsbonus aufnehmen (siehe `frequenzumrichter.md`, Abschnitt 7).
3. HUB-Ablage des Nachweises (Sha) und Salesforce-Felder (Megan).

## 6. Projektregel (ab 17.12.2026)

Bewusst entwickelte Marketinginstrumente, Zertifikate, Bonusprogramme, Preise, Garantien und Produktentscheidungen dürfen nicht ohne ausdrückliche Freigabe der Geschäftsführung entfernt oder verändert werden. ElevonIQ-Produktstrategie hat Vorrang vor generischen Skill-Empfehlungen. Fehlt ein Nachweis, wird Ludwig gefragt, statt das Element zu entfernen.
