# Hotfix: Frequenzumrichter nur unverbindliche Anfragen

Stand: 10.12.2026 · Branch `hotfix/fu-unverbindliche-anfrage` · Basis: `main` mit PR #67

## Anlass

PR #67 hat auf `/einzelleistungen/frequenzumrichter/` eine verbindliche kostenpflichtige Beauftragung (989 € / 249 €) mit Rechnungsdaten und Bestellerklärung eingeführt. Bis zur rechtlichen und technischen Freigabe sind über die Website nur unverbindliche Anfragen möglich. Verbindliche Folgebeauftragungen sollen künftig bevorzugt im ELEVATOR HUB erfolgen.

## Änderungen

**Seite (`einzelleistungen/frequenzumrichter/index.html`)**
- Bestellblock entfernt (Auftraggeber, Rechnungsanschrift, Anlagenstandort, Bestellerklärung).
- AGB-Zustimmung und Widerrufsverzicht entfernt: sie sind Bestellerklärungen und passen nicht zu einer unverbindlichen Anfrage. Hinweis „Mit dem Absenden geben Sie keine Bestellung ab.“ mit Link zu den Datenschutzhinweisen.
- Pflicht nur noch E-Mail und Anliegen; Name und Firma immer optional.
- Auswahl „Ihr Anliegen“: Alternativangebot (kostenlos, vorausgewählt), „Anfrage Vor-Ort-Check: 989 € netto“, „Anfrage vertiefte Angebotsprüfung: 249 € netto“. Optionswerte unverändert.
- Button „Kostenlos anfragen“ bzw. „Unverbindlich anfragen“; Hinweis „Unverbindliche Anfrage, keine Beauftragung … Mit dem Absenden entstehen keine Kosten.“
- „Sie fragen an als“ optional, nur für die Preisangabe: Unternehmen oder Verwaltung (netto zzgl. MwSt.) bzw. Privatperson (Gesamtpreis inkl. 19 % USt.: 1.176,91 € / 296,31 € pro Gerät).
- Preisblock: Leistungen und Preise unverändert, Zusatz „Derzeit auf Anfrage“; FAQ entsprechend angepasst.
- SEO-, Design- und Inhaltsänderungen aus PR #67 unverändert.

**Server (`api/upload.js`, nur Queue `other-documents` = Frequenzumrichter)**
- Felder, die eine Bestellung oder Bestellerklärung darstellen könnten (`beauftrag`, `bestell`, `widerruf`, `agb`, `rechnungsanschrift`, `auftraggeber`, `anlagenstandort`), werden aus `userInfo` entfernt – auch bei manipulierten Anfragen.
- `userInfo` erhält immer `anfrageart: "unverbindliche Anfrage"` und `verbindlicheBeauftragung: false`.
- Andere Queues (Prüfbericht-Check, Angebotsprüfung) unverändert.
- Keine Änderung an Origin-Prüfung, Rate-Limit, Turnstile, Dateiprüfung, `x-upload-email`.

**Abstimmung mit Sha / Backend:** Das Backend und die Bearbeitung im HUB sollen Anfragen aus `other-documents` mit `verbindlicheBeauftragung: false` nicht als Auftrag behandeln; `leistung: vor-ort-check | angebot-gegenpruefen` ist nur das Anliegen. PR #64 ändert andere Stellen in `api/upload.js` und muss ohnehin auf `main` (PR #65/#66) aktualisiert werden; diese Ergänzung ist dabei zu übernehmen.

## Verbraucherrechtliche Freigabepunkte

| # | Punkt | Seite(n) |
|---|---|---|
| 1 | Preisblock: „richtet sich ausschließlich an Unternehmer … Nutzung durch Verbraucher ausgeschlossen“ vs. Anfrage als Privatperson und Entscheidung, WEGs und Private nicht auszuschließen | Frequenzumrichter |
| 2 | Einordnung von WEGs (Unternehmer oder Verbraucher) | alle Formulare |
| 3 | Gesamtpreise inkl. USt. für Verbraucher: im Formular umgesetzt, Preisblock zeigt netto | Frequenzumrichter |
| 4 | Bei späterer Wiederaufnahme verbindlicher Beauftragung: Pflichtinformationen Art. 246a EGBGB, Button „zahlungspflichtig bestellen“, Widerrufsbelehrung, Bestätigung | Frequenzumrichter |

## Vergleichbare Widersprüche auf anderen Leistungsseiten (nur dokumentiert)

| Seite | Befund |
|---|---|
| Prüfbericht-Check | Upload-Formular mit kostenpflichtigen Optionen („Angebot prüfen: 148 €“, „Angebote einholen: 249 €“), Pflicht-AGB und Widerrufsverzicht; Button lautet unabhängig von der Auswahl „Prüfbericht kostenlos auswerten“. B2B-Hinweis „ausschließlich an Unternehmer“ und zugleich Option „Verbraucher“. |
| Angebotsprüfung | B2B-Hinweis und Option „Verbraucher“; Pflicht-AGB und Widerrufsverzicht bei kostenfreier Ersteinschätzung. Bruttopreis falsch: „Angebotsprüfung Plus (237,81 € inkl. 19 % MwSt.)“ – 199 € × 1,19 = **236,81 €**. Positiv: vertiefte Prüfung wird „direkt aus dem ELEVATOR HUB heraus beauftragt – nicht im Einstiegsformular“ (Zielmuster). |
| Vertragscheck (main) | B2B-Hinweis, Option „Verbraucher“, Pflicht-Widerrufsverzicht bei kostenlosem Check (Formular bereitet nur eine E-Mail vor). |
| Preis Angebotsprüfung | drei unterschiedliche Preise: 199 € (Angebotsprüfung), 148 € (Prüfbericht-Check), 249 € (Frequenzumrichter). |
| Modernisierung, Zustandsbericht, All-Inclusive, Betriebskontrolle, SMART FLAP | B2B-Hinweis „ausschließlich an Unternehmer“; Kontaktformulare ohne Verbraucherauswahl, Buttons „Anfrage senden“/„Beratung anfragen“ (Anfragen, keine Bestellung). |
| Gefährdungsbeurteilung | „ab 649 €“, Button „Auftrag anfragen“, kein B2B-Hinweis gefunden; Formulierung „Auftrag“ prüfen. |

Empfehlung: einheitliches Muster für alle Leistungsseiten – Website = kostenlose bzw. unverbindliche Anfrage, verbindliche Beauftragung im ELEVATOR HUB mit vollständigen Pflichtinformationen.
