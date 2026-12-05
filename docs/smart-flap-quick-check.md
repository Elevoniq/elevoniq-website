# SMART FLAP – SEO-, Conversion- und Quick-Check-Optimierung V1

Seite: `/laufende-betreuung/smart-flap/` · Stand: Dezember 2026 · Konfiguration `2026-12-v1`

> Interne Dokumentation. Der Ordner `docs/` wird per `.vercelignore` nicht deployt.

## 1. Bestandsanalyse (vor der Änderung)

- Statische HTML-Seite, gemeinsames Anfrageformular (`contact-form.js` → `/api/contact`), GA4 nur nach Consent, Event `form_submit_kontakt` nach Server-Erfolg.
- Titel/H1 ohne Suchbegriff „Aufzugsschachtentrauchung“; eine H2 per `display:none` versteckt.
- Primäre CTAs öffneten `mailto:`-Links („Kostenlose Wirtschaftlichkeitsrechnung“), kein Rechner.
- Anfrageformular mit fünf Pflichtfeldern (inkl. Leistungsempfänger) – hohe Hürde für ein Erstgespräch.
- Zahlreiche ungeprüfte Werbeaussagen (Amortisation 3–4 Jahre, 7,5 %, 30–40 t CO₂, 20 % BEG, Effizienzklasse D–F → B–D, Verkehrswertsteigerung bis 200 %), siehe Abschnitt 4.
- Download-Formular 2-Pager: baut einen `mailto`-Text, der nie versendet wird (bestehender Fehler, unverändert, siehe offene Fragen).

## 2. Entscheidungen (05.12.2026, L. von Busse)

| Nr. | Entscheidung | Umsetzung |
|---|---|---|
| 1 | `form_submit_kontakt` = übergreifende primäre Lead-Conversion; `smart_flap_lead_submit` = produktspezifisches Analyseereignis; keine Doppelzählung | Code sendet beide je genau einmal nach Server-Erfolg. Konfiguration GA4/Ads siehe Abschnitt 6 |
| 2 | Rechenbeispiele 4.000/8.000/12.000/16.000/25.000 kWh; Schwellen 3/4/5/10/15 Jahre; 3–4 Jahre = Zielszenario, keine Garantie; einfache Darstellung; Zweck Beratungsgespräch | `config.js`; Zeilen 3 und 4 Jahre als „Zielszenario“ hervorgehoben, Hinweis „keine Garantie“; Ergebnis reduziert auf Schwelle, Beispiele, CTA; Annahmen eingeklappt |
| 3 | F-05: keine Förderquoten/-zusagen | Förderblock ersetzt durch „Mögliche Fördermöglichkeiten prüfen wir individuell im Rahmen der Projektberatung.“; BEG, KfW, § 559 von der Seite entfernt |
| 4 | F-13: 399 € und Leistungsumfang nicht bestätigt (interne Vorlage 08/2026: 449 €) | Kein Betreuungspreis und keine „enthalten“-Zusage auf der Seite („nach individuellem Angebot“); im Rechner 399 € als „vorläufige Rechenannahme“ gekennzeichnet, auch im Übergabetext |
| 5 | F-18: alten 2-Pager entfernen, funktionsloses Download-Formular entfernen | PDF und Vorschaubilder gelöscht, Kacheln + Formular + Skript entfernt; alte PDF-URL leitet temporär (302) auf die Seite um |
| 6 | Formular: Name + E-Mail Pflicht; Telefon, Unternehmen, ergänzende Angaben optional; Quick-Check-Daten automatisch | Feld `unternehmen` neu (Formular + `api/contact.js` + Mail); „Nachricht“ heißt „Ergänzende Angaben“ |
| 7 | Bedarfsorientierte Instandhaltung erläutern, keine pauschalen Einsparungen, Pflichtprüfungen nicht entbehrlich | Abschnitt 6 neu: SMART FLAP → ELEVATOR LIVE → ELEVATOR HUB; Hinweis, dass vorgeschriebene Prüfungen und Wartung bestehen bleiben; Wartungseinsparung im Rechner 0 € |
| 8 | Energiemodell separat durch ElevonIQ; Schnittstelle bleibt | unverändert modular (`config.energy.model`) |

## 3. Änderungen gegenüber dem Bestand

| Bereich | Änderung |
|---|---|
| SEO | Titel, Meta-Description (Preis ab 6.490 €), H1 gemäß Vorgabe; OG/Twitter angeglichen; Canonical, URL, Breadcrumb-JSON-LD, Navigation, Sitemap unverändert; keine versteckten Überschriften, keine übersprungenen Ebenen |
| Struktur | Sechs Abschnitte entlang der Kundenfragen (`#energieverlust`, `#funktion`, `#vorteile`, `#quick-check`, `#projekt`, `#ueberwachung`) + Sprungnavigation + „Professionelle Beratung“ (`#beratung`) |
| Erhalten | Vorher/Nachher-Fotos und -Videos, Vimeo-Video, Studien-Kacheln, alle bisherigen FAQ (Antworten teils entschärft) |
| Entfernt | Kennzahlen 3–4 J./20 %/30–40 t, CO₂-Portfoliotabelle, Effizienzklassen-Skala, mailto-CTAs, Förderdetails, Betreuungspreis, 2-Pager + Download-Formular |
| Quick Check | `assets/js/smart-flap/` (config, energy, commercial, quick-check) |
| Server | `api/contact.js`: `smart-flap` ohne Anlagen-Pflichtfelder; Felder `quick_check` (max. 4.000 Zeichen) und `unternehmen` (max. 300) in der Mail; Betreff „(Quick Check)“ |
| Tracking | `smart_flap_check_start`, `smart_flap_check_complete`, `smart_flap_result_cta_click`, `smart_flap_lead_submit` (nur mit Consent, ohne PII/PLZ) |
| Review | `?freigabe=1` hebt verbleibende Freigabepunkte (`data-review`) hervor |

## 4. Quick Check – Berechnungslogik

Alle Zahlen in `config.js`; `energy.js` und `commercial.js` ohne eigene Zahlen (per Test abgesichert).

**Formeln (je Anlage, netto):** Gesamtinvestition = 6.490 € (Installationspreis seit 05.12.2026, vorher 7.900 €; Machbarkeitsstudie 1.499 € anrechenbar, daher nicht zusätzlich) · Zusatzkosten = Betreuung 399 € (vorläufig) − Wartungseinsparung 0 € · Ersparnis = kWh × Preis (Standard 0,16 €/kWh, änderbar) · Amortisation = Investition ÷ (Ersparnis − Zusatzkosten); ≤ 0 → „rechnet sich nicht“, > 30 J. → „mehr als 30 Jahre“ · Schwelle n Jahre: nötige Ersparnis = Investition ÷ n + Zusatzkosten.

**Orientierungswerte bei 0,16 €/kWh:**

| Rechnet sich in | nötige Ersparnis/Jahr | entspricht ca. |
|---|---|---|
| 3 Jahren (Zielszenario) | 2.562 € | 16.010 kWh |
| 4 Jahren (Zielszenario) | 2.022 € | 12.630 kWh |
| 5 Jahren | 1.697 € | 10.610 kWh |
| 10 Jahren | 1.048 € | 6.550 kWh |
| 15 Jahren | 832 € | 5.200 kWh |

| Rechenbeispiel | Ersparnis/Jahr | Amortisation |
|---|---|---|
| 4.000 kWh | 640 € | ca. 26,9 Jahre |
| 8.000 kWh | 1.280 € | ca. 7,4 Jahre |
| 12.000 kWh | 1.920 € | ca. 4,3 Jahre |
| 16.000 kWh | 2.560 € | ca. 3,0 Jahre |
| 25.000 kWh | 4.000 € | ca. 1,8 Jahre |

**Ergebnisdarstellung:** Titel → (Hinweise) → Schwellen-Tabelle mit Zielszenario → Rechenbeispiele („Rechenbeispiel – keine Prognose“) → CTA „Jetzt kostenlos Potenzial besprechen“ → eingeklappt „So rechnen wir – vorläufige Rechenannahmen“ (Energiepreis änderbar) → Wer profitiert → weitere Möglichkeiten.

**Mehrere Anlagen:** Werte je Anlage, Hinweis, keine Hochrechnung, kein Anteil an Gesamt-Energiekosten.
**CO₂:** nur mit Energieträger mit GEG-Faktor (Erdgas 240, Heizöl 310, Flüssiggas 270, Strom 560 g/kWh Endenergie).
**Energiemodell anbinden:** `energy.model = { id, version, approvedBy, approvedAt, estimate(input) → { savedFinalEnergyKWh: { low, high } } }`, `modelReleased: true`. Ungültige Ausgaben werden verworfen.

## 4a. Modellparameter (Spezifikation 05.12.2026, vorläufig, nicht validiert)

Alle Werte in `config.js` → `building` und `energy.modelParameters`. Ableitung in `energy.js` → `deriveBuilding()`; Ergebnis wird **nicht** für eine Prognose genutzt, sondern nur dokumentiert und an die Anfrage übergeben.

**Schachtgrößen nach Tragfähigkeit** (Herstellerplanungsunterlagen, AMEV-Planungsempfehlungen; keine Bestandsstatistik):

| Tragfähigkeit | B × T (m) | Grundfläche (m²) | Mindestöffnung (m²) |
|---|---|---:|---:|
| 300–320 kg | 1,40 × 1,35 | 1,8900 | 0,1000 |
| 450 kg | 1,55 × 1,55 | 2,4025 | 0,1000 |
| 630 kg (Standard bei „Nicht bekannt“) | 1,65 × 1,75 | 2,8875 | 0,1000 |
| 800 kg | 1,90 × 1,80 | 3,4200 | 0,1000 |
| 1.000 kg | 1,80 × 2,35 | 4,2300 | 0,10575 |
| 1.250–1.275 kg | 1,90 × 2,65 | 5,0350 | 0,125875 |
| 1.600 kg | 2,15 × 2,70 | 5,8050 | 0,145125 |
| 2.000 kg | 2,40 × 3,20 | 7,6800 | 0,1920 |
| 2.500 kg | 2,80 × 3,20 | 8,9600 | 0,2240 |
| 3.000 kg | 2,96 × 3,15 | 9,3240 | 0,2331 |
| 3.500 kg | 3,01 × 3,40 | 10,2340 | 0,25585 |

**Regeln:** Schächte = Aufzüge (unbekannt → 1, als Annahme gekennzeichnet) · Grundfläche = B × T · Mindestöffnung je Schacht = max(0,10; Grundfläche × 0,025) nach § 39 Abs. 3 MBO (maßgeblich: Landesbauordnung) · Gesamtöffnung = Summe · intern ungerundet.

**Geschosshöhe / Modell-Innentemperatur:** Wohnen 2,90 m / 15 °C · Büro 3,50 m / 17,5 °C · Hotel 3,20 m / 20 °C · Krankenhaus 4,00 m / 22 °C · Handel 4,50 m / 19 °C · Sonstige 3,50 m / 17,5 °C (Temperaturen Wohnen/Büro/Krankenhaus nach ifeu 30.06.2021, übrige Modellannahmen). Gebäudehöhe rechnerisch = Geschosse × Geschosshöhe, **ohne** Schachtkopf/-grube; wirksame Auftriebshöhe separat. Haltestellen = Geschosse nur als dokumentierte Annahme.

**Energiemodell (vorbereitet, nicht genutzt):** Türspaltfläche 0,029 m² je Haltestelle bis 1.000 kg (ifeu), darüber nicht validiert · g = 9,81 m/s² · Luft 1,23 kJ/(m³·K) · ΔT intern 10 K · Klappe geschlossen 80/90/95 % (konservativ/Basis/optimistisch; keine Vorgaben für die sicherheitstechnische Steuerung) · Heizungsnutzungsgrad 85 % · DWD-Stundenklimadaten nicht freigegeben. `modelReleased` bleibt `false`.

**Kundeneingaben:** 5 Fragen unverändert (Gebäudetyp, Geschosse, Aufzüge, PLZ, Nutzung). Optional: Tragfähigkeit (mit „Nicht bekannt“), verschließbare Schachtentrauchung Ja/Nein/Unbekannt, Energiekosten, Energieträger, Energiepreis. Die bisherigen optionalen Felder „Anzahl Schächte“ und „Öffnungsquerschnitt“ entfallen. Keine Fragen nach Schachtmaßen, Öffnung, Türspalt oder Geschosshöhe.

**Übergabe:** Block `[A] KUNDENANGABEN` und `[B] MODELLANNAHMEN (automatisch abgeleitet, vorläufig, nicht validiert)` im Feld `quick_check` und in der internen Mail.

## 4b. Illustration Kamineffekt

Inline-SVG (2 Grafiken, je ca. 6 KB, keine Zusatzanfrage) im Abschnitt `#quick-check` oberhalb des Rechners; Desktop nebeneinander, unter 640 px untereinander. Farben/Schrift aus dem ElevonIQ-Design (Navy #1E2761, Teal #69B0AB/#3D7E79, Coral #E8474A, Work Sans). Text in den Grafiken: nur „Wärmeverlust“, „Klappe geschlossen“, „LIVE · HUB“. Barrierefreiheit: `role="img"` mit `<title>`/`<desc>` je Grafik, Bildunterschrift mit MBO-Hinweis. Keine Einsparwerte. Die gestalterische Vorlage des Kunden ist nicht angekommen; Umsetzung nach Beschreibung, Abgleich mit der Vorlage offen.

## 4c. Quick-Check-Schnellstart unter dem Hero

Kompakter Block direkt unter dem Hero: „Wie viel Energie verliert Ihre Immobilie?“ / „Starten Sie Ihren kostenlosen Quick Check.“ mit sechs Gebäudetypen (Desktop eine Zeile, mobil 3 × 2). Er steuert den **bestehenden** Rechner in `#quick-check`; es gibt keine zweite Rechnerinstanz und keine doppelte Eingabe. Ein Klick übernimmt den Gebäudetyp als Antwort auf Frage 1, springt **einmal** zum Rechner (bei „Bewegung reduzieren“ ohne Animation) und macht mit Frage 2 weiter. Danach gilt wie bisher: kein Springen zwischen den Fragen. „Zurück“ führt zu Frage 1 mit der übernommenen Auswahl.

**Tracking-Herkunft `entry_point`:**

| Ereignis | Parameter |
|---|---|
| `smart_flap_check_start` | `entry_point` = `hero` oder `calculator`; höchstens einmal je Seitenaufruf (Neustart und erneute Klicks lösen keinen weiteren Start aus) |
| `smart_flap_check_complete` | wie bisher + `entry_point` |
| `smart_flap_result_cta_click` | wie bisher + `entry_point` |
| `smart_flap_lead_submit` | `quelle` + `entry_point` (nur, wenn Quick-Check-Angaben übernommen wurden; bei Direktanfrage nur `quelle=formular`) |
| `form_submit_kontakt` | unverändert (primäre Conversion) |

Die Herkunft steht zusätzlich als Zeile „Einstieg: …“ im Übergabetext der internen Anfrage-Mail. In GA4 `entry_point` als benutzerdefinierte Dimension (Ereignisbereich) anlegen, damit die Auswertung Hero vs. Rechner möglich ist.

## 5. Verbleibende Freigabepunkte

Im Preview mit `?freigabe=1` sichtbar (rot gestrichelt).

| ID | Aussage | Offen ist |
|---|---|---|
| F-01 | Feldstudie GWH/Simplifa/EBZ 2023: 7,5 % „im untersuchten Objekt“ (Seite + Config-Referenzfall R1, nicht freigegeben) | Studie vorliegend? Bezugsgröße (Gesamtenergiebedarf vs. -verbrauch), Link/Quelle |
| F-08 | ESG/CRREM, Energiebilanz, Reporting-Daten (Beratungsthema, FAQ) | fachliche Bestätigung der Formulierungen |
| F-10 | Blower-Door/n50 „kann verbessern“, „erhebliche Leckage“ (Faktbox, FAQ) | fachliche Bestätigung |
| F-11 | Messung der Einsparung (FAQ, ohne Zahlen) | Abhängig vom Energiemodell |
| F-12 | Montage „bei geeigneten Voraussetzungen an einem Tag“, „kein Eingriff in Aufzugssteuerung“, Umfang der Installation (Prozess, FAQ) | technische Bestätigung |
| F-13 | Betreuung: Preis (399 € vs. 449 €) und Leistungsumfang inkl. ELEVATOR LIVE und CO₂-Reporting | **kaufmännische Freigabe**; danach `annualServiceNet` in `config.js` und ggf. Preis auf der Seite |
| F-14 | Emissionsfaktoren GEG Anlage 9 (`config.js`) | fachliche Bestätigung |
| F-15 | Recht/Normen: BayBO Art. 37, MBO § 39, DIN EN 81-20, DIN VDE 0100-737, Haftung, Brandmeldeanbindung (Abschnitt 1, FAQ) | rechtliche/fachliche Prüfung; BayBO gilt nur in Bayern |
| F-17 | Faktbox „Betroffen sind Gebäude …“ | fachliche Bestätigung |
| F-19 | Modellparameter (Schachtgrößen, Geschosshöhen, Temperaturen, Energiemodell-Parameter) | fachliche Validierung vor Freigabe des Energiemodells |
| F-20 | Illustration Kamineffekt | Abgleich mit der gestalterischen Vorlage (nicht übermittelt) |
| F-18 | Neuer 2-Pager aus der PowerPoint-Quelle | Wiederaufnahme als freier Download ohne Registrierung (Datei nach `assets/downloads/`, Link auf der Seite, Umleitung in `vercel.json` entfernen) |

Erledigt durch Entscheidung: F-02, F-04, F-05, F-06, F-07, F-09 (entfernt bzw. ersetzt).

## 6. Conversion-Konfiguration (außerhalb des Codes, manuell)

- **GA4 → Verwaltung → Ereignisse/Schlüsselereignisse:** nur `form_submit_kontakt` als Schlüsselereignis markieren. `smart_flap_lead_submit`, `smart_flap_check_*` und `smart_flap_result_cta_click` **nicht** als Schlüsselereignis markieren.
- **Google Ads → Conversions:** nur `form_submit_kontakt` als (primäre) Conversion importieren. `smart_flap_lead_submit` nicht importieren bzw. höchstens als sekundäre Conversion ohne Gebotsrelevanz.
- Benutzerdefinierte Dimensionen `entry_point` (für die Auswertung Hero vs. Rechner) sowie optional `gebaeudetyp`, `nutzung`, `aufzuege`, `quelle` (Ereignisbereich) anlegen.

## 7. Annahmen

- Installationspreis ab 6.490 € netto je Anlage (Entscheidung 05.12.2026), auch auf der Übersichtsseite /laufende-betreuung/.

- Preise je Anlage, netto; „ab“-Preise sind Einstiegspreise.
- Betreuung 399 €/Jahr ist eine vorläufige Rechenannahme und die einzige zusätzliche jährliche Kostenposition.
- Rechenbeispiele sind frei gewählte Werte, keine Erfahrungswerte.
- PLZ dient nur der Vorbereitung des Gesprächs; keine regionale Rechnung, nicht an GA4.

## 8. Offene Fragen

1. Wer erteilt die kaufmännische Freigabe zu F-13, und bis wann?
2. Datenschutzerklärung: Hinweis auf die Übernahme der Quick-Check-Angaben in die Anfrage ergänzen?
3. Sollen die Daten für die Beauftragung (Leistungs-/Rechnungsempfänger) später in einem eigenen Schritt erhoben werden (z. B. mit der Auftragsbestätigung)?
4. Timing des neuen 2-Pagers (F-18).

## 9. Testfälle

**Automatisiert, `npm test` (164):** Schnellstart (Position, Texte, Optionen = Frage 1, eine Rechnerinstanz, mobil 3 Spalten), entry_point bei Start/Abschluss/CTA/Lead, Start höchstens einmal; Modellparameter (11 Schachtgrößen inkl. Fläche/Mindestöffnung, MBO-Regel, 630-kg-Standard, Schächte = Aufzüge, Geschosshöhen/Temperaturen, Haltestellen-Annahme, Türspalt ≤ 1.000 kg, Energiemodell-Parameter, Prognose deaktiviert), Trennung [A]/[B], keine technischen Pflichtfelder, Illustration (Position, Barrierefreiheit, Texte, keine Einsparwerte), Bilder/Videos erhalten; Formeln und Grenzfälle (Netto ≤ 0, Obergrenze, ungültige Werte, Anrechnung Studie), Schwellen 3/4/5/10/15 exakt, Zielszenario 3–4, Beispiele 4–25 MWh, Energiepreis-Grenzen, Modell nicht freigegeben/freigegeben/ungültig, mehrere Anlagen ohne Hochrechnung, CO₂ nur mit Faktor, nur Endenergie, keine Zahlen in Rechenmodulen, Eingabeprüfung, Übergabetext mit „vorläufig“; Seite: SEO, Reihenfolge, CTAs, verbotene Aussagen, keine Förderquoten, kein Betreuungspreis, 2-Pager entfernt + Umleitung, Instandhaltungshinweis, Pflichtfelder, Tracking ohne PII; API: nur Name/E-Mail, Quick-Check-Block, Unternehmen, Längenlimits.

**Automatisiert, `npm run test:e2e` (74) – simulierter Formulartest:** Schnellstart → Frage 2, einmal scrollen, danach stabile Position, Herkunft `hero` bis zum Lead, je Ereignis genau eins, Mehrfachklick ohne zweiten Start, mobil 3 × 2; Illustration nebeneinander (Desktop) bzw. untereinander (360 px); kompletter Ablauf mit Consent (Ereignisreihenfolge, keine PLZ/PII, Lead nur nach Server-Erfolg, Doppelklick → ein Lead, ein `form_submit_kontakt`, Quick-Check-Daten und Unternehmen im Request), ohne Consent (keine Events, keine Google-Anfrage), Serverfehler (kein Lead), Direktanfrage (`quelle=formular`), Tastatur/Überspringen/Fehler/Zurück, Mobil 360 px ohne Überlauf, Energiepreis änderbar.

**Manuell nach Veröffentlichung auf elevoniq.de (Go-Live-Test):**

1. GA4 DebugView öffnen (Chrome-Erweiterung „Google Analytics Debugger“ oder `?debug_mode=true` über Tag Assistant).
2. elevoniq.de/laufende-betreuung/smart-flap/ öffnen, Cookie-Banner „Alle akzeptieren“.
3. Quick Check über den Schnellstart unter dem Hero beginnen (Gebäudetyp „Sonstige“, PLZ 10115). In DebugView prüfen: `smart_flap_check_start` mit `entry_point=hero` (genau einmal), `smart_flap_check_complete` mit `entry_point=hero` (ohne PLZ).
4. „Jetzt kostenlos Potenzial besprechen“ → `smart_flap_result_cta_click`; Formular zeigt Übernahmehinweis.
5. Anfrage mit Name „TEST SMART FLAP – bitte ignorieren“ und interner Adresse absenden.
6. DebugView: genau ein `smart_flap_lead_submit` (`quelle=quick_check`) und genau ein `form_submit_kontakt` (`produkt=smart-flap`); Weiterleitung auf /danke/.
7. Postfach anfragen@elevoniq.de: Mail „Neue Anfrage: smart-flap (Quick Check) — ElevonIQ“ mit Block „Angaben aus dem SMART FLAP Quick Check“ und Kennzeichnung „vorläufig“.
8. Gegenprobe: neue Sitzung mit „Nur notwendige“ → Anfrage funktioniert, keine Events in DebugView.
9. Alte URL /assets/downloads/smartflap-2pager.pdf → Umleitung auf die Seite.
10. Am Folgetag in GA4 prüfen, dass nur `form_submit_kontakt` als Schlüsselereignis zählt.

## 10. Risiken

- **Doppelte Conversion**, falls `smart_flap_lead_submit` in GA4/Ads als Schlüsselereignis/Conversion markiert wird (Abschnitt 6).
- **Preview-Formular:** `/api/contact` akzeptiert nur Origin elevoniq.de, im Preview kommt deshalb 403 (bestehendes Verhalten). Abgedeckt durch den simulierten Test und den Go-Live-Test.
- **Ehrliche Beispiele** zeigen auch unwirtschaftliche Fälle (4.000 kWh → ca. 26,9 Jahre); Werte in `config.js` anpassbar.
- **Weniger Pflichtfelder** können zu weniger qualifizierten Anfragen führen; das gleichen die übernommenen Quick-Check-Daten aus.
- **Entfernte Inhalte** (CO₂-Zahlen, Förderdetails, 2-Pager) können Rankings und Lead-Magnet-Wirkung kurzfristig beeinflussen.
- **Betreuungsannahme 399 €:** Bei einer Freigabe von 449 € steigen alle Schwellen um 50 €/Jahr; danach nur `config.js` ändern.
- `data-review`-Attribute sind im Quelltext sichtbar (neutrale IDs); nach Freigabe entfernen.
