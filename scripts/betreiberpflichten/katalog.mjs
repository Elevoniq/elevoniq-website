// Gemeinsamer Pflichtenkatalog fuer /betreiberpflichten/ (Pflichtkarten, FAQ, FAQ-Schema)
// und /betreiberpflichten/schaubild/ (druckbare Uebersicht). Einzige Quelle: Aenderungen nur hier,
// danach `node scripts/build-betreiberpflichten.mjs` ausfuehren. tests/betreiberpflichten.test.mjs
// prueft, dass die Seiten dem Katalog entsprechen.
//
// Rechtsgrundlagen: Fundstellen laut fachlicher Vorgabe vom 11.12.2026 (BetrSichV auf
// gesetze-im-internet.de/betrsichv_2015, TRBS 3121 auf baua.de). Gesetzliche Pflichten und
// wirtschaftliche Leistungen sind getrennt; keine pauschalen Fristen, Anzahlen oder Versprechen.

export const STAND = "11.12.2026";

export const QUELLEN = [
  { name: "Betriebssicherheitsverordnung (BetrSichV)", url: "https://www.gesetze-im-internet.de/betrsichv_2015/" },
  { name: "Technische Regel für Betriebssicherheit TRBS 3121 „Betrieb von Aufzugsanlagen“", url: "https://www.baua.de/DE/Angebote/Regelwerk/TRBS/TRBS-3121" },
];

// Leistungen (nur bestehende Seiten). preis: wie auf der jeweiligen Leistungsseite veroeffentlicht.
export const LEISTUNGEN = {
  gbu: { name: "Gefährdungsbeurteilung inkl. Cybersecurity", url: "/einzelleistungen/gefaehrdungsbeurteilung/", preis: "ab 649 € netto je Aufzug" },
  gbuCheck: { name: "GBU-Bedarfscheck", url: "/einzelleistungen/gefaehrdungsbeurteilung/#bedarfscheck", preis: "kostenlos" },
  pruefbericht: { name: "Prüfbericht-Check", url: "/einzelleistungen/pruefbericht-check/", preis: "kostenlos" },
  betriebskontrolle: { name: "Betriebskontrolle / Aufzugswärter", url: "/laufende-betreuung/betriebskontrolle/", preis: "ab 39 € im Monat" },
  notruf: { name: "Notruf-Umrüstung", url: "/einzelleistungen/notruf-umruestung/", preis: "Prüfung kostenlos" },
  hub: { name: "ELEVATOR HUB®", url: "/laufende-betreuung/elevator-hub/", preis: "kostenlos starten" },
  vertragscheck: { name: "Wartungsvertragscheck", url: "/einzelleistungen/vertragscheck/", preis: "kostenlos" },
  ausschreibung: { name: "Wartungsvertrag ausschreiben", url: "/einzelleistungen/wartungsvertrag-ausschreiben/", preis: "auf Anfrage" },
  zustandsbericht: { name: "Zustandsbericht & Budgetplanung", url: "/einzelleistungen/zustandsbericht/", preis: "ab 989 €" },
  angebotspruefung: { name: "Angebotsprüfung", url: "/einzelleistungen/angebotspruefung/", preis: "kostenlos" },
  modernisierung: { name: "Neubau und Modernisierung", url: "/einzelleistungen/modernisierung/", preis: "auf Anfrage" },
  essentials: { name: "Essentials Aufzugsmanagement", url: "/laufende-betreuung/all-inclusive/", preis: "laufende Betreuung" },
  betreuung: { name: "Laufende Betreuung", url: "/laufende-betreuung/", preis: "Übersicht" },
};

// Gesetzliche Betreiberpflichten. cta: [Leistungsschluessel, Beschriftung]; weitere: zusaetzliche Leistungen.
export const PFLICHTEN = [
  {
    id: "gefaehrdungsbeurteilung",
    titel: "Gefährdungsbeurteilung",
    kurz: "Risiken der Anlage ermitteln, Schutzmaßnahmen und Prüffristen festlegen.",
    beschreibung: "Der Betreiber ermittelt, welche Gefährdungen von der Aufzugsanlage ausgehen, und legt Schutzmaßnahmen sowie Art, Umfang und Fristen der Prüfungen fest. Dazu gehört der Abgleich mit dem Stand der Technik und bei vernetzten Anlagen auch die Cybersicherheit. Die Gefährdungsbeurteilung ist die Grundlage für alle weiteren Pflichten.",
    fuerWen: "Jeden Betreiber einer Aufzugsanlage. Bei Aufzugsanlagen gilt das nicht nur für Arbeitgeber: Auch wer ohne eigene Beschäftigte eine Aufzugsanlage betreibt, etwa eine Eigentümergemeinschaft oder ein privater Vermieter, steht nach der BetrSichV insoweit einem Arbeitgeber gleich.",
    tun: ["Gefährdungen fachkundig ermitteln und bewerten", "Schutzmaßnahmen und Prüffristen festlegen", "Ergebnis dokumentieren, aktuell halten und anlassbezogen aktualisieren"],
    wann: "Vor der ersten Verwendung, danach aktuell halten und anlassbezogen aktualisieren, etwa bei wesentlichen Änderungen.",
    unterlagen: "Dokumentierte Gefährdungsbeurteilung",
    recht: "§ 3 BetrSichV, Dokumentation § 3 Abs. 8; Gleichstellung mit dem Arbeitgeber § 2 Abs. 3 BetrSichV",
    cta: ["gbu", "Gefährdungsbeurteilung anfragen"],
    weitere: ["gbuCheck"],
  },
  {
    id: "pruefung-vor-inbetriebnahme",
    titel: "Prüfung vor Inbetriebnahme und nach prüfpflichtigen Änderungen",
    kurz: "Neue oder wesentlich geänderte Anlagen erst nach ZÜS-Prüfung betreiben.",
    beschreibung: "Eine neue Aufzugsanlage darf erst nach der Prüfung durch eine zugelassene Überwachungsstelle (ZÜS) in Betrieb gehen. Das gilt ebenso vor der Wiederinbetriebnahme nach einer prüfpflichtigen Änderung. Ob eine Änderung prüfpflichtig ist, hängt von Art und Umfang der Maßnahme ab und sollte vor Beginn einer Modernisierung geklärt werden.",
    fuerWen: "Betreiber, die eine Anlage neu errichten, modernisieren oder wesentlich ändern.",
    tun: ["Vor Baubeginn klären, ob die Maßnahme prüfpflichtig ist", "Prüfung durch eine ZÜS beauftragen", "Anlage erst nach bestandener Prüfung (wieder) in Betrieb nehmen"],
    wann: "Vor der ersten Inbetriebnahme und vor der Wiederinbetriebnahme nach prüfpflichtigen Änderungen.",
    unterlagen: "Prüfbescheinigung der ZÜS",
    recht: "§ 15 BetrSichV, Anhang 2 Abschnitt 2 Nr. 3",
    cta: ["modernisierung", "Modernisierung begleiten lassen"],
    weitere: ["angebotspruefung"],
  },
  {
    id: "wiederkehrende-pruefungen",
    titel: "Wiederkehrende Prüfungen durch die ZÜS",
    kurz: "Haupt- und Zwischenprüfung jährlich im Wechsel.",
    beschreibung: "Die Anlage wird wiederkehrend von einer zugelassenen Überwachungsstelle (ZÜS) geprüft, zum Beispiel TÜV, DEKRA oder GTÜ. Der Betreiber ermittelt die Prüffristen in der Gefährdungsbeurteilung, beauftragt die Prüfungen und sorgt für den Zugang zur Anlage.",
    fuerWen: "Jeden Betreiber einer Aufzugsanlage.",
    tun: ["Prüffristen festlegen und überwachen", "ZÜS rechtzeitig beauftragen", "Zugang und Begleitung vor Ort sicherstellen"],
    wann: "Hauptprüfung und Zwischenprüfung finden jährlich im Wechsel statt: Die Hauptprüfung spätestens nach zwei Jahren, dazwischen die Zwischenprüfung. Jede der beiden Prüfungen kommt also alle zwei Jahre. Kürzere Fristen sind möglich, wenn die Gefährdungsbeurteilung sie ergibt.",
    unterlagen: "Prüfbescheinigungen der ZÜS",
    recht: "§ 16 BetrSichV, Anhang 2 Abschnitt 2 Nr. 4",
    cta: ["hub", "Prüffristen im ELEVATOR HUB im Blick behalten"],
    weitere: ["pruefbericht", "essentials"],
  },
  {
    id: "maengel",
    titel: "Mängel beseitigen, gefährliche Mängel sofort",
    kurz: "Festgestellte Mängel beheben; bei gefährlichen Mängeln Anlage außer Betrieb nehmen.",
    beschreibung: "Die ZÜS hält festgestellte Mängel in der Prüfbescheinigung fest. Der Betreiber lässt sie beseitigen und weist das nach. Bei einem gefährlichen Mangel darf die Anlage nicht weiter betrieben werden: Sie ist außer Betrieb zu nehmen und gegen Benutzung zu sichern, bis der Mangel beseitigt ist.",
    fuerWen: "Jeden Betreiber einer Aufzugsanlage.",
    tun: ["Prüfbescheinigung auswerten", "Beseitigung beauftragen und nachweisen", "Bei gefährlichen Mängeln: Anlage außer Betrieb nehmen und sichern"],
    wann: "Nach jeder Prüfung; gefährliche Mängel sofort.",
    unterlagen: "Prüfbescheinigung, Nachweis der Mängelbeseitigung",
    recht: "§§ 16, 17 BetrSichV und Prüfbescheinigung der ZÜS",
    cta: ["pruefbericht", "Prüfbericht kostenlos auswerten"],
    weitere: ["angebotspruefung"],
  },
  {
    id: "instandhaltung",
    titel: "Wartung und Instandhaltung",
    kurz: "Regelmäßig und fachkundig nach Nutzung, Bauart und Herstellervorgaben warten.",
    beschreibung: "Aufzugsanlagen sind regelmäßig und entsprechend ihrer Nutzung, Bauart sowie den Herstellervorgaben fachkundig zu warten. In der Regel übernimmt das eine Aufzugsfirma im Rahmen eines Wartungsvertrags. Auch bei einem Vollwartungsvertrag bleibt die Verantwortung beim Betreiber.",
    fuerWen: "Jeden Betreiber einer Aufzugsanlage.",
    tun: ["Fachkundige Firma beauftragen", "Wartungsabstände nach Nutzung, Bauart und Herstellervorgaben festlegen", "Wartungsnachweise aufbewahren"],
    wann: "Regelmäßig, entsprechend Nutzung, Bauart und Herstellervorgaben; Herstellervorgaben sind vorrangig zu berücksichtigen. Die VDI 3810 Blatt 6 (Ausgabe Januar 2022, Anhang A) nennt als Erfahrungswerte: hochfrequentierte und sicherheitsrelevante Anlagen monatlich, stark frequentierte Anlagen alle zwei Monate, normal frequentierte Anlagen alle drei Monate, gering frequentierte Anlagen alle sechs Monate.",
    unterlagen: "Wartungsvertrag, Wartungsnachweise",
    recht: "§ 10 BetrSichV, Anhang 1 Nr. 4.2 BetrSichV, TRBS 3121 Abschnitt 3.4.1; Erfahrungswerte: VDI 3810 Blatt 6 (01/2022), Anhang A",
    cta: ["vertragscheck", "Wartungsvertrag kostenlos prüfen lassen"],
    weitere: ["ausschreibung"],
  },
  {
    id: "betriebskontrolle",
    titel: "Betriebskontrolle durch eine beauftragte Person",
    kurz: "Regelmäßig auf offensichtliche Mängel und Funktionsfähigkeit kontrollieren lassen.",
    beschreibung: "Eine vom Betreiber beauftragte und eingewiesene Person, oft „Aufzugswärter“ genannt, kontrolliert die Anlage regelmäßig auf offensichtliche Mängel und Funktionsfähigkeit entsprechend TRBS 3121 Abschnitt 3.3.2. Die aktuelle TRBS 3121 nennt dafür zwölf Kontrollpunkte. Sie muss kein Aufzugsfachmann sein. Die Betriebskontrolle ersetzt weder die Wartung noch die Prüfung durch die ZÜS.",
    fuerWen: "Jeden Betreiber einer Aufzugsanlage.",
    tun: ["Beauftragte Person bestimmen und einweisen", "Kontrollen nach TRBS 3121 durchführen lassen", "Auffälligkeiten melden und beheben lassen"],
    wann: "Regelmäßig. Die Kontrollintervalle richten sich nach Art und Umfang der Verwendung der Aufzugsanlage.",
    unterlagen: "Beauftragung und Einweisung der Person; Kontrollnachweise (Dokumentation empfohlen)",
    recht: "Anhang 1 Nr. 4.6 i. V. m. § 4 Abs. 5 BetrSichV; TRBS 3121 Abschnitt 3.3.2",
    cta: ["betriebskontrolle", "Betriebskontrolle anfragen"],
    weitere: [],
  },
  {
    id: "notruf-notfallplan",
    titel: "Notruf und Notfallplan",
    kurz: "Wirksames Zweiwege-Notrufsystem und Notfallplan für die Befreiung.",
    beschreibung: "Im Fahrkorb muss ein Zweiwege-Kommunikationssystem wirksam sein, über das eingeschlossene Personen eine ständig besetzte Stelle erreichen. Der Notruf ist dazu auf eine zertifizierte Notrufleitstelle aufgeschaltet. Außerdem braucht der Betreiber einen Notfallplan, damit eingeschlossene Personen schnell und sicher befreit werden können. Für mobilfunkbasierte Notrufe haben die Netzbetreiber die Abschaltung ihrer 2G-Netze für 2028 angekündigt; Geräte mit 2G-Modul sollten rechtzeitig geprüft werden.",
    fuerWen: "Jeden Betreiber einer Aufzugsanlage, die Personen befördert.",
    tun: ["Zweiwege-Notruf auf eine zertifizierte, ständig besetzte Notrufleitstelle aufschalten", "Notfallplan erstellen und bei Änderungen aktualisieren", "Notruftechnik auf Abhängigkeit vom 2G-Netz prüfen"],
    wann: "Dauerhaft während des Betriebs; Notfallplan bei Änderungen anpassen.",
    unterlagen: "Notfallplan, Nachweis der Aufschaltung auf die Notrufleitstelle",
    recht: "Anhang 1 Nr. 4.1 BetrSichV",
    cta: ["notruf", "Notruf kostenlos prüfen lassen"],
    weitere: [],
  },
  {
    id: "dokumentation",
    titel: "Prüfbescheinigungen und Dokumentation",
    kurz: "Prüfbescheinigungen und Gefährdungsbeurteilung aufbewahren und vorlegen können.",
    beschreibung: "Die Dokumentation muss vor Ort vollständig und aktuell sein. Dazu gehören die Prüfbescheinigungen und Prüfaufzeichnungen der ZÜS und die Gefährdungsbeurteilung, außerdem die technischen Unterlagen der Anlage wie VDE-Prüfprotokolle, Schaltpläne und elektrische Unterlagen sowie die Konformitätserklärung.",
    fuerWen: "Jeden Betreiber einer Aufzugsanlage.",
    tun: ["Vollständigkeit und Aktualität der Unterlagen vor Ort sicherstellen", "Prüfbescheinigungen, Gefährdungsbeurteilung und technische Unterlagen geordnet aufbewahren", "Unterlagen bei Prüfungen und Behördenanfragen vorlegen können"],
    wann: "Laufend, nach jeder Prüfung und jeder Änderung.",
    unterlagen: "Prüfbescheinigungen, Prüfaufzeichnungen, Gefährdungsbeurteilung, VDE-Prüfprotokolle, Schaltpläne, elektrische Unterlagen, Konformitätserklärung",
    recht: "§ 17 BetrSichV; Dokumentation der Gefährdungsbeurteilung § 3 Abs. 8",
    cta: ["hub", "Unterlagen im ELEVATOR HUB ablegen"],
    weitere: [],
  },
  {
    id: "unfallmeldung",
    titel: "Unfälle und Schadensfälle melden",
    kurz: "Schwere Unfälle und bestimmte Schadensfälle der Behörde melden.",
    beschreibung: "Bestimmte Unfälle und Schadensfälle an der Aufzugsanlage muss der Betreiber unverzüglich der zuständigen Behörde melden, insbesondere Unfälle mit schweren Personenschäden und Schadensfälle, bei denen sicherheitsrelevante Teile versagt haben.",
    fuerWen: "Jeden Betreiber einer Aufzugsanlage.",
    tun: ["Meldepflichtige Ereignisse erkennen", "Zuständige Behörde unverzüglich informieren", "Ereignis und Maßnahmen dokumentieren"],
    wann: "Unverzüglich nach dem Ereignis.",
    unterlagen: "Meldung an die Behörde, Dokumentation des Ereignisses",
    recht: "§ 19 BetrSichV",
    cta: ["essentials", "Laufende Betreuung ansehen"],
    weitere: [],
  },
];

// Wirtschaftlich sinnvolle Leistungen, ausdruecklich keine gesetzlichen Pflichten.
export const WIRTSCHAFTLICH = [
  { key: "zustandsbericht", text: "Zustand und Budget der nächsten Jahre einschätzen, bevor teure Entscheidungen anstehen." },
  { key: "angebotspruefung", text: "Angebote für Reparatur oder Modernisierung vor der Vergabe neutral prüfen lassen." },
  { key: "ausschreibung", text: "Wartungsverträge ausschreiben und Konditionen verhandeln lassen." },
  { key: "hub", text: "Unterlagen, Fristen und Maßnahmen aller Anlagen an einem Ort verwalten." },
  { key: "essentials", text: "Organisation der Betreiberaufgaben dauerhaft an ElevonIQ übergeben." },
];

export const FAQ = [
  {
    frage: "Was sind Betreiberpflichten für Aufzüge?",
    antwort: "Betreiberpflichten sind die Aufgaben, die die Betriebssicherheitsverordnung (BetrSichV) dem Betreiber einer Aufzugsanlage zuweist: Gefährdungsbeurteilung, Prüfungen durch eine zugelassene Überwachungsstelle, Instandhaltung, Betriebskontrolle durch eine beauftragte Person, Notruf und Notfallplan, Mängelbeseitigung, Dokumentation und die Meldung bestimmter Unfälle. Die Aufgaben lassen sich an Dienstleister übertragen, die Verantwortung bleibt beim Betreiber.",
  },
  {
    frage: "Wer ist Betreiber eines Aufzugs: Eigentümer oder Hausverwaltung?",
    antwort: "Maßgeblich ist nach TRBS 3121 Abschnitt 2.1 die privatrechtliche Ausgestaltung der Verantwortung für die Sicherheit der Anlage, nicht die Funktionsbezeichnung. Bei einer Wohnungseigentümergemeinschaft liegt die Betreiberstellung typischerweise bei der Gemeinschaft, der Verwalter handelt für sie. Bei einem rein administrativen Verwaltermandat ohne Entscheidungsbefugnis für sicherheitstechnische Maßnahmen kann die Zuordnung anders ausfallen.",
  },
  {
    frage: "Wie oft muss ein Aufzug geprüft werden?",
    antwort: "Jedes Jahr, im Wechsel: Die Hauptprüfung durch eine zugelassene Überwachungsstelle findet spätestens nach zwei Jahren statt, dazwischen die Zwischenprüfung (§ 16 BetrSichV, Anhang 2 Abschnitt 2 Nr. 4). Jede der beiden Prüfungen kommt also alle zwei Jahre. Die konkreten Fristen legt der Betreiber in der Gefährdungsbeurteilung fest; sie können kürzer sein.",
  },
  {
    frage: "Wie oft muss die Betriebskontrolle durch den Aufzugswärter stattfinden?",
    antwort: "Regelmäßig. Die Kontrollintervalle richten sich nach Art und Umfang der Verwendung der Aufzugsanlage (TRBS 3121 Abschnitt 3.3.2; Anhang 1 Nr. 4.6 i. V. m. § 4 Abs. 5 BetrSichV). Ein allgemein verbindliches monatliches Mindestintervall schreiben die Regelwerke nicht vor. Die aktuelle TRBS 3121 nennt zwölf Kontrollpunkte.",
  },
  {
    frage: "Wie oft muss ein Aufzug gewartet werden?",
    antwort: "Regelmäßig und entsprechend Nutzung, Bauart und Herstellervorgaben (§ 10 BetrSichV, Anhang 1 Nr. 4.2 BetrSichV, TRBS 3121 Abschnitt 3.4.1). Herstellervorgaben sind vorrangig zu berücksichtigen. Die VDI 3810 Blatt 6 (Ausgabe Januar 2022, Anhang A) nennt als Erfahrungswerte: hochfrequentierte und sicherheitsrelevante Anlagen monatlich, stark frequentierte alle zwei Monate, normal frequentierte alle drei Monate, gering frequentierte alle sechs Monate.",
  },
  {
    frage: "Deckt ein Vollwartungsvertrag alle Betreiberpflichten ab?",
    antwort: "Nein. Ein Wartungsvertrag regelt die Instandhaltung. Gefährdungsbeurteilung, Beauftragung der Prüfungen, Betriebskontrolle, Notfallplan, Mängelverfolgung und Dokumentation bleiben Aufgaben des Betreibers, sofern er sie nicht gesondert vergibt. Die Verantwortung bleibt in jedem Fall beim Betreiber.",
  },
  {
    frage: "Was passiert bei einem gefährlichen Mangel?",
    antwort: "Stellt die ZÜS einen gefährlichen Mangel fest, darf die Anlage nicht weiter betrieben werden. Sie ist außer Betrieb zu nehmen und gegen Benutzung zu sichern, bis der Mangel beseitigt ist.",
  },
  {
    frage: "Welche Unterlagen muss ich als Betreiber aufbewahren?",
    antwort: "Die Dokumentation muss vor Ort vollständig und aktuell sein: Prüfbescheinigungen und Prüfaufzeichnungen der ZÜS (§ 17 BetrSichV), die dokumentierte Gefährdungsbeurteilung (§ 3 Abs. 8 BetrSichV) sowie die technischen Unterlagen wie VDE-Prüfprotokolle, Schaltpläne, elektrische Unterlagen und Konformitätserklärung. Dazu kommen Wartungsnachweise, Notfallplan und die Nachweise der Betriebskontrollen.",
  },
  {
    frage: "Können die Kosten auf Mieter umgelegt werden?",
    antwort: "Das ist eine kaufmännische Frage, keine Betreiberpflicht. Kosten des Betriebs eines Aufzugs können grundsätzlich zu den umlagefähigen Betriebskosten nach § 2 Nr. 7 BetrKV gehören. Maßgeblich sind der konkrete Leistungsumfang und der Mietvertrag. Verwaltungs-, Instandhaltungs- und Instandsetzungskosten sind nach § 1 Abs. 2 BetrKV keine Betriebskosten. Wir leisten keine Rechtsberatung.",
  },
];
