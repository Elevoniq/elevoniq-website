# SMART FLAP – Sensitivitätsanalyse Energiemodell V2

Grundfall (EBZ-Objekt): 6 Halte (5 Etagen zzgl. Keller), Geschosshöhe 2,90 m, H = 17,4 m, Innentemperatur 15 °C, Türspalt 0,029 m²/Halt (A1 = 0,174 m²), Öffnung A2 = 0,10 m², Durchflussbeiwerte 1,0, wirksame Öffnung 100 %, Höhenfaktor 1,0. Identische Gebäudeparameter für alle Klimadaten. Werte in kWh pro Jahr und Schacht; ✓ = innerhalb des EBZ-Bereichs 5.398–8.247 kWh (Bezug: Wärmeverlust bei offener Öffnung).

Erzeugt mit `node scripts/model/sensitivitaet.mjs`. Keine Kalibrierung.

## A. Nutzwärmeverlust, vermeidbare Nutzwärme und Endenergie (Grundfall)

| Größe | EU-Referenz | Berlin 2024 | Berlin Ø 2015–2025 |
| --- | ---: | ---: | ---: |
| Nutzwärmeverlust bei dauerhaft offener Öffnung | 14.212 | 11.310 | 13.264 |
| vermeidbare Nutzwärme, Schließanteil 80 % | 11.370 | 9.048 | 10.612 |
| vermeidbare Nutzwärme, Schließanteil 90 % | 12.791 | 10.179 | 11.938 |
| vermeidbare Nutzwärme, Schließanteil 95 % | 13.502 | 10.745 | 12.601 |
| Endenergieeinsparung (÷ 85 %), 80 % | 13.376 | 10.645 | 12.484 |
| Endenergieeinsparung (÷ 85 %), 90 % | 15.048 | 11.975 | 14.045 |
| Endenergieeinsparung (÷ 85 %), 95 % | 15.884 | 12.641 | 14.825 |

Nutzwärme = Wärme, die über die Schachtöffnung entweicht. Vermeidbare Nutzwärme = Differenz der Verluste vor und nach der Maßnahme. Endenergie = vermeidbare Nutzwärme ÷ Heizungsnutzungsgrad. Primärenergie wird nicht berechnet.

## B. Parameter einzeln variiert (Nutzwärmeverlust bei offener Öffnung)

### B1. Innentemperatur

| Innentemperatur | EU-Referenz | Berlin 2024 | Berlin Ø 2015–2025 |
| --- | ---: | ---: | ---: |
| 12 °C | 9.168 | 6.697 ✓ | 8.126 ✓ |
| 14 °C | 12.406 | 9.609 | 11.384 |
| 15 °C | 14.212 | 11.310 | 13.264 |
| 16 °C | 16.135 | 13.184 | 15.318 |
| 18 °C | 20.287 | 17.473 | 19.968 |
| 20 °C | 24.807 | 22.504 | 25.360 |

### B2. Türspaltfläche je Haltestelle

| Türspalt | EU-Referenz | Berlin 2024 | Berlin Ø 2015–2025 |
| --- | ---: | ---: | ---: |
| 0,015 m² | 10.966 | 8.727 | 10.234 |
| 0,020 m² | 12.593 | 10.021 | 11.753 |
| 0,029 m² | 14.212 | 11.310 | 13.264 |

### B3. Wirksame Schachtöffnung (Gitter, Lamellen)

| wirksamer Anteil von 0,10 m² | EU-Referenz | Berlin 2024 | Berlin Ø 2015–2025 |
| --- | ---: | ---: | ---: |
| 100 % | 14.212 | 11.310 | 13.264 |
| 80 % | 11.915 | 9.482 | 11.120 |
| 60 % | 9.298 | 7.399 ✓ | 8.678 |
| 50 % | 7.877 ✓ | 6.269 ✓ | 7.352 ✓ |

### B4. Durchflussbeiwerte (Strömungswiderstände)

| Cd Öffnung / Cd Türspalt | EU-Referenz | Berlin 2024 | Berlin Ø 2015–2025 |
| --- | ---: | ---: | ---: |
| 1 / 1 | 14.212 | 11.310 | 13.264 |
| 0,65 / 1 | 9.981 | 7.943 ✓ | 9.316 |
| 0,61 / 1 | 9.436 | 7.509 ✓ | 8.807 |
| 0,65 / 0,65 | 9.238 | 7.352 ✓ | 8.622 |
| 0,61 / 0,61 | 8.670 | 6.899 ✓ | 8.091 ✓ |

### B5. Wirksame Höhe für den thermischen Auftrieb

| Höhe | EU-Referenz | Berlin 2024 | Berlin Ø 2015–2025 |
| --- | ---: | ---: | ---: |
| H = 6 × 2,90 = 17,4 m (ifeu) | 14.212 | 11.310 | 13.264 |
| H = 5 × 2,90 = 14,5 m (ohne Keller) | 12.319 | 9.803 | 11.497 |
| Faktor 0,75 (13,1 m) | 12.308 | 9.795 | 11.487 |
| Faktor 0,5 (8,7 m, neutrale Ebene mittig) | 10.050 | 7.997 ✓ | 9.379 |

### B6. Klappenöffnungszeiten und Restleckage (vermeidbare Nutzwärme, Berlin Ø 2015–2025)

| wirksamer Schließanteil | Restleckage 0 % | Restleckage 5 % | Restleckage 10 % | Restleckage 20 % |
| --- | ---: | ---: | ---: | ---: |
| 80 % (Klappe in 20 % der Verluststunden offen) | 10.612 | 10.000 | 9.390 | 8.180 |
| 90 % (Klappe in 10 % der Verluststunden offen) | 11.938 | 11.250 | 10.563 | 9.202 |
| 95 % (Klappe in 5 % der Verluststunden offen) | 12.601 | 11.875 | 11.150 | 9.713 |
| 98 % (Klappe in 2 % der Verluststunden offen) | 12.999 | 12.250 | 11.502 | 10.020 |

Restleckage als Anteil der Öffnungsfläche bei geschlossener Klappe. Öffnungszeiten sind Szenarioannahmen, keine Vorgaben für die sicherheitstechnische Steuerung.

## C. Kombinationen (Nutzwärmeverlust bei offener Öffnung)

| Kombination | EU-Referenz | Berlin 2024 | Berlin Ø 2015–2025 |
| --- | ---: | ---: | ---: |
| Grundfall ifeu (alle Korrekturen 1,0) | 14.212 | 11.310 | 13.264 |
| Cd 0,61 für Öffnung und Türspalte | 8.670 | 6.899 ✓ | 8.091 ✓ |
| Cd 0,61 + 5 Halte | 7.514 ✓ | 5.980 ✓ | 7.013 ✓ |
| Cd 0,61 + Türspalt 0,020 m² | 7.682 ✓ | 6.113 ✓ | 7.169 ✓ |
| Cd 0,61 + Höhenfaktor 0,75 | 7.508 ✓ | 5.975 ✓ | 7.007 ✓ |
| Innentemperatur 12 °C (sonst Grundfall) | 9.168 | 6.697 ✓ | 8.126 ✓ |

