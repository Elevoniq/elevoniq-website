# SMART FLAP – Validierung Energiemodell V2.1

_Generiert mit `node scripts/model/validierung.mjs`. Alle Zahlen sind Modellrechnungen; es wurde nichts auf Messwerte oder Amortisationsziele kalibriert._

## 1. Vergleichsobjekte EBZ 2025

- Klappe offen: Krummenseer Straße 18, 12685 Berlin (Klappe offen)
- Klappe geschlossen: Zinndorfer Straße 9, 12685 Berlin (Klappe geschlossen)
- Baugleich: MFH, 5 Etagen + Keller, ein Schacht, Öffnung 250 × 400 mm = 0,10 m² (geometrisch), Jalousieklappen
- Messzeitraum 28.11.2024–21.07.2025, mit stündlichen DWD-Temperaturen auf das Kalenderjahr 2024 hochgerechnet
- Ergebnis: Nutzwärmepotenzial 5.398–8.247 kWh/a, Endenergie 6.351–9.703 kWh/a (Nutzungsgrad 85 %); die beiden Werte stammen aus unterschiedlichen Volumenstrom-Messpunkten
- Unbekannt: Haltestellen (5 oder 6), Schachthöhe, Temperaturverläufe im Gebäude, verwendete DWD-Station, aerodynamisch wirksame Fläche der Jalousieklappe

Modellgrößen: geometrische Fläche 0,10 m², freier Anteil 1,0 (unbekannt; Sensitivität in Abschnitt 4), Türspalt 0,029 m² je Halt, Höhe = Halte × Geschosshöhe, Klima Berlin-Tempelhof 2024 (DWD 00433, 0,1 K, 4 fehlende Stunden). Nächstgelegene Station Marzahn (00420, 1,7 km) hat 2024 keine Daten; Tempelhof entspricht Marzahn klimatologisch (Abschnitt 6).

## 2. Energieebenen – was wird womit verglichen

| Größe | EBZ 2025 | Modell | Vergleichbar? |
| --- | --- | --- | --- |
| Wärmeverlust bei offener Öffnung (Nutzwärme) | Nutzwärmepotenzial 5.398–8.247 kWh | Wärmeverlust offen (Q, ifeu-Formel) | ja – gleiche Ebene |
| vermeidbare Nutzwärme | Potenzial × wirksamer Schließanteil (nicht gemessen) | Schließanteil × (offen − geschlossen) | nur rechnerisch |
| Endenergie | 6.351–9.703 kWh (= Nutzwärme ÷ 0,85) | vermeidbare Nutzwärme ÷ 0,85 | ja – gleiche Umrechnung |
| Gesamtenergiebedarf Gebäude | GWH/EBZ 2023: −7,5 % | nicht modelliert | nein – Bezugsgröße fehlt |

Prüfung Umrechnung EBZ: 5.398 ÷ 0,85 = 6.351; 8.247 ÷ 0,85 = 9.702 → konsistent mit den angegebenen Endenergiewerten.

## 3. Einzelwirkung der Parameter (6 Halte, 2,90 m, Berlin 2024)

### 3.1 Nur Durchflussbeiwert (Innentemperatur 15 °C)

| Variante | Cd | Wärmeverlust offen | Abw. zur EBZ-Mitte | EBZ-Bereich |
| --- | ---: | ---: | ---: | ---: |
| Konservativ | 0,61 | 7.509 kWh | +10 % | im Bereich |
| Mittel | 0,80 | 9.482 kWh | +39 % | darüber |
| ifeu-Referenz | 1,00 | 11.310 kWh | +66 % | darüber |

### 3.2 Nur Innentemperatur (ifeu-Referenz, Cd 1,00)

| Innentemperatur | Wärmeverlust offen | gegenüber 15 °C | EBZ-Bereich |
| --- | ---: | ---: | ---: |
| 12 °C | 6.697 kWh | -41 % | im Bereich |
| 14 °C | 9.609 kWh | -15 % | darüber |
| 15 °C | 11.310 kWh | 0 % | darüber |
| 16 °C | 13.184 kWh | +17 % | darüber |
| 18 °C | 17.473 kWh | +54 % | darüber |

### 3.3 Kombiniert: Cd × Innentemperatur × Haltestellen (Geschosshöhe 2,90 m)

| Halte | Innentemp. | Konservativ (0,61) | Mittel (0,80) | ifeu-Referenz (1,00) |
| --- | ---: | ---: | ---: | ---: |
| 5 | 12 °C | 3.965 | 4.939 | 5.805 ✓ |
| 5 | 15 °C | 6.696 ✓ | 8.341 | 9.803 |
| 6 | 12 °C | 4.447 | 5.615 ✓ | 6.697 ✓ |
| 6 | 15 °C | 7.509 ✓ | 9.482 | 11.310 |

✓ = innerhalb des EBZ-Nutzwärmepotenzials. Geschosshöhe 2,75 / 3,00 m verändert die Werte um rund −3 / +2 % (Wurzel der Höhe).

## 4. Unsicherheit der Flächenbegriffe (6 Halte, 15 °C)

Geometrische Fläche 0,10 m². Für die Jalousieklappe ist weder der freie Querschnitt noch die aerodynamisch wirksame Fläche bekannt. Cd wird nur auf den freien Querschnitt angewendet; eine bekannte aerodynamische Fläche wird ohne zusätzlichen Cd verwendet (kein doppelter Abzug).

| freier Anteil | Cd 0,61 | Cd 0,80 | Cd 1,00 |
| --- | ---: | ---: | ---: |
| 1,0 | 7.509 kWh | 9.482 kWh | 11.310 kWh |
| 0,9 | 6.830 kWh | 8.679 kWh | 10.428 kWh |
| 0,8 | 6.129 kWh | 7.836 kWh | 9.482 kWh |

## 5. Kundenspanne im Quick Check für das EBZ-Objekt (PLZ 12685, Wohnen, 6 Geschosse, Mittel 2015–2025)

| Zugänge | unten (Nutzwärme) | oben (Nutzwärme) | unten (Endenergie) | oben (Endenergie) |
| --- | ---: | ---: | ---: | ---: |
| unbeheiztes Treppenhaus | 4.313 | 6.467 | 5.074 | 7.608 |
| beheizte Flure/Lobby | 7.042 | 10.559 | 8.285 | 12.423 |
| nicht bekannt / keine Angabe | 4.313 | 10.559 | 5.074 | 12.423 |

Zum Vergleich: EBZ-Potenzial × wirksamer Schließanteil 80–95 % = 4.318–7.835 kWh vermeidbare Nutzwärme (5.080–9.217 kWh Endenergie). Der Schließanteil ist dabei eine Modellannahme, kein Messwert.

Die Kundenspanne wurde nicht an diesen Vergleich angepasst. Unterschiede am oberen Ende ergeben sich aus der angesetzten Innentemperatur (15 °C bei beheizten Zugängen) und dem mittleren Durchflussbeiwert; das Klimajahr (Mittel 2015–2025 statt 2024) wirkt zusätzlich.

## 6. Stationsvergleich für die Adresse (EBZ-Objekte, 12685 Berlin-Marzahn)

Gerechnet mit 6 Halten, 2,90 m, 0,10 m² im eingebauten Browser direkt aus den DWD-ZIP-Dateien (Jahr 2024), dokumentiert, nicht in dieser Datei neu berechnet:

| Station | Entfernung zur Adresse | Cd 1,00 | Cd 0,80 | Cd 0,61 | Bemerkung |
| --- | --- | ---: | ---: | ---: | ---: |
| Berlin-Marzahn (00420) | 1,7 km | – | – | – | 2024 keine Daten (8.784 h fehlen), 2023 3.528 h fehlend |
| Berlin-Tempelhof (00433) | nicht erfasst | 11.310 | 9.482 | 7.509 | klimatologisch ≈ Marzahn (2018–2022: Verlustverhältnis 1,015 bei 15 °C, Temperatur −0,14 K, 43.528 gemeinsame Stunden) |
| Berlin-Buch (00400) | 8,8 km | 12.277 | 10.293 | 8.151 | kälter als Marzahn (Marzahn = 0,93–0,94 × Buch, +0,46 K) |
| Berlin-Dahlem (00403) | nicht erfasst | 11.976 | 10.040 | 7.952 |  |
| Berlin-Brandenburg/BER (00427) | nicht erfasst | 12.311 | 10.321 | 8.174 |  |
| Potsdam (03987) | nicht erfasst | 12.263 | 10.280 | 8.142 |  |
| Heckelberg-Brunow (07389) | nicht erfasst | 12.911 | 10.824 | 8.572 |  |
| Müncheberg | nicht erfasst | 13.069 | 10.956 | 8.677 |  |

Gegenprobe in dieser Datei (Tempelhof 2024, 6 Halte, 15 °C): 0,61 → 7.509, 0,80 → 9.482, 1,00 → 11.310 kWh.
Folgerung: Tempelhof ist der beste klimatologische Ersatz für Marzahn; Buch würde die Verluste um rund 8–9 % höher ansetzen. Die bundesweite Zuordnung (PLZ-Leitregion 12 → Tempelhof, 3,3 km zum Regionsmittelpunkt) ist damit konsistent.

## 7. Weitere Vergleichsgrundlagen (getrennt, nicht vermischt)

| Grundlage | Art | Energieebene | Verwendung |
| --- | --- | --- | --- |
| ifeu 2021 (Aufzugsschachtbelüftung) | theoretisch, Formel + EU-Referenzklima | Nutzwärme | Regressionstests 10.310,70 / 13.938,44 / 21.519,20 / 52.571,68 kWh unverändert; im Quick Check nur als Referenzzeile in den Details |
| EBZ 2025 (Marzahn) | empirisch, Messung + Hochrechnung | Nutzwärme und Endenergie | Abschnitte 1–6 |
| GWH/EBZ 2023 | empirisch | Gesamtenergiebedarf des Gebäudes (Endenergie, −7,5 %) | nicht direkt vergleichbar: Gesamtverbrauch des Objekts fehlt; als Referenzfall weiter nicht freigegeben (F-01) |
| B.A.S.E.-Referenzfälle | empirisch | offen | Daten liegen nicht vor – bitte bereitstellen (Objektdaten, Messzeitraum, Energieebene) |

## 8. Ergebnis

- Die ifeu-Formel ohne Durchflussbeiwert liegt für das EBZ-Objekt bei 15 °C +66 % über der Mitte des EBZ-Potenzials und oberhalb des Bereichs.
- Innerhalb des EBZ-Bereichs liegen (6 Halte): Cd 0,61 bei 15 °C, Cd 0,80 bei 12 °C und die ifeu-Referenz bei 12 °C. Cd 0,61 bei 12 °C liegt darunter.
- Durchflussbeiwert und Temperatur an den Schachttüren wirken ähnlich stark und sind für das Objekt beide nicht gemessen. Das EBZ-Ergebnis lässt sich daher keinem einzelnen Cd zuordnen; es bestätigt nur, dass die ifeu-Referenz bei 15 °C für dieses Objekt zu hoch liegt und die Varianten Konservativ/Mittel mit 12–15 °C den gemessenen Bereich abdecken.
- Kundenspanne (Abschnitt 5) gegenüber dem rechnerischen EBZ-Bereich 4.318–7.835 kWh: untere Grenze 4.313 kWh (0 %), obere Grenze bei beheizten Zugängen 10.559 kWh (+35 %), bei unbeheiztem Treppenhaus 6.467 kWh (-17 %).
- Dieses Ergebnis ist ein Vergleich an einem Objektpaar, keine Kalibrierung und keine Validierung für andere Gebäudetypen. Für eine fachliche Freigabe fehlen weitere Messobjekte (B.A.S.E.), die Restleckage geschlossener Klappen und die tatsächlichen Temperaturen an den Schachttüren.

