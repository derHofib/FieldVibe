---
name: fieldvibe-design
description: >
  Nachschlagewerk für das visuelle Design-System von FieldVibe "Graphit &
  Lime" (Aktionsfarbe Graphit hell / Lime dunkel mit --tint-on als Text darauf,
  Farbe nur für Status, Karten mit Haarlinie, Radien 9/14/16, sieben
  Seitentypen, neutrale Icon-Kacheln, Systemschrift). Tokens, Bausteine
  (Karte, EckdatenKachel, StatusSchritte, KpiKachel, Pillen, Buttons),
  Office-Rahmen, Feld-App, Dark Mode, Barrierefreiheit -- ausschließlich für
  frontend/src in diesem Repo (SocialCRM/FieldVibe). Vor JEDER neuen
  UI-Komponente, Seite, Karte, Button, Formularfeld oder Statusfarbe in diesem
  Frontend zuerst hier nachsehen, damit bestehende Muster wiederverwendet statt
  neu erfunden werden -- auch wenn nicht explizit nach "Design" gefragt wird,
  sondern nur "baue mir eine Seite für X" oder "füge einen Button/eine Karte für
  Y hinzu". Auch nützlich bei Fragen nach dem FieldVibe-Styleguide, der
  Icon-Farbe für einen neuen Bereich, Kontrast-/Barrierefreiheits-Konventionen
  oder Feld-App/Office-Unterschieden. Kein Ersatz für den separaten
  "design"-Skill (der baut Mockup-Canvases) -- dieser Skill ist reine Referenz
  für existierenden Code.
---

# FieldVibe Design-System (frontend/src) -- Graphit & Lime

Kompakte Arbeitsreferenz mit Code-Fundstellen. Ausführlich und mit
Zuordnungstabelle aller Seiten: `docs/DESIGN.md`. Bei Widerspruch gilt der
Code; Konventionen driften. Herleitung und Zielbilder: Konzept
`konzept-design-neu.md`, `screenshots/design-neu/quelle/style.css` (alle Werte)
und `gen.js` (Aufbau je Seite). Die Umstellung läuft in Etappen (A Tokens und
Bausteine erledigt; B Office-Rahmen, C Detailseiten, D Listen/Tabellen/
Formulare, E Feld-App, F Plan/Tafel/Kennzahlen/Portal/Login) -- bis dahin
tragen alte Seiten die neue Farbwelt mit altem Aufbau.

## Checkliste, bevor du etwas Neues baust

1. **Farbe nur für Status.** Status (Vorgang/Rechnung/Angebot) immer über die
   sechs `StatusKey`-Token (`components/apple/status.ts`), nie eigene Farbwahl.
   Kategorie-Icons sind neutral (`SymbolKachel`/`IconBadge`: Fläche `fill`, Icon
   `label2`). Kein Blau mehr für Buttons und Links.
2. **Aktionsfläche**: `bg-tint-solid` (oder `.btn-ap-primary`) **immer** mit
   `text-tint-on`, nie `text-white` -- im Dunkelmodus ist die Fläche Lime und die
   Schrift dunkel. Lime nie als Schrift auf hellem Grund (`acc-tx` ist der
   abgedunkelte Ton für Text auf `acc-soft`).
3. **Welcher Seitentyp?** Siehe `docs/DESIGN.md` (Liste mit Detail, Tabelle,
   Detailseite, Übersicht, Plan, Tafel, Formular) und die Zuordnungstabelle.
4. **Welcher Baustein?** Vor Neuem in der Tabelle unten nachsehen: `Karte`,
   `EckdatenKachel`, `StatusSchritte`, `KpiKachel`, `StatusPille`, `FilterChip`,
   `SegmentedControl`, `VerknuepfungsLink`.
5. **Genau eine gefüllte Hauptaktion** pro Ansicht (`.btn-ap-primary`), Rest
   `.btn-ap` oder `.btn-ap-ghost`; Icon-Buttons `.btn-ap-toolbar`.
6. **`.btn-touch` nötig?** Ja in der Feld-App (44 px Mindestziel), nein im
   Office-Desktop.
7. **Dark Mode**: Token wechseln automatisch (`.dark` definiert dieselben
   Variablen neu, kein `dark:`-Präfix nötig); trotzdem hell **und** dunkel
   ansehen. Keine Hex-Werte in Komponenten.
8. **Genau ein `<h1>` pro Seite**, innerhalb eines Landmarks (`<main>`).
9. **Schriftstufe**: benannte Klasse (`text-meta` ... `text-titel-desktop`), keine
   rohen `text-[Npx]`. Keine Versalien, kein `uppercase`/`tracking-wide`.
10. **Verknüpfung** (Kunde, Auftrag, Projekt, Vorgang): `VerknuepfungsLink`
    bzw. Klasse `.link-fein`, nicht farbig.
11. **Icon**: nur `lucide-react`, 16 px, `strokeWidth={1.75}`, nie Emoji.

## 1. Tokens (`frontend/src/index.css`)

Kein `tailwind.config.js`: Tailwind v4, `@theme static` in `index.css` (hell),
`.dark { }` darunter (dunkel). Namen stammen aus der Apple-Phase und blieben,
Werte folgen dem Konzept (`quelle/style.css`).

| Token | Rolle |
|---|---|
| `gbg` | Seitengrund (warmes Grau) |
| `panel` (= `insp`, `side`) | Inhaltsblatt, Seitenspalte; Sheets/Seitenpanel liegen darauf (`.ap-sheet-surface`) |
| `card` (= `cell`, `win`) | Karten, Zeilen, Formularflächen |
| `fill` / `fill2` | Neutrale Füllung dezent / kräftiger (solide Farben) |
| `label` / `label2` / `label3` | Text primär / sekundär / Meta, Platzhalter, Icons (alle ≥ 4,5:1) |
| `sep` / `sepstrong` | Haarlinie / Rand von Feldern, Buttons, Chips |
| `tint`, `tint-solid` | Aktionsfläche: hell Graphit, dunkel Lime; Fokus-Ring, Indikatoren |
| `tint-on` | Text und Icons **auf** Aktionsfläche |
| `tint-text` | = `label` (Altname für die ~200 Links/aktiven Texte, nicht mehr farbig) |
| `tintbg` = `acc-soft` | Gewählte Zeile / aktive Fläche (zartes Lime) |
| `acc`, `acc-tx`, `acc-soft`, `acc-line` | Akzent: Fläche, Text auf `acc-soft`, zarte Fläche, Strich/Punkt |
| `live`, `live-text`, `live-bg` | Läuft-Pille = Akzentwerte |
| `chart`, `chart2` | Diagramm Hauptreihe (Aktionsfarbe) / Vergleich (Grau) |
| `st-{key}`, `-bg`, `-dot` | Status Text / Fläche / Punkt |
| `tone-*` | Nur Namen für Aufrufer; `rose`/`emerald`/`amber` = Statusfarben, Rest `label2` |
| `origin-projekt` | Herkunft Projekt: neutral (Textfarbe) |
| `switch-on`, `switch-off`, `switch-thumb` | Schalter (an = Aktionsfarbe, Knopf an = `tint-on`) |
| `shadow-card` (`--shadow-card-value`) | Karte: Haarlinie als Ring |
| `shadow-float` (`--float`) | Schwebende Elemente (Leiste, Panel, Glas) |
| `glas`, `glas-rand`, `scrim`, `bar`, `menu` | Überlagerungen |

`tone-*-fill`, `tile-*` und `mono-grad-*` gibt es nicht mehr.

### Status

```ts
type StatusKey = "neu" | "geplant" | "arbeit" | "fehlt" | "erledigt" | "wartet";
```

`vorgangStatusZuToken()` bildet die sieben Vorgang-Status ab (`abgerechnet` ->
erledigt mit Label "Abgerechnet", `storniert` -> geplant, Mangel "Material
fehlt" -> `fehlt`). Hilfen in `status.ts`: `STATUS_PILLE_KLASSE` (Text+Fläche),
`STATUS_KREIS_KLASSE` (Punktfarbe als `text-*`), `STATUS_ZUSTAND_FLAECHE`
(Vollfläche), `statusDotFarbe()` (Rohwert für Mapbox/Canvas). Immer Punkt **und**
Text, nie Farbe allein.

### Typografie

Systemschrift. `tabular-nums` am `body`. Skala je Kontext; `.office-flaechen`
(Wrapper in `OfficeLayout`) überschreibt einzelne Stufen, daher folgen auch
geteilte Feld-Seiten in der Office-Shell automatisch der Office-Skala:

| Klasse | Feld/Portal | Office | Verwendung |
|---|---|---|---|
| `text-nav` | 10 | 10 | Navigationslabel |
| `text-meta` | 12 | 12 | Meta, Pillen, Tabellenköpfe |
| `text-sekundaer` | 13 | 13 | Sekundärtext, Buttons |
| `text-fliess` | 15 | 13,5 | Fließtext |
| `text-karte` | 14,5 | 14,5 | Kartentitel, Eckdaten-Wert |
| `text-zeile` | 17 | 14,5 | Listenzeilen, Sheet-Titel |
| `text-titel-mobil` | 22 | 22 | Titel Mobil, Kennzahlen |
| `text-titel-desktop` | 28 | **22** | Seitentitel |

Eingabefelder: Touch mindestens 16 px (iOS-Zoom), Office ab 768 px 13,5 px.
Abschnitts-/Spaltenköpfe: `text-meta`/`text-sekundaer font-semibold text-label3`.

### Radien

`--radius-ap-sm`/`-input` 9 (Buttons, Felder), `-md` 10, `-card`/`-tile` 14
(Karten), `-blatt` 16 (Inhaltsblatt, Seitenpanel), `-pill` 999. Eckdaten-Kachel
12 (`rounded-[12px]`). Kreise `rounded-full`.

## 2. Bausteine

`frontend/src/components/apple/` (Feld und Office), Rezepte in `index.css`.

| Baustein | Fundstelle | Hinweis |
|---|---|---|
| `.btn-ap`, `-primary`, `-ghost`, `-toolbar` | `index.css` | 32 px, Radius 9, Gewicht 550; Primär `tint-solid`+`tint-on`; Toolbar = quadratischer Icon-Button |
| `.btn-ap-capsule(-primary\|-secondary)` | `index.css` | 44 px, rund (große mobile Aktion; Feld-Etappe ersetzt) |
| `.card-ap` | `index.css` | 14 px, Ring `--shadow-card` |
| `.field-ap`, `Select` (`.select-ap`) | `index.css`, `Select.tsx` | 9 px, Rand `sepstrong`; `aria-invalid="true"` -> roter Rahmen + Statusfläche |
| `Feld`, `FELD_KLASSE`, `NEU_BUTTON_KLASSE` | `components/FormularFeld.tsx` | Label, Pflichtstern, Fehlertext (`role="alert"`) |
| `SearchField` | `SearchField.tsx` | `groesse="desktop"` 32 px / `"mobil"` 40 px |
| `SegmentedControl` | `SegmentedControl.tsx` | Ansichtsumschalter |
| `StatusPille`, `VorgangStatusPille`, `StatusBadge` | `StatusPille.tsx`, `components/` | 22 px, Punkt + Text; `StatusBadge` mappt `tone` auf Status |
| `LaeuftPille`, `LaeuftPunkt` | `LaeuftPille.tsx` | Läuft; Test prüft Text + Punkt + `motion-safe` |
| `FilterChip` | `FilterChip.tsx` | 30 px rund; aktiv Aktionsfarbe |
| `Monogramm` | `Monogramm.tsx` | neutral (`fill2`) |
| `SymbolKachel`, `IconBadge` | `SymbolKachel.tsx`, `components/IconBadge.tsx` | neutrale Kachel; Farb-Props wirkungslos |
| `Switch`, `AbhakKreis`, `StatusKreis` | gleichnamig | Schalter, Abhaken, Status-Kreis |
| `AbschnittskopfA`/`B`, `AbschnittsFusszeile` | `AbschnittsKopf.tsx` | normale Schreibung |
| `HerkunftZeile` | `Herkunft.tsx` | neutral, Symbol + Text; `verknuepft` |
| `VerknuepfungsLink` | `VerknuepfungsLink.tsx` | Link mit `.link-fein` + Pfeil |
| `Karte` | `Karte.tsx` | `titel?`, `aktion?`, `ebene?: "h2"\|"h3"`, `innen?`, `className?` |
| `EckdatenKachel` | `EckdatenKachel.tsx` | `icon`, `label`, `wert`, `zweiteZeile?`, `extra?`, `className?` |
| `StatusSchritte` | `StatusSchritte.tsx` | `schritte: string[]`, `aktuell: number`, `status?`, `ariaLabel?` |
| `KpiKachel`, `Sparklinie` | `KpiKachel.tsx` | `label`, `wert`, `trend?: {text, richtung, gut?}`, `trendText?`, `sparkline?`, `aktion?` |
| `GroupedList`, `Sheet`, `SeitenPanel`, `PulldownMenu` | `components/apple/` | Liste, Sheet (mobil unten, ab 768 px zentriert), Panel, Menü |
| `SeitenKopf`, `AnsichtUmschalter`, `KennzahlKarte`, `TabellenRahmen`, `Karte` | `office/OfficeUi.tsx` | Office-Vorläufer, bis Etappe C/D; neue Seiten nehmen die apple-Bausteine |

Tests der neuen Bausteine: `components/apple/Bausteine.test.tsx`.

**Cascade-Layer-Falle**: `.card-ap`/`.btn-ap` setzen Rand/Schatten als plain CSS
außerhalb jedes `@layer` und gewinnen damit gegen Tailwind-Utilities
(`border-*`/`ring-*`). Überschreibungen per Inline-`style` (Beispiel
`office/vorgaenge/VorgaengeRaster.tsx`).

## 3. Layout je Oberfläche

**Office** (`office/OfficeLayout.tsx`, Wrapper `.office-flaechen`): Zielrahmen
Variante B -- Icon-Schiene 68 px (vier Workspaces, unten Suche/Meldungen/Profil),
Spalte 212 px, Inhaltsblatt `panel` 16 px, Kopfzeile Titel + Anzahl links,
Umschalter/Meldungen/Hell-Dunkel/**eine** Hauptaktion rechts, Filterzeile mit
Pillen. "Im Blick" und "Läuft" nur mit vorhandenem Endpunkt. Kommt mit Etappe B;
bis dahin der bisherige Rahmen. Detail-Panels (`.office-panel`): eine Fläche mit
Haarlinien. Kein `.btn-touch`, keine PWA.

**Feld-App** (`components/FeldLayout.tsx`, mobil, PWA): schwebende Navigation
unten (vier Tabs, aktiver Tab Lime-Pille), `.btn-touch`, Fließtext 15 px. Die
Feld-App darf nicht schrumpfen; Feld-Varianten für Pille/Chip/Hauptaktion
(Mockup `feld-*`) kommen mit Etappe E.

**Super-Admin** (`components/Layout.tsx`): Office-Rahmen mit eigener Schiene.
**Kundenportal** (`components/PortalLayout.tsx`): schlanke Kopfzeile, Karten und
Pillen wie Office. **Anmeldung**: Markenfläche Graphit links, Formular rechts.

Hostname-Weiche (`office/hostname.ts`): `istOfficeHost()`; lokal `?office=1`.

## 4. Dark Mode

Pflicht. `ThemeContext.tsx` (hell/dunkel/automatisch, `ui.appearance`),
`.dark` auf `<html>`. Prüfen: Text auf Aktionsfläche `text-tint-on`; Lime nur
dunkel als Text; Glas (`.glas-flaeche`) nur für die globale Suche.

## 5. Barrierefreiheit

- Ein `<h1>` pro Seite in einem Landmark (FeldLayout liefert ein `sr-only`-`<h1>`).
- Text 4,5:1, Ränder/Icons 3:1 für neue Paare prüfen; `sepstrong` (≈ 1,5:1) und
  weiße Haken auf `st-erledigt-dot` liegen als Konzeptwerte darunter (siehe
  `docs/DESIGN.md`, "Was offen bleibt").
- Farbe nie allein (Status = Punkt + Text; Herkunft = Symbol + Text).
- Fehler am Feld: `Feld` mit `role="alert"`, `aria-invalid`, `aria-describedby`.
- Portal (BFSG): Primär `.btn-ap-primary`, nie `bg-st-*-dot` mit weißem Text.
- Bulk-`sed` über Klassen: Zahlen-Alternativen mit `\b` abschließen.
- Axe-Specs: `frontend/e2e/apple-redesign.spec.ts`, `e2e/portal-a11y.spec.ts`
  (Chromium, brauchen Dev-Stack).

## 6. Formulare und Interaktion

Native `<select>` nur über `Select`; lange Listen `SearchableSelect`. Anlegen:
`NEU_BUTTON_KLASSE` + `AnlegenPanel`. Bestätigen: `useBestaetigung()` (nicht
destruktiv = Aktionsfarbe, destruktiv rot). Rückmeldung: `useToast()`. Zustände:
`SkeletonList`/`DetailSkeleton`, `EmptyState`, `FehlerZustand`,
`KeinZugriff`/`NichtGefunden`. Liste/Übersicht: `SearchField` +
`useDebouncedValue`, `FilterChip`/`SegmentedControl`/`Select`, Gruppieren über
`components/filter/GruppierenMenue.tsx`, Löschen im `AktionsMenue`. Details und
Begründungen: `docs/DESIGN.md`, Abschnitte "Interaktionsmuster" und
"Listenmuster".

Whiteboard/Board-Knoten (`office/boards/nodes/*`, `pages/feld/boards/*`):
Nutzerinhalt, bleibt unangetastet; nur Werkzeugleisten folgen dem Konzept.

## 7. Was offen bleibt

Siehe `docs/DESIGN.md`, Abschnitt "Was offen bleibt": Etappen B bis F,
Rest-Palettenfarben, nicht umgesetzte Backend-Punkte (Kartenausschnitt, Sollzeit
am Vorgang, Zähler "Im Blick", Karte "Läuft", "Zuletzt besucht").
