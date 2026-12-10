# SEO-Arbeitspaket Frequenzumrichter

Stand: 10.12.2026 · Seite `/einzelleistungen/frequenzumrichter/` · Branch `feature/frequenzumrichter-seo`

## 1. Bestandsanalyse (vorher)

| Bereich | Befund |
|---|---|
| Title / Meta | „Defekter Frequenzumrichter Aufzug — Generalüberholt, TÜV-geprüft, 2 Jahre Garantie“; Meta mit „bis zu 50 % günstiger“, „Express-Angebot in unter 7 Tagen“ |
| H1 | „Ihr Aufzug steht? In 1 Woche zum Ersatzteil. Und dazu noch 250 € Nachhaltigkeitsbonus.“ (Suchbegriff „Frequenzumrichter“ fehlte in der H1) |
| Pauschale Versprechen | „In 1 Woche“, „Express-Angebot in 48 Std.“, „Bis zu 50 % günstiger / unter Neupreis“, „Neugeräte haben 6–8 Wochen Lieferzeit“, „Mit hoher Wahrscheinlichkeit liegt der Fehler am Frequenzumrichter“ |
| Kundenstimme | „Klaus Mueller, Hausverwaltung München“, ohne dokumentierte Freigabe |
| FAQ | „Prüfung und Angebot sind kostenlos“ widerspricht der kostenpflichtigen Angebotsprüfung (249 €) |
| Formular | Vorname, Nachname, Firma Pflicht; kein Telefon; Leistungsauswahl ohne Vorauswahl; Absende-Button „kostenlos & unverbindlich“ auch bei kostenpflichtiger Auswahl |
| Tracking | **keine Conversion**: Weiterleitung auf `/danke/` ohne `form_submit_kontakt` |
| Fehlertexte | Verweis auf support@ statt documents@ (Vorgabe 24.09.2026) |
| Nachhaltigkeitsnachweis | iframe mit fester Adresse `https://elevoniq.de/…` bei `X-Frame-Options: SAMEORIGIN`: auf `www.elevoniq.de` und Preview blockiert |
| Wissensartikel | `/wissen/frequenzumrichter/` ist nur Meta-Refresh mit Canonical auf die Leistungsseite (keine Kannibalisierung, kein eigener Inhalt); Podcast-Seite verlinkt die Weiterleitung |
| Strukturierte Daten | nur BreadcrumbList |

## 2. SEO-Analyse

Datenbasis: Search Console 08.09.–06.12.2026 aus dem Briefing (1.236 Impressionen, 24 Klicks, CTR 1,94 %, Ø Position 5,08). Keyword-Planner-Daten und eine Live-Recherche lagen nicht vor (Websuche in dieser Umgebung nicht freigeschaltet); Suchvolumen sind deshalb nicht angegeben.

| Suchanfrage | Position | Einschätzung | Umsetzung |
|---|---|---|---|
| frequenzumrichter aufzug / aufzug frequenzumrichter | 1,6–2,0 | stark, Begriff halten | Title beginnt mit „Frequenzumrichter Aufzug“, H1 „Frequenzumrichter am Aufzug defekt?“ |
| umrichter aufzug / aufzug umrichter / aufzugsumrichter | 1,6–2,7 | stark | „Umrichter“ bleibt im Text, Herstellernamen bleiben |
| frequenzumrichter aufzug preis | 8,1 | Seite beantwortete die Preisfrage nicht | Title „Preis & Lieferzeit prüfen“, neuer Abschnitt „Was kostet ein Frequenzumrichter für den Aufzug?“ (Faktoren, keine erfundenen Zahlen), FAQ |
| … kosten / reparatur / austausch / lieferzeit / defekt / generalüberholt / ersatzgerät | – | Suchintentionen aus dem Briefing | Abschnitte „Vier Wege“, „Kosten und Lieferzeit“, FAQ „Wie lange dauert die Lieferung?“, „Reparatur, Austauschgerät oder Neugerät“ |

CTR-Hebel bei Top-3-Positionen: Title und Meta sprechen jetzt das Problem (defekt, teures Angebot, Lieferzeit) und den kostenlosen Einstieg an. Wirkung nach 4–6 Wochen in der Search Console prüfen (Klicks, CTR, Position „preis“).

Erhalten: Canonical, Breadcrumb, Herstellerbegriffe (Danfoss, Yaskawa, Siemens, Vacon), Modellbeispiele (CIMR-G7A, FC302), interne Links. Neu: FAQPage-Schema aus den sichtbaren FAQ, 301 statt Meta-Refresh für `/wissen/frequenzumrichter/`.

## 3. Wettbewerbsanalyse

**Nicht durchgeführt:** Für eine belastbare Analyse sind Live-Recherchen nötig; Websuche ist in dieser Umgebung nicht freigeschaltet. Um keine erfundenen Ergebnisse zu liefern, hier die Prüfliste für eine manuelle oder spätere Analyse (je Anbieter: Aussage, Beleg, Quelle, Datum):

| Aspekt | Leitfrage |
|---|---|
| Express-Reparatur | Welche Reparaturzeiten werden genannt, mit welchen Bedingungen? |
| Austauschgeräte | Eigene Aufbereitung oder Handel? Welche Hersteller? |
| Lagerverfügbarkeit | Wird Bestand angezeigt oder nur behauptet? |
| Lieferzeit | Konkrete Zusagen oder „in der Regel“? |
| Garantie | Dauer, Bedingungen, Einbau durch wen? |
| Geräteidentifikation | Typenschild Pflicht? Alternativen (Angebot, Prüfbericht)? |
| Preis und Angebotsprozess | Preise online? Kostenloses Angebot? Formular oder Telefon? |

Positionierung auf der Seite: herstellerneutraler Ansprechpartner für Betreiber und Verwalter, der Alternativen vergleicht („ElevonIQ ist kein Ersatzteilshop“), nicht Teilehändler.

## 4. Konkrete Änderungen

- Title, Meta, OG nach Briefing; H1 „Frequenzumrichter am Aufzug defekt?“, Zusatz „Teures Angebot? Lange Lieferzeit?“, Einleitung nach Briefing, CTA „Kostenloses Alternativangebot anfragen“.
- Kennzahlenleiste ohne Versprechen (0 € Anfrage, 3 Wege, 1 Upload).
- Neue Abschnitte: Ausgangslage, „Vier Wege, die wir für Sie prüfen“, „Was Sie hochladen können“ (4 Quellen, Typenschild-Hinweis wörtlich, Sicherheitshinweis), Ablauf neu, „Was kostet ein Frequenzumrichter für den Aufzug?“.
- Entfernt: Pauschalversprechen (s. o.), Kundenstimme, Auswahlkarten (Funktion jetzt in Preisblock und Leistungsauswahl).
- Preisblock: Preise unverändert (0 €, 989 €, 249 €); „Express-Angebot“ → „Alternativangebot“, „Angebot gegenprüfen“ → „Vertiefte Angebotsprüfung“; Unterschied kostenlos/kostenpflichtig erklärt.
- Formular: nur E-Mail Pflicht (plus Bestellertyp, AGB, Widerrufsverzicht); Name/Firma optional; neu Telefon (optional) und „Aktueller Zustand“ (optional); Upload-Feld nennt Angebot, Prüfbericht, Störungsmeldung, Typenschildfoto; kostenlose Leistung vorausgewählt, Hinweis unter dem Button wechselt bei kostenpflichtiger Auswahl. Feldnamen und Optionswerte (API-Vertrag) unverändert.
- Tracking: `form_submit_kontakt` mit `produkt=frequenzumrichter` erst nach HTTP 2xx, dann `/danke/?produkt=frequenzumrichter` (eigener Danke-Text, ohne 24-Stunden-Zusage).
- Fehler: Servermeldung bei 400, Verweis auf documents@, neues Turnstile-Token auch nach Verbindungsfehler.
- FAQ überarbeitet (9 Fragen) + FAQPage-Schema; Widerspruch „alles kostenlos“ behoben.
- Nachhaltigkeitsnachweis-iframe mit relativem Pfad.
- Vorher-Nachher: Vorlage `docs/komponenten/vorlagen/frequenzumrichter-vorher-nachher.html` (nicht auf der Seite, keine Preise).
- `/wissen/frequenzumrichter/` → 301; Podcast-Link direkt auf die Leistungsseite.
- Nicht geändert: `api/upload.js`, `api/_turnstile.js`, `assets/js/turnstile.js`.

## 5. Leistungsversprechen

| Aussage | Status auf der Seite | Grundlage |
|---|---|---|
| TÜV Süd-zertifizierter Prozess | beibehalten, auf generalüberholte Austauschgeräte bezogen | Zertifikat liegt im Repository nicht vor → **Nachweis bestätigen** |
| 2 Jahre Garantie | nur noch im Abschnitt Aufbereitung | Garantiebedingungen/Partnervertrag **bestätigen** |
| Konkrete Lieferzeiten (1 Woche, 48 Std., 6–8 Wochen) | entfernt | kein Beleg |
| Einsparung „bis zu 50 %“ | entfernt; „kann Kosten senken“ | kein Beleg |
| Nachhaltigkeitsbonus 250 € | aus H1/Kennzahlen entfernt, bedingt im Abschnitt Aufbereitung und FAQ | Bedingungen **festlegen und veröffentlichen** |
| Vor-Ort-Check: Termin max. 5 Werktage, Ausbau inbegriffen | unverändert (Preis 989 €) | **bestätigen** |
| Kostenlos vs. 249 € | jetzt klar getrennt | Preis 249 € unverändert |
| Kundenstimme | entfernt | Einwilligung/Echtheit nicht dokumentiert |

## 6. Offene fachliche Freigabepunkte

1. **Preis der Angebotsprüfung:** hier 249 € netto pro Gerät, auf dem Prüfbericht-Check „Angebot prüfen: 148 €“ (249 € dort = „Angebote einholen“). Einheitliche Preislogik festlegen; nicht eigenmächtig geändert.
2. Nachweise für TÜV Süd-Zertifizierung, 2 Jahre Garantie, Vor-Ort-Termin in 5 Werktagen.
3. Bedingungen des Nachhaltigkeitsbonus.
4. Name/Firma optional auch bei kostenpflichtigen Leistungen (989 €, 249 €)? Für die Rechnung später nachfragen oder bei Auswahl einer kostenpflichtigen Leistung wieder Pflicht?
5. Praxisfall Mai 2026 für den Vorher-Nachher-Vergleich: Anonymisierung und Freigabe.
6. Kundenstimme: nur mit dokumentierter Einwilligung wieder aufnehmen.
7. Mit Sha: JPG/PNG für Typenschildfotos in der P0-Architektur (PR #64; Sha nennt dort „nur PDF“); Bereitstellung der Ergebnisse im ELEVATOR HUB; neue Felder `sf_telefon`, `sf_anlagenstatus` in `userInfo` (P0 sieht künftig max. 10 Textfelder vor).
8. Wettbewerbsanalyse mit Recherchezugang nachholen.
