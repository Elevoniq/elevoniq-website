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
| Wärmeverlust offen / mit Klappe (Nutzwärme, Heizperiode) | GWH/EBZ 2023 Kap. 4.4: BGR 6 8.636 / BGR 4 693 kWh; BGR 26 5.280 / 976 kWh | Wärmeverlust offen bzw. vermeidbare Nutzwärme | ja – Schachtebene, Heizperiode 01.10.–30.04. (nicht Kalenderjahr) |
| thermische Verlustleistung (kW) | Lufthansa Technik 2011: 3,67 kW bei 9,85 °C außen, 22 °C innen | momentane Leistung der ifeu-Formel | ja – Punktvergleich, keine Jahresenergie |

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

## 7. GWH/EBZ 2023 – Validierung auf Schachtebene (Kap. 4.4–4.6)

Quelle: GWH / EBZ Business School / SIMPLIFA (2023): Signifikante Vermeidung von CO2 und Energieverlusten über den Aufzugschacht – Ergebnisse der empirischen Untersuchung. https://cms.gwh.de/fileadmin/News/2023/Untersuchungsergebnisse_zur_Signifikanten_Vermeidung_von_CO2_und_Energieverlusten_ueber_den_Aufzugschacht.pdf

Gebäude (Kap. 2.3, Abb. 24): baugleiche Mehrfamilienhäuser am Ben-Gurion-Ring, Frankfurt am Main; Aufzug mit 10 Haltestellen und je einem Zugang (Keller, EG, 8 OG); Schacht 1,70 × 2,50 m, Höhe 30 m, 1.000 kg; Entrauchungsöffnung 0,11 m²; Fernwärme; keine Lüftungsanlage. Messung: Luftgeschwindigkeit und Temperatur im Lüftungskanal über zwei Wochen, Hochrechnung auf die Heizperiode 01.10.2022–30.04.2023 mit DWD-Daten und der gemessenen Schachttemperatur. Gegenprobe der Hochrechnung: gemessen 730 kWh, hochgerechnet 731,8 kWh im Versuchszeitraum.

### 7.1 Ergebnisse der Studie (Nutzwärme, Heizperiode)

| Gebäude | Schachttemperatur | Verlust ohne Klappe bzw. offen | Verlust mit Klappe (Normalbetrieb) | vermiedene Nutzwärme | vermiedener Anteil |
| --- | ---: | ---: | ---: | ---: | ---: |
| BGR 6 (ohne Klappe) / Vergleich BGR 4 (mit Klappe) | 19,3 °C (Kanal 17,8 °C) | 8.636 kWh | 693 kWh | 7.943 kWh | 92 % |
| BGR 26 (saniert; Klappe für den Versuch geöffnet / Normalbetrieb) | 19,1 °C | 5.280 kWh | 976 kWh | 4.306 kWh (Studie; 5.280 − 976 = 4.304) | 82 % |

Die vermiedenen Anteile von rund 82–92 % stützen die Größenordnung der Schließszenarien 80/90/95 %. Sie belegen aber keine tatsächlichen Schließzeiten: Der Verlust „mit Klappe“ enthält die regelmäßigen Lüftungen im Normalbetrieb und Undichtigkeiten, und bei BGR 6/BGR 4 werden zwei verschiedene Gebäude verglichen.

### 7.2 Modell gegen Messung (gleiche Geometrie, DWD-Stundenwerte der Heizperiode)

Klima: Frankfurt/Main-Westend (DWD 01424, Mittel 7,69 °C) bzw. Frankfurt/Main Flughafen (01420, 7,34 °C), je 5.088 von 5.088 Stunden. Welche Station die Studie verwendet hat, ist nicht angegeben. Modell: A2 = 0,11 m², A1 = 10 × 0,029 m², H = 30 m.

| Innentemperatur im Modell | Konservativ (0,61) | Mittel (0,80) | ifeu-Referenz (1,00) | Verhältnis zu BGR 6 (8.636 kWh) |
| --- | ---: | ---: | ---: | ---: |
| 12,0 °C | 6.027 kWh | 7.763 kWh | 9.482 kWh | 0,7 / 0,9 / 1,1 |
| 15,0 °C | 10.126 kWh | 13.043 kWh | 15.930 kWh | 1,2 / 1,5 / 1,8 |
| 17,8 °C (Kanaltemperatur) | 15.018 kWh | 19.345 kWh | 23.627 kWh | 1,7 / 2,2 / 2,7 |
| 19,3 °C (gemessene Schachttemperatur) | 18.012 kWh | 23.201 kWh | 28.338 kWh | 2,1 / 2,7 / 3,3 |

Flughafen-Station (01420) zum Vergleich, 19,3 °C: 18.829 / 24.254 / 29.623 kWh; 12 °C: 6.523 / 8.402 / 10.263 kWh.

**Befund:** Mit der gemessenen Schachttemperatur überschätzt die ifeu-Formel den gemessenen Verlust um den Faktor 2,1 (Cd 0,61) bis 3,3 (Cd 1,00). Die Größenordnung der Messung erreicht das Modell nur mit einer niedrigen wirksamen Temperatur von rund 12 °C. Die „Innentemperatur“ im Modell ist damit eine wirksame Antriebsgröße und nicht mit der gemessenen Schachttemperatur gleichzusetzen. Diese Einordnung deckt sich mit Kap. 4.5.

Mögliche Gründe (nicht nachgewiesen): Wärmeabgabe der Luft im Schacht und im Kanal (19,3 → 17,8 °C), ungleichmäßige Strömung über den Kanalquerschnitt bei punktueller Anemometermessung (Kap. 3.2), weitere Luftwege über Seildurchführungen und Technikraum, tatsächliche Leckageflächen der Schachttüren.

### 7.3 Kap. 4.5: Vergleich mit einem vorhandenen Rechentool (Ingenieurbüro, 2005)

Eingaben laut Abb. 24: Schacht 1,70 × 2,50 × 30 m, 9 Zugangsstellen, Türspaltfläche gesamt 0,648 m², Entrauchungsöffnung 0,11 m², 19 °C innen, 10 °C Jahresmittel, Ergebnis 2,2 kW bzw. 19.662 kWh/a (8.760 h). Abb. 25 zeigt die Rechenwerte bei gleicher Außentemperatur deutlich über den Messpunkten (bei 5 °C etwa 4.400 W gegenüber rund 2.000 W gemessen). Auch dieses Berechnungsmodell liefert also höhere Werte als die Messung – derselbe Befund wie für die ifeu-Formel in 7.2.

## 8. Nichtwohngebäude: Referenzfall Lufthansa Technik Hamburg (GWH/EBZ 2023, Kap. 4.6)

Lufthansa Technik Hamburg, Gebäude 221 (Bürogebäude, beheiztes Treppenhaus). Schacht 1,65 × 2,50 × 17,80 m, 5 Teleskoptüren 900 × 2.100 mm, Rauchabzug 0,125 m², Messung 14.–18.04.2011, mittlere Innentemperatur 22 °C. Ergebnis nach Temperaturkorrektur des Autors: 3,67 kW bei 9,85 °C mittlerer Außentemperatur; Schwankung etwa 1–5 kW.

| Variante | Modell-Verlustleistung | Abweichung zur Messung |
| --- | ---: | ---: |
| Konservativ (Cd 0,61) | 2,76 kW | -25 % |
| Mittel (Cd 0,80) | 3,37 kW | -8 % |
| ifeu-Referenz (Cd 1,00) | 3,87 kW | +6 % |

**Befund:** Für ein Bürogebäude mit beheiztem Treppenhaus stimmt die ifeu-Formel mit Cd 0,80–1,00 auf rund ±10 % mit der Messung überein (A1 aus 5 Halten × 0,029 m²). Grundlage ist eine einzelne, viertägige Messung im April mit nachträglicher Temperaturkorrektur. Das stützt für Nichtwohngebäude mit beheizten Zugängen die Profiltemperaturen, ist aber keine allgemeine Validierung.

## 9. Gebäudetypisches Szenario (Kundenergebnis bei großer Bandbreite)

Ist die obere Grenze mindestens 1,5-mal so hoch wie die untere, zeigt der Quick Check zusätzlich ein gebäudetypisches Szenario. Es ist **kein Mittelwert der Grenzen**, sondern eine eigene Modellrechnung: Cd 0,80, Klappe 90 % der Zeit geschlossen, Lage der Zugänge laut Angabe oder, ohne Angabe, gebäudetypisch: Wohngebäude unbeheiztes Treppenhaus (12 °C, gestützt durch EBZ 2025 und GWH/EBZ 2023), Nichtwohngebäude beheizte Flure (Profiltemperatur, gestützt durch Lufthansa Technik).

| Vergleich | Kundenspanne (Nutzwärme) | gebäudetypisch | Referenzwert |
| --- | ---: | ---: | ---: |
| GWH-ähnlich: Wohnen, 10 Geschosse, 1.000 kg, PLZ 60437 (Mittel 2015–2025) | 4.834 – 12.704 kWh | 7.014 kWh | BGR 6: 7.943 kWh, BGR 26: 4.306 kWh (Heizperiode 2022/23) |
| EBZ-Objekt: Wohnen, 6 Geschosse, PLZ 12685 | 4.313 – 10.559 kWh | 6.126 kWh | EBZ-Potenzial × 90 %: 4.858–7.422 kWh |

BGR 6 liegt innerhalb der Spanne. BGR 26 (saniert) liegt unter der unteren Grenze; die Spanne wurde trotzdem nicht angepasst. Der gebäudetypische Wert liegt in beiden Fällen zwischen den Referenzwerten. Die Spanne ist eine **modellbasierte Orientierung, kein statistisches Konfidenzintervall**.

## 10. Durchflussbeiwert

Die CIBSE-Quelle (CIBSE Journal 05/2016, S. 40, https://www.cibsejournal.com/archive/PDFs/CIBSE-Journal-2016-05.pdf#page=40) bestätigt 0,61 als üblichen Referenzwert für scharfkantige kreisförmige Öffnungen. Die Modellvarianten 0,61 / 0,80 / 1,00 bleiben unverändert. Für Aufzugsschachtöffnungen (Jalousie- und Rauchabzugsklappen) wird damit **keine allgemeingültige Validierung** behauptet.

## 11. Vergleichsgrundlagen (getrennt, nicht vermischt)

| Grundlage | Art | Energieebene | Verwendung |
| --- | --- | --- | --- |
| ifeu 2021 (Aufzugsschachtbelüftung) | theoretisch, Formel + EU-Referenzklima | Nutzwärme | Regressionstests 10.310,70 / 13.938,44 / 21.519,20 / 52.571,68 kWh unverändert; im Quick Check nur als Referenzzeile in den Details |
| EBZ 2025 (Marzahn) | empirisch, Messung + Hochrechnung auf 2024 | Nutzwärme und Endenergie | Abschnitte 1–6, 9 |
| GWH/EBZ 2023 (Frankfurt, BGR 4/6/26) | empirisch, Messung + Hochrechnung auf die Heizperiode | Nutzwärme (Schachtebene) | Abschnitte 7, 9 |
| Rechentool Ingenieurbüro 2005 (GWH Kap. 4.5) | theoretisch | Nutzwärme | Abschnitt 7.3 |
| Lufthansa Technik Hamburg 2011 (GWH Kap. 4.6) | empirisch, Kurzmessung | thermische Leistung | Abschnitt 8 (Nichtwohngebäude) |
| B.A.S.E. (Berlin Walter-Schreiber-Platz Einzelaufzug und 2er-Gruppe, Reinbek) | theoretischer Vergleichsrechner (Excel) | wird bei Auswertung festgestellt | Dateien angekündigt, noch nicht ausgewertet; werden separat übergeben |

## 12. Ergebnis

- Die ifeu-Formel ohne Durchflussbeiwert liegt für das EBZ-Objekt bei 15 °C +66 % über der Mitte des EBZ-Potenzials und für GWH BGR 6 mit gemessener Schachttemperatur beim Faktor 3,3. Das 2005er Rechentool liegt ebenfalls deutlich über der GWH-Messung.
- In beiden Wohngebäude-Messungen erreicht das Modell die gemessene Größenordnung mit einer wirksamen Temperatur von rund 12 °C und Cd 0,80–1,00 (EBZ zusätzlich: Cd 0,61 bei 15 °C). Cd und Temperatur lassen sich aus den Messungen nicht getrennt bestimmen.
- Für das Bürogebäude mit beheiztem Treppenhaus (Lufthansa) stimmt die Formel mit Cd 0,80–1,00 auf rund ±10 %.
- Die vermiedenen Anteile 82–92 % (GWH) stützen die Schließszenarien in der Größenordnung, nicht als Schließzeiten.
- Kundenspanne gegen EBZ (rechnerisch 4.318–7.835 kWh): untere Grenze 4.313 kWh (0 %), obere Grenze bei beheizten Zugängen 10.559 kWh (+35 %), bei unbeheiztem Treppenhaus 6.467 kWh (-17 %).
- Alles sind Vergleiche an wenigen Objekten, keine Kalibrierung und keine allgemeingültige Validierung. Für eine fachliche Freigabe fehlen: Auswertung der B.A.S.E.-Rechner, Messungen der Temperaturen an den Schachttüren, wirksame Flächen der verbauten Klappen, weitere Nichtwohngebäude.

