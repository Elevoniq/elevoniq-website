# Zentrale Preisreferenz (PREIS-001)

Stand 19.12.2026. Freigabe PR 1: Ludwig von Busse, 19.12.2026.

`data/preise.json` ist die zentrale Preisreferenz von ELEVONIQ. Kaufmännische Basis ist der Nettopreis. Kurzfristig ist die Datei im Website-Repository führend, langfristig Salesforce (Entscheidung D6). Die Datei wird nicht öffentlich ausgeliefert (`.vercelignore`).

PR 1 ändert keine Seite: Alle Preise sind unverändert aus dem veröffentlichten Bestand übernommen. Die Tests in `tests/preise.test.mjs` prüfen bei jedem Lauf, ob Datei und Seiten übereinstimmen.

## Felder je Position

| Feld | Bedeutung |
|---|---|
| `id` | Preis-ID `EIQ-<PRODUKT>-<LEISTUNG>`; dauerhaft stabil, nie umbenannt, nie wiederverwendet |
| `produkt`, `leistung`, `stufe` | Produktfamilie, Leistung, Stufe 0 Einstieg · 1 Festpreis · 2 Projekt/Erfolg · 3 laufend |
| `preisart` | `kostenlos`, `festpreis`, `ab_preis`, `individuell` (individuelles Angebot), `erfolgsabhaengig`, `zuschlag` |
| `netto_cent` | Nettopreis in Cent; `null` bei individuellem Angebot und Erfolgshonorar |
| `erfolgshonorar_prozent`, `bezugsgroesse` | nur bei Erfolgshonorar |
| `waehrung`, `ust_prozent` | `EUR`, 19 |
| `einheit` | Abrechnungseinheit, z. B. „je Aufzug und Monat“ |
| `verguetung`, `intervall` | `einmalig`, `wiederkehrend` oder `erfolgsabhaengig`; bei wiederkehrend das Intervall |
| `mindestlaufzeit_monate`, `kuendigung` | Vertragskonditionen, nur wo veröffentlicht |
| `preisbuch` | `STANDARD`; Enterprise-Preisbücher werden individuell geführt und nicht veröffentlicht |
| `gueltig_ab`, `gueltig_bis` | Gültigkeit |
| `abschluss` | `anfrage`, `upload`, `online_registrierung`, `bestellung` |
| `freigabe` | Status (`entwurf`, `freigegeben`, `anpassung_entschieden`, `zurueckgezogen`), Datum, Grundlage |
| `salesforce` | vorbereitete Zuordnung: Product Code = Preis-ID, Produktfamilie, Preisbuch; Salesforce-IDs folgen (Mekan) |
| `seiten` | Seiten, auf denen der Preis steht |

Bruttopreise werden nie gespeichert, sondern berechnet: `scripts/preise.mjs` → `bruttoCent(netto_cent, ust_prozent)`, ganzzahlig in Cent, kaufmännisch gerundet.

## Was die automatische Prüfung abdeckt

1. Preis-IDs eindeutig, im festen Schema und dauerhaft vorhanden (die Liste vergebener IDs darf nur wachsen).
2. Pflichtfelder gesetzt, Werte aus den erlaubten Listen, Netto bei Fest-, Ab- und Zuschlagspreisen, kein gespeichertes Brutto.
3. Jeder Preis steht auf jeder zugeordneten Seite.
4. Jeder Betrag auf einer Produktseite steht in der Datei, entweder als Preis oder unter `weitere_betraege` mit Grund (Praxisbeispiele, Bonus, Rechnersummen). Ein neuer Preis ohne Eintrag lässt den Test fehlschlagen.
5. Bereits angezeigte Bruttopreise stimmen mit der Berechnung überein.
6. Bekannte Abweichungen sind dokumentiert; ist eine korrigiert, meldet der Test, dass der Eintrag zu entfernen ist.

## Bekannte Abweichung

Angebotsprüfung Plus: Die Seite zeigt „237,81 € inkl. 19 % MwSt.“, richtig sind 236,81 € (199 € × 1,19). Korrektur als eigener PR zur Freigabe.

## Preis ändern

Nur nach Freigabe der Geschäftsführung, als eigener PR: Eintrag in `data/preise.json` und die Seiten gemeinsam ändern, `freigabe` und `gueltig_ab` setzen. Die Tests zeigen jede Seite, die noch den alten Betrag trägt.
