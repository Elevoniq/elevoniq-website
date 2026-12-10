# Bestellschalter Frequenzumrichter

Stand: 10.12.2026

## Strategie

- Kaufbereite Kunden sollen direkt über die Website beauftragen können, ohne Registrierung oder Pflicht-Weiterleitung in den ELEVATOR HUB.
- Langfristig gibt es beide Wege: direkte Beauftragung auf der Website **und** Beauftragung im ELEVATOR HUB. Der HUB fördert Kundenbindung und Folgeaufträge, ist aber keine zusätzliche Vertriebshürde.
- Die Deaktivierung verbindlicher Beauftragungen (Hotfix PR #68) ist vorübergehend, bis zur rechtlichen Freigabe.

## Aktueller Zustand (Schalter aus)

- Kostenlose Alternativangebotsanfrage ist der primäre CTA.
- Vor-Ort-Check (989 € netto) und vertiefte Angebotsprüfung (249 € netto pro Gerät) bleiben mit Preisen sichtbar; Kunden melden über „Anfrage …“ in der Auswahl oder die Buttons in den Preiskarten ausdrücklich Interesse an der konkreten Leistung an. Keine Bestellerklärung, keine Rechnungsdaten.
- Server: Bestellfelder werden entfernt, `userInfo.verbindlicheBeauftragung = false`, `anfrageart = "unverbindliche Anfrage"`.

## Zwei Schalter

| Schalter | Ort | Aus (Standard) | An |
|---|---|---|---|
| `data-fu-orders` | `<form id="frequenzumrichter-form">` in `einzelleistungen/frequenzumrichter/index.html` | `"off"` | `"on"` |
| `FU_ORDERS_ENABLED` | Vercel Environment Variable (Production) | nicht gesetzt | `true` (genau dieser Wert) |

Beide müssen auf „an“ stehen. Steht nur das HTML auf „an“, nimmt der Server die Bestellung trotzdem nur als unverbindliche Anfrage an. Steht nur der Server auf „an“, zeigt die Seite keine Bestellmöglichkeit.

Verbindlich wird eine Anfrage serverseitig nur, wenn zusätzlich alle Bestellangaben vorliegen: kostenpflichtige Leistung, `sf_beauftragung = ja`, AGB, Widerrufsverzicht, Vor- und Nachname, Auftraggeber, Rechnungsanschrift und beim Vor-Ort-Check der Anlagenstandort. Sonst gilt sie als unverbindlich (Bestellfelder werden entfernt).

## Bei Schalter an (erhaltene Funktion aus PR #67)

- Button „Kostenpflichtig beauftragen“; Bestellblock mit Auftraggeber (z. B. WEG, vertreten durch Verwaltung), Rechnungsanschrift, Anlagenstandort (nur Vor-Ort-Check), AGB, Widerrufsverzicht, ausdrückliche Bestätigung zum genannten Preis.
- Vor- und Nachname Pflicht, Firma nur bei Unternehmen; „Sie fragen an als“ wird Pflicht.
- Privatpersonen: Gesamtpreis inkl. 19 % USt. (1.176,91 € / 296,31 € pro Gerät) und zusätzliche Widerrufs-Checkbox.
- Kostenlose Anfrage bleibt unverändert möglich.

## Checkliste vor dem Einschalten

1. Rechtliche Freigabe: B2B-Hinweis im Preisblock („ausschließlich an Unternehmer“) an die Zielgruppe anpassen (WEGs, Privatpersonen); Einordnung von WEGs.
2. Pflichtinformationen nach Art. 246a EGBGB auf der Seite ergänzen (fehlen bisher).
3. Button-Beschriftung, Bestätigungstext, AGB, Widerrufsbelehrung und Auftragsbestätigung freigeben.
4. Statische Texte für „an“ prüfen: FAQ „Was kostet die Anfrage?“ und „Unterschied zwischen kostenloser Anfrage und Beauftragung“ samt FAQ-Schema; Hinweise mit `data-fu-when` werden automatisch umgeschaltet.
5. Backend (Sha): verbindliche Beauftragungen (`verbindlicheBeauftragung: true`) erkennen und als Auftrag verarbeiten; Auftragsbestätigung an den Kunden.
6. Upload-Weg funktionsfähig (aktuell 401 vom Backend, siehe Sha).
7. Schalter setzen: `FU_ORDERS_ENABLED=true` in Vercel (Production), `data-fu-orders="on"` per PR, deployen, Testbestellung mit Freigabe.

Zurückschalten: Sofort und zuverlässig wirkt nur der Server – `FU_ORDERS_ENABLED` in Vercel entfernen und neu deployen; danach ist keine Anfrage mehr verbindlich, auch keine manipulierte. `data-fu-orders="off"` blendet zusätzlich die Bestellmöglichkeit auf der Seite aus.
