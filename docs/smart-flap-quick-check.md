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

## 2. Änderungen

| Bereich | Änderung |
|---|---|
| SEO | Titel, Meta-Description, H1 gemäß Vorgabe; OG/Twitter angeglichen; Canonical, URL, Breadcrumb-JSON-LD, Navigation unverändert; keine versteckten Überschriften, keine übersprungenen Ebenen; Suchbegriffe in H2/Text und zwei neuen FAQ |
| Struktur | Abschnitte entlang der sechs Kundenfragen (`#energieverlust`, `#funktion`, `#vorteile`, `#quick-check`, `#projekt`, `#ueberwachung`) plus Sprungnavigation, Abschnitt „Professionelle Beratung“ (`#beratung`) |
| Positionierung | Herstellerunabhängig; ElevonIQ ist nicht Hersteller der Klappen/Türsensoren, verbindet Systeme mit ELEVATOR HUB/LIVE |
| Erhalten | Vorher/Nachher-Fotos und -Videos, Vimeo-Video, Studien-Kacheln, 2-Pager inkl. Download, alle bisherigen FAQ (Antworten teils entschärft) |
| Entfernt | Navy-Kennzahlen mit 3–4 J./20 %/30–40 t (ersetzt durch Eckdaten aus der Vorgabe), CO₂-Portfoliotabelle, Effizienzklassen-Skala mit D–F → B–D, „Ergebnis in 48 h“-mailto-CTAs |
| Quick Check | Neu, `assets/js/smart-flap/` (config, energy, commercial, quick-check) |
| Formular | Nur Name + E-Mail Pflicht; Leistungs-/Rechnungsempfänger entfernt; verstecktes Feld `quick_check`; Hinweis „keine Beauftragung“ |
| Server | `api/contact.js`: `smart-flap` wie `sonstiges` ohne Anlagen-Pflichtfelder; `quick_check` (max. 4.000 Zeichen, Steuerzeichen bereinigt) als eigener Block in der internen Mail, Betreff „(Quick Check)“ |
| Tracking | `smart_flap_check_start`, `smart_flap_check_complete`, `smart_flap_result_cta_click`, `smart_flap_lead_submit` |
| Review-Ansicht | `?freigabe=1` hebt alle zur Freigabe markierten Aussagen (`data-review="F-xx"`) rot gestrichelt hervor |

## 3. Quick Check – Berechnungslogik

**Dateien:** `config.js` (alle Zahlen) · `energy.js` (energetisch) · `commercial.js` (kaufmännisch) · `quick-check.js` (Ergebnis + UI). Die Rechenmodule enthalten keine eigenen Zahlen (per Test abgesichert).

**Ablauf:** 5 Fragen (Gebäudetyp, Geschosse, Aufzüge, PLZ, Nutzung) → optionale Angaben (Energiekosten, Energiepreis, Energieträger, vorhandene Schachtentrauchung, Schächte, Öffnungsquerschnitt) → Ergebnis. Zahlen/PLZ überspringbar; optionale Angaben komplett überspringbar.

**Formeln (je Anlage, netto):**

- Gesamtinvestition = Installation + Machbarkeitsstudie − Anrechnung = 7.900 € (bei Anrechnung)
- Zusätzliche jährliche Kosten = Betreuung 399 € − Wartungseinsparung 0 €
- Bruttoeinsparung = eingesparte Endenergie × Energiepreis
- Nettoeinsparung = Brutto − zusätzliche Kosten
- Statische Amortisation = Gesamtinvestition / Netto; bei Netto ≤ 0: „keine Amortisation“; > 30 Jahre: „mehr als 30 Jahre“
- Schwelle (Horizont n Jahre): nötige Netto = Invest / n; nötige Brutto = Netto + Zusatzkosten; nötige Endenergie = Brutto / Preis

**Ausgabe solange `energy.modelReleased = false`:**

1. Hinweis, dass keine objektbezogene Prognose online ausgegeben wird
2. Amortisations-Schwelle für 5/10/15 Jahre (bei einer Anlage zusätzlich: Anteil an angegebenen Energiekosten)
3. Rechenbeispiele 4.000 / 8.000 / 12.000 kWh Endenergie pro Jahr, gekennzeichnet „Rechenbeispiel – keine Prognose“
4. Referenzfälle nur mit `approved: true` (derzeit keiner)
5. Wer profitiert (nach Nutzung/Gebäudetyp), Hinweise, weitere Optimierungsmöglichkeiten

**Mehrere Anlagen:** alle Werte je Anlage, ausdrücklicher Hinweis, kein Anteil an Gesamt-Energiekosten, keine Prognose auch bei freigegebenem Modell.

**CO₂:** nur bei gewähltem Energieträger mit Faktor (Erdgas 240, Heizöl 310, Flüssiggas 270, Strom 560 g/kWh Endenergie, GEG Anlage 9); Fernwärme/sonstige/unbekannt → keine CO₂-Angabe.

**Energiemodell freigeben:** in `config.js` `energy.model = { id, version, approvedBy, approvedAt, estimate(input) → { savedFinalEnergyKWh: { low, high } } }` und `modelReleased: true`. Ungültige Ausgaben (negativ, low > high, NaN) werden verworfen. Ergebnis erscheint dann als „Individuelle Abschätzung“ mit Spanne.

## 4. Zur Freigabe markierte Aussagen

Im Preview mit `?freigabe=1` sichtbar. „Entfernt“ = wegen ausdrücklicher Vorgabe nicht mehr auf der Seite.

| ID | Aussage | Status |
|---|---|---|
| F-01 | 7,5 % Energieeinsparung (Feldstudie GWH/Simplifa/EBZ 2023); Bezugsgröße unklar („Gesamtenergiebedarf“ vs. „Energieverbrauch“), Quelle uneinheitlich benannt, Studie nicht verlinkt | markiert, entschärft („im untersuchten Objekt“), in Config als Referenzfall R1 nicht freigegeben |
| F-02 | 30–40 t CO₂ pro Schacht, Portfoliotabelle mit Transatlantikflügen | entfernt (kein Energieträger/Emissionsfaktor dokumentiert) |
| F-04 | Amortisation 3–4 Jahre | entfernt (Vorgabe) |
| F-05 | BEG-Förderung (15/20 %, Umfeldmaßnahme, „seit Oktober 2021“, „effektiv ab ca. 6.300 €“, „sofort beantragbar“) | markiert, ohne Prozentsätze/Beträge formuliert; aktuelle BEG-Richtlinie prüfen |
| F-06 | KfW-Kredit (vormals „KfW 261“) | markiert, Programmnummer entfernt |
| F-07 | Modernisierungsumlage 8 % (§ 559 BGB) | markiert, ohne Prozentsatz, „gesondert zu prüfen“ |
| F-08 | Energieeffizienzklasse „kann positiv beeinflussen“, ESG/EU-Taxonomie/CSRD/CRREM-Nutzen; Skala D–F → B–D | Skala entfernt (Vorgabe); ESG-Aussagen markiert und vorsichtig formuliert |
| F-09 | Verkehrswertsteigerung bis 200 %, 2.500 €/Jahr Ersparnis, < 10.000 € je Schacht | entfernt, FAQ-Antwort neu |
| F-10 | Blower-Door/GEG: „faktisch nicht zu bestehen“, n50-Verbesserung | „faktisch nicht“ entfernt; FAQ markiert und mit „kann“ formuliert |
| F-11 | 16.000 kWh / 4.000 kg CO₂ pro Schacht und Jahr; Dashboard berechnet Einsparung | Zahlen entfernt, FAQ neu |
| F-12 | Montage „1–2 Tage, kein Aufzugsstillstand“; „Plug-and-Play“; kein Eingriff in Aufzugssteuerung | auf Vorgabe umgestellt („bei geeigneten Voraussetzungen innerhalb eines Tages“); Rest markiert |
| F-13 | ELEVATOR LIVE und CO₂-Monitoring-Report „im Wartungspaket enthalten“ | markiert – stimmt das Leistungsversprechen ab 399 €/Jahr? |
| F-14 | Emissionsfaktoren GEG Anlage 9 in `config.js` | fachlich bestätigen |
| F-15 | Rechtliche/normative Aussagen: Permanentöffnung (BayBO Art. 37, MBO § 39), Dunkelklappen nicht normkonform (DIN EN 81-20, DIN VDE 0100-737), Haftung, Anbindung Brandmeldeanlage | markiert; Haftungs-FAQ entschärft (keine absolute Haftungsaussage) |
| F-17 | „Betroffen ist der überwiegende Teil des deutschen Wohnungsbestands“ | entfernt, Faktbox markiert |
| F-18 | 2-Pager-PDF enthält 30–40 t CO₂, 7,5 %, „günstigere Finanzierungskonditionen“ und Platzhalter „(LINK zur Studie)“ | PDF unverändert, markiert – Überarbeitung nötig |

## 5. Annahmen

- Preise gelten je Anlage, netto; „ab“-Preise sind Einstiegspreise.
- Gesamtinvestition rechnet die Machbarkeitsstudie wegen Anrechnung nicht zusätzlich.
- Laufende Betreuung (399 €/Jahr) ist die einzige zusätzliche jährliche Kostenposition.
- Rechenbeispiele (4/8/12 MWh) sind bewusst runde, frei gewählte Werte, keine Erfahrungswerte.
- Schwellenhorizonte 5/10/15 Jahre; Anzeigegrenze 30 Jahre.
- PLZ dient nur der Vorbereitung des Gesprächs; keine regionale Rechnung.
- Ein bisheriger Wortlaut auf der Seite war „Jahreswartung“; neu „Laufende Betreuung“ (Vorgabe).

## 6. Offene Fragen

1. **Conversion-Zählung:** Pro SMART-FLAP-Lead feuern jetzt `smart_flap_lead_submit` und weiterhin `form_submit_kontakt` (je genau einmal). In GA4/Google Ads sollte nur **eines** davon als Schlüsselereignis/Conversion markiert sein. Welches?
2. GA4: Sollen die neuen Ereignisparameter (`gebaeudetyp`, `nutzung`, `aufzuege`, `quelle`) als benutzerdefinierte Dimensionen angelegt werden?
3. Freigabe der Aussagen F-01 bis F-18, insbesondere Förderung (F-05) nach aktueller BEG-Richtlinie.
4. Physikalisches Energiemodell: Wer liefert und gibt es frei (Methodik, Validierung an Referenzobjekten)?
5. Referenzfall Karl-Theodor-Str. 55 (Fotos/Videos): Gibt es Messdaten, die als freigegebener Referenzfall dienen können?
6. Datenschutzerklärung: Quick Check verarbeitet bis zur Absendung nur im Browser; sollte die Übernahme ins Formular dort erwähnt werden?
7. 2-Pager-Download: Lead-Daten werden derzeit nicht übermittelt (toter `mailto`-Code). Auf `/api/contact` umstellen?
8. Sollen Leistungs-/Rechnungsempfänger für die Beauftragung der Machbarkeitsstudie später separat abgefragt werden?

## 7. Testfälle

`npm test` (`tests/smart-flap-quick-check.test.mjs`, `tests/contact-api.test.mjs`):
Formeln, Netto ≤ 0, Obergrenze, ungültige Eingaben, Anrechnung der Studie, Schwellen exakt, Energiepreis-Grenzen, Modell nicht freigegeben/freigegeben/ungültig, mehrere Anlagen ohne lineare Hochrechnung, CO₂ nur mit Faktor, nur Endenergie, Referenzfälle nur mit Freigabe, keine Zahlen in Rechenmodulen, PLZ-/Zahlenprüfung, leere Eingaben, Übergabetext, SEO (Titel, Meta, eine H1, Canonical, Ebenen, Suchbegriffe, Dichte), Reihenfolge der Kundenfragen, CTAs, erhaltene Inhalte, verbotene Aussagen, Preise = Config, Pflichtfelder, Tracking ohne PII; API: nur Name/E-Mail, Quick-Check-Block, Längenlimit, Steuerzeichen.

`npm run test:e2e` (`tests/e2e/smart-flap-quick-check.e2e.mjs`): kompletter Ablauf mit Consent (Ereignisreihenfolge, keine PLZ/PII, Lead erst nach Server-Erfolg, Doppelklick), ohne Consent (keine Events, keine Google-Anfrage), Serverfehler (kein Lead), Direktanfrage (`quelle=formular`), Tastatur/Überspringen/Fehler/Zurück/Neustart, Mobil 360 px ohne Überlauf, Energiepreis änderbar. Bestehende Tests (Consent, Formular-Tracking, Pflichtfelder) laufen weiter; der Pflichtfeld-Test kennt die SMART-FLAP-Ausnahme.

## 8. Risiken

- **Doppelte Conversion** bei falscher GA4/Ads-Konfiguration (siehe offene Frage 1).
- **Preview-Formular:** `/api/contact` akzeptiert nur Origin elevoniq.de; im Vercel-Preview schlägt das Absenden mit 403 fehl (bestehendes Verhalten). Lead-Ablauf ist per E2E simuliert.
- **Ehrliche Rechenbeispiele** zeigen auch unwirtschaftliche Fälle (4.000 kWh → > 30 Jahre). Das ist gewollt, kann aber als „abschreckend“ empfunden werden; Werte sind in `config.js` anpassbar.
- **Weniger Pflichtfelder** → evtl. weniger qualifizierte Anfragen; Ausgleich durch Quick-Check-Daten.
- **Inhaltsreduktion** (entfernte Zahlen) kann kurzfristig Rankings für Begriffe wie „CO₂“ beeinflussen.
- `data-review`-Attribute sind im Quelltext sichtbar (neutrale IDs); nach Freigabe entfernen.
