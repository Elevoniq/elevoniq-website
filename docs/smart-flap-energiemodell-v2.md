# SMART FLAP – Individuelles Energiemodell V2

Stand: 06.12.2026 · Modell `ifeu-v2`, Version `2026-12-v2` · Branch `feature/smart-flap-energiemodell-v2`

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

**Wirtschaftlichkeit (je Anlage):** Endenergie = Nutzwärme / Heizungsnutzungsgrad (85 %, konventionell) · Brutto = Endenergie × Energiepreis (0,16 €/kWh, änderbar) · Netto = Brutto − 399 €/Jahr (vorläufig) − 0 € Wartungseinsparung · Amortisation = 6.490 € / Netto; bei Netto ≤ 0 keine Amortisation. Machbarkeitsstudie 1.499 € separat ausgewiesen, bei Beauftragung anrechenbar.

**Eingaben → Parameter** (keine neuen Pflichtfelder): Gebäudetyp → Geschosshöhe, Innentemperatur · Geschosse → Halte (Annahme: Halte = Geschosse) und H · Tragfähigkeit (sonst 630 kg) → Schachtmaß → A2; ≤ 1.000 kg → A1 · Aufzüge → Anzahl Schächte (jeder Schacht einzeln, summiert) · PLZ → Klimadatensatz · Energieträger → Heizsystem/Nutzungsgrad · vorhandene verschließbare Entrauchung = „Ja“ → keine erneute Einsparung.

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

Weitere Tests: Formel von Hand nachgerechnet, ΔT ≥ 0, Monotonie, Konstanten nur aus config, Gebäudeeingaben wirken, A1/A2/H aus Spezifikation, Szenarien, Restleckage, Nutzungsgrad, Fernwärme/Wärmepumpe, keine Extrapolation > 1.000 kg, Klimazuordnung inkl. Ersatz, Freigabe nur Preview, Wirtschaftlichkeit, Netto ≤ 0, mehrere Schächte, Übergabe [C], DWD-Parser (Schaltjahr 8.784 h, Fehlwerte, Lücken, verlustfreie Intervalle, ZIP). Gesamt: `npm test` 196/196, `npm run test:e2e` 76/76.

**Beispielergebnisse der Preview** (vorläufig, EU-Referenzklima, d. h. PLZ außerhalb Berlins; Schließanteil 80–95 %, ifeu-Grundfall ohne Durchflussbeiwerte):

| Beispiel (1 Aufzug, 630 kg, Erdgas, EU-Referenz) | Verlust offen (Nutzwärme) | Endenergieeinsparung | Heizkostenersparnis | Amortisation |
|---|---:|---:|---:|---|
| Wohnen, 4 Geschosse | 10.140 kWh | 9.540 kWh – 11.330 kWh | 1.527 € – 1.813 € | ca. 4,6 Jahre – 5,8 Jahre |
| Wohnen, 6 Geschosse | 14.210 kWh | 13.380 kWh – 15.880 kWh | 2.140 € – 2.542 € | ca. 3,0 Jahre – 3,7 Jahre |
| Wohnen, 10 Geschosse | 20.010 kWh | 18.830 kWh – 22.360 kWh | 3.013 € – 3.578 € | ca. 2,0 Jahre – 2,5 Jahre |
| Büro, 6 Geschosse | 21.110 kWh | 19.870 kWh – 23.590 kWh | 3.178 € – 3.774 € | ca. 1,9 Jahre – 2,3 Jahre |
| Hotel, 8 Geschosse | 31.870 kWh | 30.000 kWh – 35.620 kWh | 4.799 € – 5.699 € | ca. 1,2 Jahre – 1,5 Jahre |
| Krankenhaus, 5 Geschosse | 30.190 kWh | 28.420 kWh – 33.750 kWh | 4.547 € – 5.400 € | ca. 1,3 Jahre – 1,6 Jahre |
| Handel, 3 Geschosse | 15.010 kWh | 14.120 kWh – 16.770 kWh | 2.260 € – 2.683 € | ca. 2,8 Jahre – 3,5 Jahre |

## 4. Klimadaten

| Datensatz | Quelle | Vollständigkeit | Verwendung |
|---|---|---|---|
| `eu813` | Verordnung (EU) Nr. 813/2013, Anhang III, Tabelle 5 („durchschnittlich“), −10 … +15 °C – https://eur-lex.europa.eu/eli/reg/2013/813 | 4.910 h (Heizperiode) | Referenz, Ersatz außerhalb Berlins (gekennzeichnet) |
| `dwd-00433-2024` | DWD CDC, `stundenwerte_TU_00433_19510101_20251231_hist.zip`, Berlin-Tempelhof, TT_TU, UTC | 8.780 / 8.784 h, 4 h fehlen (23.04.2024 07–10 UTC), alle Werte QN 3 | nur EBZ-Vergleich (Einzeljahr) |
| `dwd-00433-2015-2025` | dieselbe Datei, Jahre 2015–2025, mittleres Jahr (Stunden je 0,1-K-Intervall ÷ 11) | 96.058 / 96.432 h, 374 h fehlen | Berliner PLZ (10115–14199) in der Preview |

Abruf am 06.12.2026 im Browser direkt von opendata.dwd.de; Prüfsummen (Σh, Σt·h, Σt²·h) gegen die Rohdaten abgeglichen; Rohdaten verlustfrei als 0,1-K-Intervalle in `assets/data/climate/*.json` (inkl. Lückenliste), auf der Website nur Intervalle < 25 °C (16 KB, identische Ergebnisse, per Test geprüft). Fehlende Stunden werden nicht aufgefüllt. Neu erzeugen: `node scripts/dwd/build-climate.mjs --station 00433 --year 2024` bzw. `--from 2015 --to 2025`.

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

## 7. Durchflussbeiwerte (vorbereitet, nicht aktiviert)

Hinweis: In dieser Umgebung ist keine Websuche verfügbar; die folgenden Angaben stammen aus der Fachliteratur, wie ich sie kenne, und müssen vor einer Übernahme anhand der Originalquellen geprüft werden.

- Die ifeu-Näherung rechnet mit **geometrischen Flächen ohne Durchflussbeiwert** (entspricht Cd = 1). Reale Öffnungen haben wegen Strahleinschnürung und Reibung einen kleineren wirksamen Querschnitt.
- **Scharfkantige Öffnungen:** Cd ≈ 0,6–0,65. Gebräuchliche Werte: 0,61 (Blende, z. B. CIBSE AM10 „Natural ventilation in non-domestic buildings“), 0,65 (ASHRAE Handbook – Fundamentals, Kapitel Lüftung und Infiltration, für große Öffnungen).
- **Rauchabzugsöffnungen:** Für geprüfte Klappen/Geräte wird der aerodynamisch wirksame Querschnitt (Cv · A) nach EN 12101-2 produktbezogen angegeben; Gitter, Lamellen und Wetterschutz verringern den wirksamen Querschnitt zusätzlich.
- **Türspalte:** Leckagen werden oft mit einem Potenzansatz (Exponent n ≈ 0,5–0,7) oder einer effektiven Leckagefläche beschrieben. Entscheidend ist, ob die ifeu-Türspaltfläche von 0,029 m² **geometrisch oder bereits effektiv** gemeint ist. Ist sie effektiv, darf auf A1 kein weiterer Beiwert angewendet werden.

**Umsetzung:** `config.energy.modelParameters.dischargeCoefficients = { opening: 1, doorGap: 1 }`, dazu getrennt `effectiveOpeningShare` und `stackHeightFactor`, alle standardmäßig 1,0 (ifeu-Referenz unverändert, per Test abgesichert). Richtwerte 0,61 und 0,65 sind hinterlegt, aber nicht aktiv.

**Einordnung:** Mit Cd = 0,61 nur an der Öffnung (Türspalt effektiv) ergibt sich für Berlin 2024 7.509 kWh (im EBZ-Bereich), im Mittel 2015–2025 8.807 kWh (knapp darüber). Das ist ein physikalisch begründeter Wert und keine Anpassung an das Ergebnis. Die Übereinstimmung ist aber noch kein Nachweis, solange die EBZ-Objektdaten fehlen.

## 8. Abweichungen erklärt

1. **Klima:** Das EU-Referenzklima enthält nur die Heizperiode −10 … +15 °C mit mehr sehr kalten Stunden. Unter 15 °C ist die Wärmemenge fast gleich wie im Berliner Mittel (48.796 bzw. 48.097 Kh), der Verlust wegen der ΔT^1,5-Abhängigkeit aber höher (14.212 bzw. 13.264 kWh). Für höhere Innentemperaturen kehrt sich das um, weil die Stunden zwischen 15 °C und Ti in der EU-Tabelle fehlen.
2. **Einzeljahr 2024:** wärmstes Jahr der Reihe, 15 % weniger Verlust als das Mittel. Eine EBZ-Auswertung für 2024 liegt deshalb systematisch niedrig.
3. **Innentemperatur:** größte Unsicherheit. Maßgeblich ist die Lufttemperatur im Schacht bzw. Treppenhaus, nicht die Wohnraumtemperatur; 12–15 °C sind für unbeheizte Treppenhäuser plausibel, aber unbelegt.
4. **Strömungswiderstände:** Die ifeu-Näherung rechnet ohne Durchflussbeiwert. Sind die Flächen geometrisch gemeint, sinkt der Volumenstrom mit Cd = 0,61–0,65 auf beiden Öffnungen um 35–39 % (Berlin Ø: 13.264 → 8.091–8.622 kWh).
5. **Wirksame Höhe:** Bei über die Höhe verteilten Türspalten liegt die neutrale Ebene im Schacht, die wirksame Auftriebshöhe ist kleiner als Halte × Geschosshöhe.
6. **Halte:** „5 Etagen zzgl. Keller“ kann 5 oder 6 Halte bedeuten (−13 % bei 5 Halten).

## 9. Offene Validierungspunkte

1. **EBZ-Objektdaten** beschaffen: Adresse bzw. Station, Halte, Geschosshöhe, gemessene Schacht-/Treppenhaustemperaturen, Art und freier Querschnitt der Öffnung, Methode der Potenzialermittlung.
2. **Durchflussbeiwert** fachlich festlegen und klären, ob die ifeu-Türspaltfläche geometrisch oder effektiv ist; Originalquellen (ifeu, ASHRAE, CIBSE, EN 12101-2) prüfen.
3. **Modell-Innentemperaturen** je Gebäudetyp anhand von Messungen bestätigen (Wohnen 15 °C ist der stärkste Hebel).
4. **Wirksame Auftriebshöhe** (neutrale Ebene, Schachtkopf/-grube) modellieren oder begründet festlegen.
5. **Klimaprofile:** bundesweite Zuordnung PLZ → Station und DWD-Testreferenzjahre; bis dahin außerhalb Berlins EU-Ersatz (gekennzeichnet).
6. **Türspaltfläche > 1.000 kg**, Heizungsnutzungsgrad 85 %, Fernwärme/Wärmepumpe, Restleckage, Öffnungszeiten.
7. **Halte = Geschosse** (Keller, Tiefgarage, Durchlader) und gemeinsame Schächte.
8. **Betreuung 399 €** kaufmännisch bestätigen (F-13).
9. **Fachliche Freigabe** der objektbezogenen Prognose, erst dann `modelReleased: true`.
