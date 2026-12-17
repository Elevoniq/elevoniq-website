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

## 3. Wettbewerbsanalyse und Positionierung

Grundlage: Wettbewerbsrecherche von ElevonIQ (Rückmeldung 10.12.2026). Eine eigene Live-Recherche war hier nicht möglich (keine Websuche).

- Anbieter wie **FLP** und **RDS** bieten bereits schnelle Reparaturen, Generalüberholungen und Austauschgeräte an. Schnelligkeit und Generalüberholung allein differenzieren deshalb nicht.
- **Differenzierung ElevonIQ:** unabhängiger Vergleich aus Betreibersicht nach Gesamtpreis, Lieferzeit, Leistungsumfang, technischer Eignung sowie Vertrags- und Zahlungsbedingungen.
- Lieferzeiten und Garantien anderer Anbieter werden **nicht** als eigene Leistungsversprechen übernommen. Wettbewerber werden auf der Seite nicht genannt.

Offene Prüfliste für eine Vertiefung (je Anbieter: Aussage, Beleg, Quelle, Datum): Express-Reparatur, Austauschgeräte, Lagerverfügbarkeit, Lieferzeit, Garantie, Geräteidentifikation, Preis und Angebotsprozess.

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
- Kostenlose Anfrage vs. kostenpflichtige Beauftragung: Button „Kostenlos anfragen“ bzw. „Kostenpflichtig beauftragen“; bei 989 €/249 € werden Vorname, Nachname, Auftraggeber (`sf_auftraggeber`, z. B. „WEG Musterstraße 1, vertreten durch Verwaltung …“), Rechnungsanschrift (Vor-Ort-Check zusätzlich Anlagenstandort) Pflicht, die Firma nur bei Unternehmern; die Beauftragung muss ausdrücklich bestätigt werden (`sf_beauftragung`). Bei kostenloser Anfrage bleiben Name und Firma optional, der Bestellblock wird nicht gesendet.
- Preise: Nettopreise unverändert; wählt jemand „Verbraucher“, zeigen Leistungsauswahl, Hinweis und Bestätigungstext den Gesamtpreis inkl. 19 % USt. (989 € → 1.176,91 €, 249 € → 296,31 € pro Gerät).
- Unterlagen: Angebot und Prüfbericht als „Bevorzugt“, Typenschildfoto und Modellbezeichnung als „Alternativ“; JPG/PNG unverändert erlaubt.
- Vergleichskriterien aus Betreibersicht (Gesamtpreis, Lieferzeit, Leistungsumfang, technische Eignung, Vertrags- und Zahlungsbedingungen).
- Generalüberholung: Ablauf neutral beschrieben; TÜV-Hinweis, „2 Jahre Garantie“, Nachhaltigkeitsbonus und eingebetteter Nachhaltigkeitsnachweis (zeigt 250 € Bonus) entfernt; Vor-Ort-Check „Termin nach Verfügbarkeit“ statt „max. 5 Werktage“.
- Vorher-Nachher: Vorlage `docs/komponenten/vorlagen/frequenzumrichter-vorher-nachher.html` für den Angebotsvergleich vom 21.05.2026, nur Platzhalter, keine Beträge; nicht auf der Seite.
- `/wissen/frequenzumrichter/` → 301; Podcast-Link direkt auf die Leistungsseite.
- Nicht geändert: `api/upload.js`, `api/_turnstile.js`, `assets/js/turnstile.js`.

## 5. Leistungsversprechen

| Aussage | Status auf der Seite | Voraussetzung für Wiederaufnahme |
|---|---|---|
| TÜV Süd-zertifizierter Prozess | entfernt | eindeutiger Nachweis und korrekte Zuordnung zum Leistungserbringer |
| 2 Jahre Garantie | entfernt; „Garantie laut Angebot“ als Vergleichskriterium | bestätigte Garantiebedingungen |
| Lieferzeiten (1 Woche, 48 Std., 6–8 Wochen) | entfernt | – |
| Einsparung „bis zu 50 %“ | entfernt | belegter, freigegebener Praxisfall |
| Nachhaltigkeitsbonus 250 € | nicht mehr beworben (Hero, Kennzahlen, Preisblock, FAQ, Nachweis-iframe); **seit FREQ-001 wieder aufgenommen** als 250 bis 500 € je Gerät mit ElevonIQ-Nachweis (`freq-001.md`) | festgelegte und veröffentlichte Bedingungen (17.12.2026 freigegeben) |
| Vor-Ort-Check in max. 5 Werktagen | ersetzt durch „Termin nach Verfügbarkeit“ | bestätigte Verfügbarkeit |
| Ausbau beim Vor-Ort-Check inbegriffen | unverändert | bestätigen |
| Preise 0 € / 989 € / 249 € | unverändert | – |
| Kundenstimme | entfernt | dokumentierte Einwilligung |

## 6. Entscheidungen (10.12.2026)

- Primäre Zielgruppe B2B; WEGs und private Aufzugseigentümer werden nicht ausgeschlossen.
- Kostenlose Anfrage bleibt zentraler Einstieg; Name und Firma optional.
- Kostenpflichtige Folgebeauftragungen künftig bevorzugt im ELEVATOR HUB; bis Sha die Funktion bestätigt, bleiben die Beauftragungen auf der Seite bestehen.
- Keine weiteren unbelegten Garantie-, Zertifizierungs- oder Lieferzeitversprechen.
- Vorher-Nachher bleibt bis zur Freigabe des Praxisfalls unveröffentlicht.
- Keyword-Planner-Auswertung wird separat ergänzt.

## 7. Rechtliche Prüfpunkte (produktübergreifend)

| Punkt | Befund | Seiten |
|---|---|---|
| B2B-Hinweis vs. Verbraucherauswahl | Preisblock: „richtet sich ausschließlich an Unternehmer … Nutzung durch Verbraucher ist ausgeschlossen“; Formular bietet „Verbraucher (privat)“ an. Widerspricht der Entscheidung, WEGs und Private nicht auszuschließen | B2B-Hinweis: 13 Seiten (u. a. Frequenzumrichter, Prüfbericht-Check, Angebotsprüfung, Vertragscheck, Modernisierung, Zustandsbericht, Laufende Betreuung); Verbraucherauswahl: Frequenzumrichter, Prüfbericht-Check, Angebotsprüfung, Vertragscheck |
| WEG als Auftraggeber | Einordnung als Unternehmer oder Verbraucher klären; Auftraggeber jetzt separat erfasst (`sf_auftraggeber`) | alle Beauftragungsformulare |
| Preisangaben | Verbraucher: Gesamtpreis inkl. USt. (auf der Frequenzumrichter-Seite im Formular umgesetzt; Preisblock zeigt weiterhin netto) | alle Seiten mit Preisen |
| Button-Beschriftung | „Kostenpflichtig beauftragen“ bei Beauftragung, „Kostenlos anfragen“ sonst; produktübergreifend vereinheitlichen | alle Beauftragungsformulare |
| Pflichtinformationen Art. 246a EGBGB | vorhanden auf Prüfbericht-Check und Angebotsprüfung, **fehlen auf der Frequenzumrichter-Seite** | Frequenzumrichter, ggf. weitere |
| Widerrufsrecht / Widerrufsverzicht | „widerrufsverzicht“ ist auch bei der kostenlosen Anfrage und bei Unternehmern Pflicht; Verbraucher-Checkbox `sf_widerruf` zusätzlich | Frequenzumrichter, Prüfbericht-Check, Angebotsprüfung, Vertragscheck |
| AGB | Geltung für Verbraucher und WEGs, Bezug zu Garantie und Nachhaltigkeitsbonus | AGB |

Diese Punkte sind nicht umgesetzt, sondern für die rechtliche Abnahme dokumentiert.

## 8. Offene fachliche Freigabepunkte

1. **Keyword-Planner-Auswertung** fehlt noch (Suchvolumen für Preis, Kosten, Reparatur, Austausch, Lieferzeit, defekt, generalüberholt, Ersatzgerät). Danach Title/Meta und Abschnitt „Kosten und Lieferzeit“ nachschärfen.
2. **Preis der Angebotsprüfung:** hier 249 € netto pro Gerät, auf dem Prüfbericht-Check „Angebot prüfen: 148 €“ (249 € dort = „Angebote einholen“). Einheitliche Preislogik festlegen; nicht geändert.
3. Nachweise TÜV Süd, Garantiebedingungen, Verfügbarkeit Vor-Ort-Check, „Ausbau inbegriffen“.
4. ~~Bedingungen des Nachhaltigkeitsbonus.~~ Erledigt mit FREQ-001 (17.12.2026): 250 bis 500 € je Gerät, Empfänger im Einzelfall, Nachweis wieder eingebunden; siehe `freq-001.md`.
5. Praxisfall 21.05.2026: anonymisierte Beträge und Inhalte nach ausdrücklicher Freigabe; Bilder gemäß `docs/komponenten/vorher-nachher.md`.
6. Kundenstimme nur mit dokumentierter Einwilligung.
7. Mit Sha (PR #64): JPG/PNG für Typenschildfotos (P0 sieht „nur PDF“ vor); Felder `sf_telefon`, `sf_anlagenstatus`, `sf_auftraggeber`, `sf_rechnungsanschrift`, `sf_anlagenstandort`, `sf_beauftragung` in `userInfo` (P0 sieht max. 10 Textfelder vor); Bereitstellung der Ergebnisse im ELEVATOR HUB; Kennzeichnung kostenpflichtiger Beauftragungen im Backend.
8. Rechtliche Abnahme gemäß Abschnitt 7.
9. ELEVATOR HUB: Bestätigung durch Sha, ob und wann kostenpflichtige Folgebeauftragungen dort möglich sind; danach Beauftragung auf der Seite auf den HUB umstellen.
