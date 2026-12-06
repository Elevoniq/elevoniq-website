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

Weitere Tests: Formel von Hand nachgerechnet, ΔT ≥ 0, Monotonie, Konstanten nur aus config, Gebäudeeingaben wirken, A1/A2/H aus Spezifikation, Szenarien, Restleckage, Nutzungsgrad, Fernwärme/Wärmepumpe, keine Extrapolation > 1.000 kg, Klimazuordnung inkl. Ersatz, Freigabe nur Preview, Wirtschaftlichkeit, Netto ≤ 0, mehrere Schächte, Übergabe [C], DWD-Parser (Schaltjahr 8.784 h, Fehlwerte, Lücken, verlustfreie Intervalle, ZIP). Gesamt: `npm test` 191/191, `npm run test:e2e` 76/76.

**Beispielergebnisse der Preview** (vorläufig, EU-Referenzklima, Schließanteil 80–95 %):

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

| Datensatz | Quelle | Status |
|---|---|---|
| `eu813` | Verordnung (EU) Nr. 813/2013, Anhang III, Tabelle 5 („durchschnittlich“), −10 … +15 °C, 4.910 h – https://eur-lex.europa.eu/eli/reg/2013/813 | eingebunden; Referenz und gekennzeichneter Ersatz, **nicht regional** |
| `dwd-00433-2024` | DWD Climate Data Center, stündliche Lufttemperatur (TT_TU), Station Berlin-Tempelhof 00433, 2024 – https://opendata.dwd.de/climate_environment/CDC/observations_germany/climate/hourly/air_temperature/historical/ | **noch nicht erzeugt** (Download aus der Build-Umgebung nicht möglich, siehe offene Punkte) |

**Verarbeitung:** `node scripts/dwd/build-climate.mjs --station 00433 --year 2024 [--file <zip>]` lädt bzw. liest das ZIP, filtert das Jahr (UTC), erkennt Fehlwerte (−999) und fehlende Stunden (Soll 8.784 h) ohne Auffüllen, fasst verlustfrei in 0,1-K-Intervalle zusammen, schreibt `assets/data/climate/<id>.json` (inkl. Lückenliste) und erzeugt `assets/js/smart-flap/climate-dwd.js` (wenige KB). Beim Seitenaufruf werden nur diese Intervalle geladen.

**PLZ-Zuordnung:** `config.climate.postcodeRules` (derzeit Berlin 10115–14199 → `dwd-00433-2024`); ohne Datensatz automatisch EU-Ersatz mit Kennzeichnung. Für den regulären Einsatz: PLZ-Schwerpunkte → nächstgelegene geeignete Station (Höhenlage beachten) und mehrjährige Profile bzw. DWD-Testreferenzjahre statt Einzeljahr.

## 5. Vergleich EBZ-Studie (12.09.2025)

Objekt: Berliner Mehrfamilienhaus, 5 Etagen zzgl. Keller, Schachtöffnung 0,10 m², Wärmeverlustpotenzial 2024: **5.398 – 8.247 kWh**. Unbekannt: Halte (5 oder 6), Geschosshöhe, Temperatur im Treppenhaus/Schachtumfeld, tatsächliche Türspaltflächen, Station und Methodik der EBZ-Auswertung. Das Modell wurde **nicht** angepasst; gerechnet werden Varianten (`node scripts/model/ebz-vergleich.mjs`):

| Klimadaten | Halte | Geschosshöhe | Innentemp. | Wärmeverlust offen | im EBZ-Bereich (5.398–8.247) | Abw. zur Mitte |
|---|---:|---:|---:|---:|---|---:|
| dwd-00433-2024 | – | – | – | Datensatz noch nicht erzeugt | – | – |
| eu813 | 5 | 2,75 m | 15 °C | 11.996 kWh | nein | +76 % |
| eu813 | 5 | 2,75 m | 18 °C | 17.123 kWh | nein | +151 % |
| eu813 | 5 | 2,75 m | 20 °C | 20.939 kWh | nein | +207 % |
| eu813 | 5 | 2,90 m | 15 °C | 12.319 kWh | nein | +81 % |
| eu813 | 5 | 2,90 m | 18 °C | 17.584 kWh | nein | +158 % |
| eu813 | 5 | 2,90 m | 20 °C | 21.502 kWh | nein | +215 % |
| eu813 | 5 | 3,00 m | 15 °C | 12.529 kWh | nein | +84 % |
| eu813 | 5 | 3,00 m | 18 °C | 17.885 kWh | nein | +162 % |
| eu813 | 5 | 3,00 m | 20 °C | 21.870 kWh | nein | +221 % |
| eu813 | 6 | 2,75 m | 15 °C | 13.840 kWh | nein | +103 % |
| eu813 | 6 | 2,75 m | 18 °C | 19.755 kWh | nein | +190 % |
| eu813 | 6 | 2,75 m | 20 °C | 24.157 kWh | nein | +254 % |
| eu813 | 6 | 2,90 m | 15 °C | 14.212 kWh | nein | +108 % |
| eu813 | 6 | 2,90 m | 18 °C | 20.287 kWh | nein | +197 % |
| eu813 | 6 | 2,90 m | 20 °C | 24.807 kWh | nein | +264 % |
| eu813 | 6 | 3,00 m | 15 °C | 14.455 kWh | nein | +112 % |
| eu813 | 6 | 3,00 m | 18 °C | 20.634 kWh | nein | +202 % |
| eu813 | 6 | 3,00 m | 20 °C | 25.232 kWh | nein | +270 % |

**Befund (vorläufig, mit EU-Referenzklima):** Alle Varianten liegen über dem EBZ-Bereich, die günstigste (5 Halte, 2,75 m, 15 °C) bei 11.996 kWh, rund 76 % über der Bereichsmitte bzw. 45 % über dem oberen Wert. Der endgültige Vergleich erfordert Berlin 2024 (DWD). Mögliche Ursachen, die geprüft werden sollten (ohne Anpassung „auf Ziel“): fehlender Durchflussbeiwert (Cd ≈ 0,6 bei scharfkantigen Öffnungen) in der ifeu-Näherung, wirksame freie Fläche von Gitter/Lamellen < 0,10 m², niedrigere Temperatur im Schachtumfeld, kleinere Türspaltflächen, wirksame Auftriebshöhe (neutrale Ebene) kleiner als Halte × Geschosshöhe, Messmethodik/Bezug der EBZ-Werte.

**Konsequenz für die Preview:** Die ausgewiesenen Einsparungen und Amortisationszeiten sind bis zur Validierung vermutlich **zu optimistisch**. Deshalb bleibt die Prognose auf der Produktionsseite deaktiviert.

## 6. Offene Validierungspunkte

1. **DWD Berlin 2024 erzeugen:** Aus der Build-Umgebung war opendata.dwd.de nicht erreichbar. Entweder ZIP `stundenwerte_TU_00433_*_hist.zip` bereitstellen (dann `--file`) oder das Skript in einer Umgebung mit Internetzugang ausführen; Ergebnis (inkl. Lückenliste) committen.
2. **EBZ-Vergleich mit Berlin 2024** wiederholen; Objektparameter der EBZ-Studie (Halte, Geschosshöhe, Temperaturen, Messzeitraum, Station) beschaffen.
3. **Modellabweichung** (Abschnitt 5) fachlich bewerten: Durchflussbeiwert, wirksame Fläche, Auftriebshöhe, Restleckage.
4. **Türspaltfläche > 1.000 kg** validieren (derzeit keine Abschätzung).
5. **Heizungsnutzungsgrad 85 %**, Nutzungsgrad Fernwärme, Arbeitszahl Wärmepumpe festlegen.
6. **Halte = Geschosse** (Keller, Tiefgarage, Durchlader) und Schachtkopf/-grube berücksichtigen.
7. **Gemeinsame Schächte** und Projektkosten bei mehreren Anlagen (derzeit Amortisation je Anlage).
8. **PLZ → Station** bundesweit (Geodaten, Lizenz) und mehrjährige Profile/Testreferenzjahre.
9. **Betreuung 399 €** kaufmännisch bestätigen (F-13); bei 449 € verlängert sich jede Amortisation.
10. **Fachliche Freigabe** der objektbezogenen Prognose, danach `modelReleased: true`.
