# SMART FLAP – Individuelles Energiemodell V2

Stand: 06.12.2026 · Modell `ifeu-v2`, Version `2026-12-v2.1` (Runde 4: Cd-Varianten, Zugangsfrage, bundesweite Klimadaten; Runde 5: GWH-/Lufthansa-Referenzfälle, gebäudetypisches Szenario, Kundenergebnis) · Branch `feature/smart-flap-energiemodell-v2`

> Interne Dokumentation (nicht deployt, `.vercelignore`). **Status: nur Preview.** Auf elevoniq.de bleibt die objektbezogene Prognose deaktiviert, bis sie fachlich freigegeben ist.

## 1. Berechnungslogik

**Quelle:** ifeu, Aufzugsschachtbelüftung – Handlungsoptionen, 30.06.2021, S. 9.

Je Temperaturintervall (Außentemperatur Ta, Stunden h):

```
ΔT   = max(0, Ti − Ta)
A1   = Halte × 0,029 m²                       (Türspaltfläche, nur Aufzüge ≤ 1.000 kg)
A2   = max(0,10 m²; Schachtbreite × Schachttiefe × 0,025)   (§ 39 Abs. 3 MBO)
H    = Halte × Geschosshöhe                   (vereinfachte Modellhöhe nach ifeu, nicht vermessen)
V̇    = A2 · √( 9,81 · H · ΔT / (273,15 + Ta) / (1 + (A2/A1)²) )      [m³/s]
P    = V̇ · 1,23 · ΔT                          [kW]
Q    = Σ P · h                                [kWh Nutzwärme, offene Öffnung]
```

**Vorher/nachher je Schacht:** Q_nachher = (1 − s) · Q_offen + s · Q_geschlossen mit wirksamem Schließanteil s ∈ {80 %, 90 %, 95 %}. Q_geschlossen = Q mit Öffnungsfläche A2 × Restleckage (vorläufig 0 %, konfigurierbar). Vermeidbare Nutzwärme = Q_offen − Q_nachher.

**Flächenbegriffe (getrennt):** geometrische Fläche × freier Anteil = freier Querschnitt; freier Querschnitt × Durchflussbeiwert Cd = aerodynamisch wirksame Fläche A2,wirk. Im Quick Check ist A2 der freie Mindestquerschnitt nach MBO (freier Anteil 1,0). Ist eine aerodynamisch wirksame Fläche bekannt (`aerodynamicAreaM2`, z. B. Herstellerangabe), wird sie direkt verwendet; freier Anteil und Cd werden dann **nicht** zusätzlich angesetzt (kein doppelter Abzug, per Test abgesichert). Cd wirkt nur auf die Schachtöffnung; der Türspalt hat einen eigenen Beiwert (`dischargeCoefficients.doorGap`, 1,0), weil offen ist, ob 0,029 m² je Halt geometrisch oder effektiv gemeint sind.

**Modellvarianten Cd** (`config.energy.modelV2.dischargeVariants`): Konservativ 0,61 (scharfkantige Öffnung, CIBSE AM10; vgl. CIBSE Journal 05/2016, S. 40), Mittel 0,80 (Modellannahme zwischen scharfkantiger Öffnung und ifeu), ifeu-Referenz 1,00 (Formel ohne Beiwert). Die ifeu-Regressionstests laufen unverändert mit 1,00.

**Innentemperatur aus der optionalen Zugangsfrage** „Wo befinden sich die Zugänge zu Ihren Aufzügen?“ (`config.building.access`, keine Pflichtfrage): überwiegend unbeheiztes Treppenhaus → 12 °C (vorläufige Modellannahme); beheizte Flure und Lobby → Wert des Gebäudetyps (Wohnen 15 °C, Büro 17,5 °C, Hotel 20 °C, Klinik 22 °C …); nicht bekannt / gemischt oder keine Angabe → Spanne 12 °C bis Wert des Gebäudetyps.

**Kundenspanne** (`config.energy.modelV2.customerRange`, je Schacht): unten = Cd Konservativ, 80 % geschlossen, untere Temperatur; gebäudetypisch = Cd Mittel, 90 %, Temperatur aus der Zugangsangabe bzw. ohne Angabe gebäudetypisch (Wohnen/Sonstige: unbeheiztes Treppenhaus 12 °C; Büro, Hotel, Klinik, Handel: beheizte Flure mit Profiltemperatur; `profiles.*.typicalAccess`); oben = Cd Mittel, 95 %, obere Temperatur. Das gebäudetypische Szenario ist kein Mittelwert der Grenzen und wird ab einem Verhältnis oben/unten ≥ 1,5 (`wideRangeFactor`) zusätzlich in den Kacheln gezeigt. Die Spanne ist eine modellbasierte Orientierung, kein statistisches Konfidenzintervall; das steht so auch im Ergebnis und in der Übergabe. Die ifeu-Referenz geht nicht in die Kundenspanne ein und erscheint nur in der Szenariotabelle unter „Berechnungsgrundlagen und Details“ (Matrix Cd × Temperatur × Schließanteil). Begründung: Der EBZ-Vergleich zeigt, dass die ifeu-Referenz bei 15 °C für das Messobjekt deutlich zu hoch liegt, während Konservativ/Mittel mit 12–15 °C den gemessenen Bereich abdecken (`docs/smart-flap-validierung.md`). Die Spanne ist damit bewusst vorsichtig und wurde nicht auf eine Ziel-Amortisation eingestellt.

**Repräsentativer Aufzug (Runde 7):** Die individuelle Berechnung bezieht sich immer auf einen repräsentativen Aufzug (Tragfähigkeit und Haltestellen dieses Aufzugs). Die Anzahl der Aufzüge wird weiter abgefragt (Projektberatung, Qualifizierung). Haltestellen: Standard = Geschosse, optional korrigierbar (2–80; wirkt auf Türspaltfläche und Modellhöhe). Bei mehreren Aufzügen optional: „Sind Ihre Aufzüge in etwa baugleich und bedienen sie dieselben Geschosse?“ (Ja, weitgehend identisch / Nein, unterschiedlich / Nicht bekannt). Unterschiedlich oder unbekannt: nur das Ergebnis pro Aufzug. Weitgehend identisch: zusätzlich eine gekennzeichnete energetische Hochrechnung (Anzahl × Ergebnis pro Aufzug, getrennte Schächte angenommen) für Endenergie und Heizkosten, ohne Gesamtinvestition und ohne Gesamtamortisation. Investition, Betreuung und Amortisation immer je Anlage. Kennzahlen und Diagramme sind als „pro Aufzug“ bzw. „gesamte Immobilie“ gekennzeichnet. Bei mehreren Aufzügen: Hinweis „Ihre weiteren Aufzüge können zusätzliches Einsparpotenzial bieten. Gemeinsam ermitteln wir die Wirtschaftlichkeit für die gesamte Immobilie.“ und CTA „Jetzt Gesamtpotenzial kostenlos besprechen“. Die Übergabe enthält Anzahl, Baugleichheit, Haltestellen (mit Herkunft), Bezug und ggf. Hochrechnung. Keine Eingabemasken je Aufzug.

**Ergebnis-Dashboard (Runde 6, nur Darstellung, Berechnung unverändert):** Zusammenfassung der Immobilie; vier Kennzahlen (Energieeinsparpotenzial, Heizkostenersparnis, Investitionsannahme, orientierende Amortisation); CTA „Jetzt kostenlos Potenzial besprechen“ direkt danach und am Ende; Bandbreitendiagramm Energie (unteres/oberes Szenario, gebäudetypischer Punkt, Hinweis „keine statistische Wahrscheinlichkeit“); jährliche Wirtschaftlichkeit (Brutto-Heizkostenersparnis, Betreuung, Netto bzw. Fehlbetrag; Szenario umschaltbar); Amortisationsdiagramm (Jahr 0 = −Investition aller Anlagen, kumulierte Nettoeinsparung ohne Preissteigerung/Zins, schattierte Bandbreite, Nulllinie, Amortisationspunkte, 5/10/15/20 Jahre, Überschuss/Fehlbetrag); CO₂ nur numerisch bei Energieträger mit GEG-Faktor; zusätzliche Vorteile ohne Beträge. Umsetzung: `assets/js/smart-flap/charts.js` (eigenes SVG, ohne Bibliothek, < 12 KB), Diagramme mit `title`/`desc`, Umschalter mit `aria-pressed`, Neuzeichnen bei Größenänderung und bei geändertem Energiepreis. Vorhandene Klappe: kein Dashboard. Fernwärme/Wärmepumpe: keine Kosten- und Amortisationsdiagramme, Hinweis auf Bewertung im Gespräch.

**Kundenergebnis (Runde 5):** Im Vordergrund stehen Energieeinsparpotenzial (kWh), Heizkostenersparnis (€), orientierende Amortisation, Investitionsannahme und das kostenlose Beratungsgespräch. Technische Parameter (Cd, Schließanteile, Temperaturen), die Szenariotabelle, die Referenzfälle und die allgemeinen Rechenbeispiele stehen nur unter „Berechnungsgrundlagen und Details“. Mehrere Aufzüge: Investition (Anzahl × 6.490 €) und Betreuung (Anzahl × 399 €/Jahr) aller Anlagen gegen die Gesamteinsparung; Kachel „ab 19.470 € netto für 3 Anlagen (je ab 6.490 €)“. Vorhandene verschließbare Klappe: keine Abschätzung, Hinweis auf Prüfung von Funktion und Steuerung; bei „unbekannt“ oder ohne Angabe ein Hinweis, dass die Einsparung dann deutlich geringer ausfällt. Unwirtschaftliche Szenarien: keine negativen Jahre; Anzeige „ab ca. X Jahren“, „mehr als 30 Jahre“ oder „unter diesen Annahmen nicht wirtschaftlich“.

**Wirtschaftlichkeit (je Anlage):** Endenergie = Nutzwärme / Heizungsnutzungsgrad (85 %, konventionell) · Brutto = Endenergie × Energiepreis (0,16 €/kWh, änderbar) · Netto = Brutto − 399 €/Jahr (vorläufig) − 0 € Wartungseinsparung · Amortisation = 6.490 € / Netto; bei Netto ≤ 0 keine Amortisation. Machbarkeitsstudie 1.499 € separat ausgewiesen, bei Beauftragung anrechenbar.

**Eingaben → Parameter** (keine neuen Pflichtfelder): Gebäudetyp → Geschosshöhe, Innentemperatur · Geschosse → Halte (Annahme: Halte = Geschosse) und H · Tragfähigkeit (sonst 630 kg) → Schachtmaß → A2; ≤ 1.000 kg → A1 · Aufzüge → Anzahl Schächte (jeder Schacht einzeln, summiert) · PLZ → PLZ-Leitregion → DWD-Station · Zugänge (optional) → Innentemperatur · Energieträger → Heizsystem/Nutzungsgrad · vorhandene verschließbare Entrauchung = „Ja“ → keine erneute Einsparung.

**Keine Abschätzung (zurück zur allgemeinen Ansicht mit Hinweis):** Tragfähigkeit > 1.000 kg (Türspalt nicht validiert), Geschosse unbekannt, verschließbare Entrauchung vorhanden. **Fernwärme und Wärmepumpe/Strom:** nur vermeidbare Nutzwärme, keine Euro-/Amortisationsangabe ohne Nutzungsgrad bzw. Arbeitszahl.

**Mehrere Aufzüge:** Energie und Heizkosten für alle Schächte summiert; Amortisation je Anlage; gemeinsame Schächte und Projektkosten ausdrücklich „individuell“.

**Code:** `assets/js/smart-flap/energy.js` (`heatLossKWh`, `modelV2`, `resolveClimate`, `modelActiveForHost`), `quick-check.js` (Wirtschaftlichkeit, Ansicht, Übergabe), Parameter in `config.js` (`energy.modelV2`, `energy.modelParameters`, `climate`).

## 2. Freigabesteuerung

`config.energy.modelReleased = false`. Aktiv nur auf Hosts `*.vercel.app` (Preview), `localhost`, `127.0.0.1`. Auf `elevoniq.de` keine Prognose (Test: `tests/smart-flap-model-v2.test.mjs`, E2E mit Produktions-Hostname). Freischalten nach fachlicher Freigabe: `modelReleased: true`.

## 3. Testresultate

**Verbindliche ifeu-Regressionstests** (A2 = 0,10 m², Geschosshöhe 3 m, 0,029 m² je Halt, 1,23 kJ/(m³·K), EU-Referenzheizperiode):

| Fall | Soll | Ist |
|---|---:|---:|
| Wohnen, 4 Halte, 15 °C | 10.310,70 kWh | 10.310,70 kWh |
| Büro, 4 Halte, 17,5 °C | 13.938,44 kWh | 13.938,44 kWh |
| Krankenhaus, 4 Halte, 22 °C | 21.519,20 kWh | 21.519,20 kWh |
| Bürohochhaus, 33 Halte, 17,5 °C | 52.571,68 kWh | 52.571,68 kWh |

Weitere Tests: Formel von Hand nachgerechnet, ΔT ≥ 0, Monotonie, Konstanten nur aus config, Gebäudeeingaben wirken, A1/A2/H aus Spezifikation, Szenarien, Restleckage, Nutzungsgrad, Fernwärme/Wärmepumpe, keine Extrapolation > 1.000 kg, Klimazuordnung inkl. Ersatz, Freigabe nur Preview, Wirtschaftlichkeit, Netto ≤ 0, mehrere Schächte, Übergabe [C], DWD-Parser (Schaltjahr 8.784 h, Fehlwerte, Lücken, verlustfreie Intervalle, ZIP). Runde 4 zusätzlich (`tests/smart-flap-model-variants.test.mjs`): Cd-Varianten, ifeu-Regression mit Cd 1,00, Flächenbegriffe ohne doppelten Abzug, Zugangsfrage und Temperaturspanne, Kundenspanne aus Konfiguration, Übergabe, Prüfsumme und Rundlauf der Quelldatei, 95 Leitregionen und Auswahlkriterien, 22-°C-Grenze, Gegenprobe Tempelhof, regionale Plausibilität, Build-Bibliothek; E2E: Nachladen nur in der Preview und erst beim Start, EU-Ersatz bei nicht ladbarer Datei. Runde 5 (`tests/smart-flap-reference-cases.test.mjs`): GWH-Heizperiode (Frankfurt, zwei Stationen vollständig), GWH-Werte Kap. 4.4 inkl. Rundungsdifferenz BGR 26, vermiedene Anteile 82–92 %, Befund „ifeu mit Schachttemperatur > Faktor 2 über der Messung“, Rechentool 2005, Lufthansa ±10 %, Kundenspanne gegen BGR 6/26 und EBZ, gebäudetypisches Szenario, mehrere Aufzüge, vorhandene Klappe, unwirtschaftliche Fälle, Kennzeichnung, Hero ohne Überstand; E2E: gebäudetypische Werte und Gesamtinvestition in den Kacheln, kein Überstand bei 1.000 und 1.280 px. Runde 6 (`tests/smart-flap-dashboard.test.mjs`, E2E „Dashboard: …“): Achsen, Amortisationskurve, Übereinstimmung der Amortisationspunkte mit compute(), Einbindung ohne Bibliothek, Reihenfolge/CTA/Details, CO₂-Regel, Vorteile ohne Beträge, Übergabe; im Browser Szenario-, Zeitraum- und Energiepreis-Wechsel, unwirtschaftlicher Fall, Fernwärme, vorhandene Klappe, 360 px. Runde 7: repräsentativer Aufzug, Haltestellen-Korrektur, Baugleichheit, Hochrechnung, Hinweis/CTA, Übergabe (Unit und E2E). Gesamt: `npm test` 242/242, `npm run test:e2e` 85/85 (die 197 Unit- und 76 Browser-Tests aus Runde 3 sind enthalten).

**Beispielergebnisse der Preview** (vorläufig; bundesweite Klimadaten Mittel 2015–2025; 0,16 €/kWh):

| Beispiel (630 kg, Erdgas, Zugänge ohne Angabe, sofern nicht genannt) | Endenergieeinsparung | gebäudetypisch | Heizkostenersparnis | Amortisation (gebäudetypisch) | Investition |
|---|---:|---:|---:|---|---:|
| Wohnen, 4 Geschosse, Berlin 12685 | 3.890 kWh – 9.190 kWh | 5.330 kWh | 622 € – 1.470 € | ca. 6,1 – 29,1 Jahre (14,3) | ab 6.490 € |
| Wohnen, 6 Geschosse, Berlin 12685 | 5.070 kWh – 12.420 kWh | 7.210 kWh | 812 € – 1.988 € | ca. 4,1 – 15,7 Jahre (8,6) | ab 6.490 € |
| Wohnen, 6 Geschosse, Berlin, unbeheiztes Treppenhaus | 5.070 kWh – 7.610 kWh | (Spanne schmal, nicht gezeigt) | 812 € – 1.217 € | ca. 7,9 – 15,7 Jahre | ab 6.490 € |
| Wohnen, 6 Geschosse, Berlin, 3 Aufzüge | 15.220 kWh – 37.270 kWh | 21.620 kWh | 2.436 € – 5.963 € | ca. 4,1 – 15,7 Jahre (8,6) | ab 19.470 € |
| Wohnen, 10 Geschosse, Frankfurt 60437, 1.000 kg (GWH-ähnlich) | 5.690 kWh – 14.950 kWh | 8.250 kWh | 910 € – 2.391 € | ca. 3,3 – 12,7 Jahre (7,0) | ab 6.490 € |
| Büro, 6 Geschosse, München 80331 | 6.160 kWh – 20.620 kWh | 19.530 kWh | 986 € – 3.299 € | ca. 2,2 – 11,0 Jahre (2,4) | ab 6.490 € |
| Hotel, 8 Geschosse, Köln 50667 | 5.290 kWh – 28.000 kWh | 26.530 kWh | 847 € – 4.480 € | ca. 1,6 – 14,5 Jahre (1,7) | ab 6.490 € |
| Krankenhaus, 5 Geschosse, Freiburg 79106 | 4.890 kWh – 28.870 kWh | 27.350 kWh | 783 € – 4.619 € | ca. 1,5 – 16,9 Jahre (1,6) | ab 6.490 € |

Bei Nichtwohngebäuden liegt das gebäudetypische Szenario nahe der oberen Grenze, weil dort beheizte Zugänge typisch sind. Diese Annahme stützt sich auf einen einzigen Referenzfall (Lufthansa Technik, 4 Tage im April 2011) und sollte vor einer Freigabe mit weiteren Nichtwohngebäuden geprüft werden.

## 4. Klimadaten

| Datensatz | Quelle | Vollständigkeit | Verwendung |
|---|---|---|---|
| `eu813` | Verordnung (EU) Nr. 813/2013, Anhang III, Tabelle 5 („durchschnittlich“), −10 … +15 °C – https://eur-lex.europa.eu/eli/reg/2013/813 | 4.910 h (Heizperiode) | Referenz, Ersatz außerhalb Berlins (gekennzeichnet) |
| `dwd-00433-2024` | DWD CDC, `stundenwerte_TU_00433_19510101_20251231_hist.zip`, Berlin-Tempelhof, TT_TU, UTC | 8.780 / 8.784 h, 4 h fehlen (23.04.2024 07–10 UTC), alle Werte QN 3 | nur EBZ-Vergleich (Einzeljahr) |
| `dwd-00433-2015-2025` | dieselbe Datei, Jahre 2015–2025, mittleres Jahr (Stunden je 0,1-K-Intervall ÷ 11) | 96.058 / 96.432 h, 374 h fehlen | Vergleichsrechnungen und Tests (bis v2: Berliner PLZ) |
| `dwd-de-<Station>` (88 Stationen) | DWD CDC, Original-ZIP-Dateien `stundenwerte_TU_<id>_…_20251231_hist.zip`, Jahre 2015–2025, mittleres Jahr in 1-K-Intervallen | je Station ≤ 2 % fehlend und ≤ 876 h je Jahr | alle PLZ in der Preview (PLZ-Leitregion → Station) |

Abruf am 06.12.2026 im Browser direkt von opendata.dwd.de; Prüfsummen (Σh, Σt·h, Σt²·h) gegen die Rohdaten abgeglichen; Rohdaten verlustfrei als 0,1-K-Intervalle in `assets/data/climate/*.json` (inkl. Lückenliste), auf der Website nur Intervalle < 25 °C (16 KB, identische Ergebnisse, per Test geprüft). Fehlende Stunden werden nicht aufgefüllt. Neu erzeugen: `node scripts/dwd/build-climate.mjs --station 00433 --year 2024` bzw. `--from 2015 --to 2025`.

### 4.1 Bundesweite Klimadaten (Runde 4)

**Ziel:** regionale Temperaturhäufigkeiten für jede deutsche PLZ, ohne große Wetterdateien bei jedem Seitenaufruf.

- **Zuordnung:** PLZ-Leitregion (erste zwei Ziffern, 95 Regionen; 05, 11, 43, 62 sind nicht vergeben) → nächstgelegene geeignete DWD-Station zum näherungsweisen Regionsmittelpunkt. Kriterien: historische Stundenwerte bis 31.12.2025, Beginn spätestens 01.01.2015, Stationshöhe ≤ 800 m (Ausschluss von Bergstationen wie der Wasserkuppe), insgesamt ≤ 2 % fehlende Stunden und ≤ 876 h in jedem Jahr. Verworfen u. a.: Fulda-Horas (01526, 17.751 h fehlend), Mallersdorf-Pfaffenberg (03147, 16.256 h). Ergebnis: 88 Stationen, Entfernung zum Regionsmittelpunkt 0,5–28,5 km (größte: 84 Landshut → Elsendorf-Horneck).
- **Bezugszeitraum:** mittleres Jahr 2015–2025 (Stunden je Intervall ÷ 11). Fehlende Stunden werden nicht aufgefüllt; Fehlstunden je Station und Jahr sind in der Quelldatei dokumentiert.
- **Verdichtung:** 1-K-Intervalle [k, k+1) unter 22 °C mit stundengewichteter Mitteltemperatur. Abweichung gegenüber der verlustfreien 0,1-K-Rechnung bei Tempelhof < 0,1 % (−0,07 % bei 12 °C, per Test geprüft). Intervalle ab 22 °C entfallen, weil dort für alle Modell-Innentemperaturen ΔT = 0 ist (per Test geprüft).
- **Ersatz:** Ohne Zuordnung (ungültige PLZ) oder wenn die Datei nicht geladen werden kann, rechnet das Modell mit der EU-Referenzheizperiode und kennzeichnet das im Ergebnis und in der Übergabe.
- **Auslieferung:** `assets/js/smart-flap/climate-dwd-de.js` (55 KB, gzip 19 KB) wird **nur** bei aktiver Abschätzung (Preview) und erst beim Start des Quick Checks nachgeladen, nie auf elevoniq.de. Die bisher statisch eingebundene `climate-dwd.js` (16 KB) ist von der Seite entfernt.
- **Herkunft und Prüfung:** Extraktion am 06.12.2026 im eingebauten Browser direkt aus den DWD-ZIP-Dateien (die Sandbox hat keinen Zugriff auf opendata.dwd.de); Übertragung in vier Teilen mit Prüfsummen; Quelldatei `assets/data/climate/de/dwd-de-2015-2025.txt` mit `meta.json` (Prüfsumme 637401444, Auswahlregeln, verworfene Stationen, Lizenzhinweis DWD/GeoNutzV).
- **Neu erzeugen:** `node scripts/dwd/build-climate-de.mjs` (aus der Quelldatei, prüft die Prüfsumme) bzw. `--zips <Ordner> --stations TU_Stundenwerte_Beschreibung_Stationen.txt` (vollständig aus DWD-Rohdaten, gleiche Auswahlregeln).
- **Grenzen:** Der Regionsmittelpunkt ist eine Näherung; große Regionen (z. B. 50 Köln-West → Nörvenich, 12,6 km) bilden städtische Wärmeinseln nicht ab. Höhenunterschiede innerhalb einer Region werden nicht korrigiert. Eine Zuordnung auf fünfstellige PLZ oder Testreferenzjahre (TRY) wäre der nächste Schritt.

**Vollständigkeit Berlin-Tempelhof 2015–2025:**

| Jahr | vorhanden / Soll | fehlend | Mittel | Heizgradstunden < 15 °C |
|---|---:|---:|---:|---:|
| 2015 | 8.692 / 8.760 | 68 | 11,3 °C | 46.889 Kh |
| 2016 | 8.784 / 8.784 | 0 | 10,8 °C | 52.954 Kh |
| 2017 | 8.760 / 8.760 | 0 | 10,7 °C | 50.541 Kh |
| 2018 | 8.626 / 8.760 | 134 | 11,6 °C | 50.173 Kh |
| 2019 | 8.724 / 8.760 | 36 | 11,8 °C | 45.798 Kh |
| 2020 | 8.784 / 8.784 | 0 | 11,7 °C | 44.413 Kh |
| 2021 | 8.760 / 8.760 | 0 | 10,5 °C | 54.248 Kh |
| 2022 | 8.634 / 8.760 | 126 | 11,5 °C | 47.110 Kh |
| 2023 | 8.755 / 8.760 | 5 | 11,6 °C | 46.300 Kh |
| 2024 | 8.780 / 8.784 | 4 | 12,3 °C | 42.315 Kh |
| 2025 | 8.759 / 8.760 | 1 | 11,1 °C | 48.325 Kh |

Lücken 2018 und 2022 liegen im Sommer (Juni bzw. Aug./Sep.) und sind für den Wärmeverlust kaum relevant.

**Berliner Stationen 2024 (gleiche Gebäudeparameter):** Die Adresse des EBZ-Objekts ist nicht bekannt; eine „nächstgelegene“ Station kann daher nicht bestimmt werden. Verfügbar mit Daten bis 2025: Tempelhof 00433 (zentral, 4 h fehlen), Dahlem 00403 (Südwest, 2 h), Berlin Brandenburg 00427 (Südost, 25 h), Buch 00400 (Nord, 73 h am 05.–08.04.). Marzahn 00420 liefert für 2024 keine Werte; Tegel 00430 und Alexanderplatz 00399 sind eingestellt.

| Station 2024 | 5 Halte, 12 °C | 5 Halte, 15 °C | 6 Halte, 12 °C | 6 Halte, 15 °C | Heizgradstunden < 15 °C |
|---|---:|---:|---:|---:|---:|
| Tempelhof 00433 | 5.805 ✓ | 9.803 | 6.697 ✓ | 11.310 | 42.315 |
| Dahlem 00403 | 6.183 ✓ | 10.380 | 7.133 ✓ | 11.976 | 44.600 |
| Berlin Brandenburg 00427 | 6.460 ✓ | 10.670 | 7.454 ✓ | 12.311 | 45.122 |
| Buch 00400 (73 h fehlen) | 6.369 ✓ | 10.641 | 7.348 ✓ | 12.277 | 45.496 |

Die Stationen am Stadtrand liegen 6–9 % über Tempelhof (städtische Wärmeinsel). (Browser-Rechnung direkt auf den DWD-Rohdaten; ✓ = im EBZ-Bereich.)

## 5. Vergleich EBZ-Studie (12.09.2025) unter regionalen Bedingungen

Objekt: Berliner Mehrfamilienhaus, 5 Etagen zzgl. Keller, Schachtöffnung 0,10 m², Wärmeverlustpotenzial 2024 **5.398 – 8.247 kWh**. Verglichen wird der Nutzwärmeverlust bei offener Öffnung. Unbekannt: Halte (5 oder 6), Geschosshöhe, Temperatur im Schachtumfeld, Türspaltflächen, wirksame Öffnungsfläche, Station und Methodik der EBZ-Auswertung.

**Identische Gebäudeparameter (6 Halte, 2,90 m, 0,029 m²/Halt, 0,10 m², ifeu ohne Korrektur):**

| Innentemperatur | EU-Referenz | Berlin 2024 | Berlin Ø 2015–2025 |
|---|---:|---:|---:|
| 12 °C | 9.168 | 6.697 ✓ | 8.126 ✓ |
| 15 °C (Modellwert Wohnen) | 14.212 | 11.310 | 13.264 |
| 18 °C | 20.287 | 17.473 | 19.968 |

Vollständige Variantentabelle (Halte 5/6, Geschosshöhe 2,75/2,90/3,00 m, 15/18/20 °C): `node scripts/model/ebz-vergleich.mjs`.

**Mehrjähriger Klimavergleich (Tempelhof, Browser-Rechnung je Jahr):**

| Jahr | 5 Halte, 12 °C | 5 Halte, 15 °C | 6 Halte, 12 °C | 6 Halte, 15 °C |
|---|---:|---:|---:|---:|
| 2015 | 6.298 | 10.748 | 7.266 | 12.400 |
| 2016 | 8.200 | 13.031 | 9.461 | 15.034 |
| 2017 | 7.624 | 12.257 | 8.796 | 14.141 |
| 2018 | 8.248 | 12.712 | 9.516 | 14.666 |
| 2019 | 6.252 | 10.586 | 7.213 | 12.214 |
| 2020 | 5.643 | 9.929 | 6.511 | 11.456 |
| 2021 | 8.706 | 13.580 | 10.045 | 15.668 |
| 2022 | 6.895 | 11.251 | 7.955 | 12.980 |
| 2023 | 6.597 | 10.927 | 7.611 | 12.607 |
| **2024** | **5.805** | **9.803** | **6.697** | **11.310** |
| 2025 | 7.203 | 11.643 | 8.311 | 13.433 |
| Ø 2015–2025 (mittleres Jahr) | | 11.497 | 8.126 | 13.264 |

2024 ist das wärmste Jahr der Reihe (12,3 °C, 42.315 Kh) mit den geringsten Verlusten; das Mittel 2015–2025 liegt rund 17 % darüber, 2021 rund 39 % darüber. Ein Einzeljahr ist für eine Potenzialabschätzung nicht repräsentativ.

**Befund:** Auch mit regionalen Klimadaten liegt das ifeu-Grundmodell mit dem Modellwert 15 °C über dem EBZ-Bereich: Berlin 2024 9.803–11.310 kWh, also 19–37 % über dem oberen Wert. Gegenüber dem EU-Referenzklima (12.319–14.212 kWh) verringert sich die Abweichung deutlich. In den EBZ-Bereich führen jeweils einzeln: 12 °C Innentemperatur, eine wirksame Öffnung ≤ 60 %, ein Durchflussbeiwert 0,61–0,65 an der Öffnung oder eine wirksame Auftriebshöhe von etwa der Hälfte (siehe Sensitivität). Welche Ursache zutrifft, lässt sich ohne die EBZ-Objektdaten nicht entscheiden; das Modell wurde nicht angepasst.

## 6. Sensitivitätsanalyse

Vollständig in `docs/smart-flap-sensitivitaet.md` (erzeugt mit `node scripts/model/sensitivitaet.mjs`). Grundfall wie EBZ-Objekt, Werte je Schacht und Jahr, Nutzwärmeverlust bei offener Öffnung:

| Parameter (übrige Werte Grundfall) | Spanne Berlin Ø 2015–2025 | Wirkung |
|---|---|---|
| Innentemperatur 12 → 20 °C | 8.126 – 25.360 kWh | stärkster Einfluss (Verlust ∝ ΔT^1,5) |
| Türspalt 0,015 → 0,029 m²/Halt | 10.234 – 13.264 kWh | mittel (Reihenschaltung mit der Öffnung) |
| wirksame Öffnung 50 → 100 % | 7.352 – 13.264 kWh | stark |
| Cd Öffnung/Türspalt 0,61/0,61 → 1/1 | 8.091 – 13.264 kWh | stark, physikalisch begründet |
| wirksame Höhe Faktor 0,5 → 1,0 | 9.379 – 13.264 kWh | mittel (Verlust ∝ √H) |
| Schließanteil 80 → 98 %, Restleckage 0 → 20 % | vermeidbar 8.180 – 12.999 kWh | mittel |

**Unterscheidung der Energiegrößen (Grundfall, Berlin Ø 2015–2025):** Nutzwärmeverlust offen 13.264 kWh → vermeidbare Nutzwärme 10.612 / 11.938 / 12.601 kWh (80 / 90 / 95 %) → Endenergieeinsparung 12.484 / 14.045 / 14.825 kWh (÷ 85 %). Die Endenergie ist größer als die vermeidbare Nutzwärme, weil Erzeugungs- und Verteilverluste mit eingespart werden.

## 7. Durchflussbeiwerte (Modellvarianten, aktiv seit v2.1)

Die CIBSE-Quelle (CIBSE Journal 05/2016, S. 40) bestätigt 0,61 als üblichen Referenzwert für scharfkantige kreisförmige Öffnungen. Die Varianten 0,61 / 0,80 / 1,00 bleiben; eine allgemeingültige Validierung für Aufzugsschachtöffnungen wird nicht behauptet.

- Die ifeu-Näherung rechnet mit **Flächen ohne Durchflussbeiwert** (Cd = 1). Reale Öffnungen haben wegen Strahleinschnürung und Reibung einen kleineren wirksamen Querschnitt; scharfkantige Öffnungen Cd ≈ 0,6–0,65 (CIBSE AM10: 0,61; ASHRAE Fundamentals: 0,65).
- **Rauchabzugsklappen:** Der aerodynamisch wirksame Querschnitt (Cv · A) wird nach EN 12101-2 produktbezogen angegeben. Liegt er vor, wird er als `aerodynamicAreaM2` direkt verwendet, ohne weiteren Cd.
- **Türspalte:** Offen, ob 0,029 m² je Halt geometrisch oder effektiv sind. Deshalb wirkt der Cd der Varianten nur auf die Öffnung; der Türspalt-Beiwert bleibt separat (1,0).

**Umsetzung:** `config.energy.modelV2.dischargeVariants` (0,61 / 0,80 / 1,00) und `customerRange`. Da A2/A1 in die Formel eingeht, wirkt Cd nicht linear (Cd 0,61 → rund 66 % des Verlusts beim EBZ-Objekt).

## 8. Abweichungen erklärt

1. **Klima:** Das EU-Referenzklima enthält nur die Heizperiode −10 … +15 °C mit mehr sehr kalten Stunden. Unter 15 °C ist die Wärmemenge fast gleich wie im Berliner Mittel (48.796 bzw. 48.097 Kh), der Verlust wegen der ΔT^1,5-Abhängigkeit aber höher (14.212 bzw. 13.264 kWh). Für höhere Innentemperaturen kehrt sich das um, weil die Stunden zwischen 15 °C und Ti in der EU-Tabelle fehlen.
2. **Einzeljahr 2024:** wärmstes Jahr der Reihe, 15 % weniger Verlust als das Mittel. Eine EBZ-Auswertung für 2024 liegt deshalb systematisch niedrig.
3. **Innentemperatur:** größte Unsicherheit. Maßgeblich ist die Lufttemperatur im Schacht bzw. Treppenhaus, nicht die Wohnraumtemperatur; 12–15 °C sind für unbeheizte Treppenhäuser plausibel, aber unbelegt.
4. **Strömungswiderstände:** Die ifeu-Näherung rechnet ohne Durchflussbeiwert. Sind die Flächen geometrisch gemeint, sinkt der Volumenstrom mit Cd = 0,61–0,65 auf beiden Öffnungen um 35–39 % (Berlin Ø: 13.264 → 8.091–8.622 kWh).
5. **Wirksame Höhe:** Bei über die Höhe verteilten Türspalten liegt die neutrale Ebene im Schacht, die wirksame Auftriebshöhe ist kleiner als Halte × Geschosshöhe.
6. **Halte:** „5 Etagen zzgl. Keller“ kann 5 oder 6 Halte bedeuten (−13 % bei 5 Halten).

## 9. Validierung (Runden 4 und 5)

Vollständig in `docs/smart-flap-validierung.md` (erzeugt mit `node scripts/model/validierung.mjs`; Referenzwerte in `scripts/model/referenzfaelle.mjs`):

- **EBZ 2025** (Berlin-Marzahn): ifeu bei 15 °C +66 % über der Mitte des EBZ-Potenzials; Konservativ/Mittel mit 12–15 °C im gemessenen Bereich.
- **GWH/EBZ 2023** (Frankfurt, Kap. 4.4–4.6), auf Schachtebene: BGR 6 8.636 kWh ohne Klappe, BGR 4 mit Klappe 693 kWh, vermieden 7.943 kWh; BGR 26 5.280 / 976 / 4.306 kWh; Heizperiode 01.10.2022–30.04.2023. Nachgerechnet mit DWD-Stundenwerten derselben Heizperiode (`assets/data/climate/reference/gwh-heizperiode-2022-23.json`): Mit der gemessenen Schachttemperatur 19,3 °C liegt die ifeu-Formel um den Faktor 2,1–3,3 über der Messung, mit rund 12 °C in der gemessenen Größenordnung. Die Modell-„Innentemperatur“ ist damit eine wirksame Antriebsgröße. Das Rechentool von 2005 (Kap. 4.5) liegt ebenfalls deutlich über der Messung. Vermiedene Anteile 82–92 % stützen die Schließszenarien in der Größenordnung, belegen aber keine Schließzeiten.
- **Lufthansa Technik Hamburg** (Kap. 4.6, Büro, beheiztes Treppenhaus 22 °C): ifeu-Formel mit Cd 0,80–1,00 innerhalb ±10 % der gemessenen 3,67 kW.
- **B.A.S.E.**: Original-Excel-Dateien (Berlin Walter-Schreiber-Platz Einzelaufzug und 2er-Gruppe, Reinbek) werden separat übergeben und als theoretische Vergleichsrechner ausgewertet.

## 10. Offene Validierungspunkte

1. **B.A.S.E.-Rechner** auswerten, sobald die Dateien vorliegen (theoretische Vergleichsrechner).
2. **Temperaturen an den Schachttüren** und Schachttemperaturen in weiteren Objekten messen; die Modelltemperatur ist eine wirksame Größe (GWH-Befund).
3. **Nichtwohngebäude**: weitere Messungen; das gebäudetypische Szenario stützt sich bisher auf einen Referenzfall (Lufthansa).
4. **Durchflussbeiwert** für Jalousie- und Rauchabzugsklappen und Natur der ifeu-Türspaltfläche (geometrisch/effektiv) fachlich festlegen.
5. **Aerodynamisch wirksame Fläche** der verbauten Klappentypen beim Hersteller anfragen.
6. **Wirksame Auftriebshöhe**, **Restleckage** geschlossener Klappen, **Halte = Geschosse**.
7. **Klimazuordnung** verfeinern (fünfstellige PLZ, Höhenkorrektur oder DWD-Testreferenzjahre).
8. **Türspaltfläche > 1.000 kg**, Heizungsnutzungsgrad 85 %, Fernwärme/Wärmepumpe.
9. **Betreuung 399 €** kaufmännisch bestätigen (F-13).
10. **Fachliche Freigabe** der objektbezogenen Prognose, erst dann `modelReleased: true`.
