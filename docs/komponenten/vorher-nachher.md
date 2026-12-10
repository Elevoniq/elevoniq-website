# Komponente: Vorher-Nachher-Produktdemonstration (`eiq-ba`)

Zeigt, wie ein Kundendokument (Prüfbericht, Wartungsvertrag, Angebot) im ELEVATOR HUB® zu einer strukturierten Auswertung wird. Erster Einsatz: `/einzelleistungen/pruefbericht-check/`. Bis zur Lieferung der echten HUB-Bilder ist der Bereich **nicht** auf der Seite; das fertige Markup liegt in `docs/komponenten/vorlagen/pruefbericht-check-vorher-nachher.html` (wird nicht ausgeliefert).

- Styles: `assets/css/style.css`, Abschnitt „Komponente: Vorher-Nachher-Produktdemonstration“
- Skript: `assets/js/before-after.js` (Vergrößerung, Produktionsschutz für Platzhalter)
- Release-Prüfung: `npm run check:release`
- Layout: ab 901 px nebeneinander (Vorher · Verbindung · Nachher), darunter untereinander

## Konfiguration je Leistungsseite

Alle Inhalte stehen im Markup der jeweiligen Seite (statisches HTML, für Suchmaschinen sichtbar). Je Seite anpassen:

| Feld | Element | Beispiel Prüfbericht-Check |
|---|---|---|
| Anker | `section.eiq-ba[id]` | `beispielergebnis` |
| Eyebrow | `.section-eyebrow` | Vom Dokument zur Auswertung |
| Überschrift | `h2.eiq-ba__title` (mit `id` für `aria-labelledby`) | Aus Ihrem Prüfbericht wird ein konkreter Maßnahmenplan. |
| Unterüberschrift | `p.eiq-ba__lead` | Wir machen komplexe Prüfberichte verständlich … |
| Bild Vorher | `.eiq-ba__panel--before .eiq-ba__media` | Original-Prüfbericht, Mängel und Fristen markiert |
| Bild Nachher | `.eiq-ba__panel--after .eiq-ba__media` | Auswertung im ELEVATOR HUB® |
| Alternativtexte | `img[alt]`, Zoom-Titel `data-eiq-ba-title` | beschreiben, was zu sehen ist |
| Bildunterschriften | `figcaption.eiq-ba__caption` | Original-Prüfbericht / Auswertung im ELEVATOR HUB® |
| Verbindung | `.eiq-ba__bridge-text` | Auswertung im ELEVATOR HUB® |
| Nutzenargumente (3) | `li.eiq-ba__benefit` mit `h3` + `p` | Mängel verstehen · Fristen erkennen · Maßnahmen planen |
| CTA | `.eiq-ba__cta a` (Ziel: Upload-Formular der Seite) | Eigenen Prüfbericht kostenlos auswerten → `#pruefbericht-formular` |
| Tracking | `data-pb-cta` bzw. seitenspezifisches CTA-Attribut | `vorher-nachher` |

Skript einbinden: `<script src="../../assets/js/before-after.js" defer></script>` (Pfad je Seitentiefe).

## Vorlage für echte Bilder (ersetzt den Platzhalter)

```html
<button type="button" class="eiq-ba__media"
        data-eiq-ba-full="/assets/img/demo/pruefbericht-hub-2400.webp"
        data-eiq-ba-title="Auswertung im ELEVATOR HUB® (Demo-Aufzug)">
  <picture>
    <source type="image/avif" srcset="/assets/img/demo/pruefbericht-hub-800.avif 800w, /assets/img/demo/pruefbericht-hub-1600.avif 1600w" sizes="(max-width: 900px) 100vw, 560px">
    <source type="image/webp" srcset="/assets/img/demo/pruefbericht-hub-800.webp 800w, /assets/img/demo/pruefbericht-hub-1600.webp 1600w" sizes="(max-width: 900px) 100vw, 560px">
    <img src="/assets/img/demo/pruefbericht-hub-1600.jpg" width="1600" height="1200"
         alt="Auswertung im ELEVATOR HUB: drei Mängel mit Einstufung der Prüfstelle, Fristen und empfohlenen nächsten Schritten"
         loading="lazy" decoding="async">
  </picture>
  <span class="eiq-ba__zoom-hint" aria-hidden="true">Vergrößern</span>
</button>
```

Den Platzhalter (`div.eiq-ba__placeholder[data-eiq-ba-placeholder]`) dabei vollständig entfernen.

## Bildvorgaben

| Zweck | Format | Breite | Zielgröße |
|---|---|---|---|
| Vorschau (srcset) | AVIF + WebP, JPG als Fallback | 800 und 1600 px | ≤ 150 KB (800 px), ≤ 300 KB (1600 px) |
| Vergrößerung (`data-eiq-ba-full`) | WebP | 2400 px | ≤ 600 KB |

- Seitenverhältnis Vorher und Nachher gleich, bevorzugt 4:3; `width`/`height` am `img` setzen (kein Layoutsprung).
- Nur `loading="lazy"` und `decoding="async"` (die Komponente liegt unterhalb des Hero).
- Anonymisierung: keine Kundennamen, Adressen, Fabriknummern, Personen, E-Mail-Adressen, Preise von Wartungsfirmen; bevorzugt ein eigener Demo-Aufzug im HUB.
- Nur echte, aktuelle HUB-Ansichten. Keine nachgebauten oder geplanten Funktionen zeigen.

## Platzhalter

Bis echte Bilder vorliegen, zeigt die Komponente gekennzeichnete Platzhalter (`data-eiq-ba-placeholder`). Sie dürfen nicht produktiv erscheinen:

1. `npm run check:release` bricht ab, solange Platzhalter im Repository stehen (vor jedem Merge ausführen).
2. Zusätzlich blendet `before-after.js` auf `elevoniq.de` eine Komponente mit Platzhaltern aus (Absicherung, falls doch gemergt).

## Wieder einbauen (Prüfbericht-Check)

1. Vorlage vor `<!-- KUNDENNUTZEN -->` einfügen, Platzhalter durch die Bildvorlage oben ersetzen.
2. `before-after.js` einbinden.
3. Hero-Link „Was Sie erhalten“ (`#nutzen`) wieder auf `#beispielergebnis` / „So sieht das Ergebnis aus“ stellen.
4. Kundennutzen-Abschnitt kürzen (überschneidet sich mit den drei Nutzenargumenten).
5. `npm run check:release`, `npm test`, `npm run test:e2e`.

## Weitere Einsätze

Vorgesehen für Vertragscheck, Angebotsprüfung, Price-Check und weitere HUB-Leistungen. Je Einsatz: Texte, Bilder und CTA-Ziel anpassen; Aussagen nur zu Funktionen, die der HUB tatsächlich bietet.
