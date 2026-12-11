# Bestellschalter Prüfbericht-Check

Stand: 11.12.2026 · Muster: Frequenzumrichter (PR #69, `docs/sicherheit/fu-bestellschalter.md`)

## Aktueller Zustand (Schalter aus)

- Die kostenlose Prüfbericht-Auswertung ist unverändert.
- „Angebot prüfen“ (148 €) und „Angebote einholen“ (249 €) bleiben mit Preisen sichtbar. In der Auswahl heißen sie „Anfrage … netto“; der Button lautet „Prüfbericht auswerten und unverbindlich anfragen“. Hinweis: zunächst ein Angebot, Kosten erst nach gesonderter Beauftragung.
- Bestellblock (Bestellen als, AGB, Widerrufsrecht, Widerrufsverzicht) ist ausgeblendet und deaktiviert, wird also nicht gesendet. Hinweis „Mit dem Absenden geben Sie keine Bestellung ab.“
- Server (`api/upload.js`, Queue `assessment-report`): Bei den Anliegen `angebot_pruefen` und `angebote_einholen` werden Bestellfelder entfernt, `anfrageart = "unverbindliche Anfrage"`, `verbindlicheBeauftragung = false` – auch bei manipulierten Anfragen. Die kostenlose Auswertung (`einordnen`) bleibt unverändert.

## Zwei Schalter

| Schalter | Ort | Aus (Standard) | An |
|---|---|---|---|
| `data-pb-orders` | `<form id="pruefbericht-form">` in `einzelleistungen/pruefbericht-check/index.html` | `"off"` | `"on"` |
| `PB_ORDERS_ENABLED` | Vercel Environment Variable (Production) | nicht gesetzt | `true` (genau dieser Wert) |

Verbindlich wird eine Anfrage nur, wenn beide an sind und vollständige Angaben vorliegen: kostenpflichtiges Anliegen, AGB, Widerrufsverzicht, „Bestellen als“ und bei Verbrauchern die Zustimmung zum sofortigen Leistungsbeginn.

## Vor dem Einschalten

Offene Punkte aus der IST-SOLL-Matrix der Bestellarchitektur: Button „zahlungspflichtig beauftragen“, Pflichtinformationen, Vertragsbestätigung (§ 312f BGB), Nachweis der Zustimmung (Zeitstempel, Textversion), Abgrenzung Eingangsbestätigung/Annahme; Backend (Sha) muss `verbindlicheBeauftragung` auswerten.

Zurückschalten: `PB_ORDERS_ENABLED` in Vercel entfernen und neu deployen; `data-pb-orders="off"` blendet die Bestellmöglichkeit zusätzlich aus.
