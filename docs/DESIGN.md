# UI/Design-Richtlinien — Graphit & Lime

Verbindliches Design-System der App (Feld-App, Office, Super-Admin,
Kundenportal), freigegeben am 30.11.2026. Löst das Apple-Blau-Design
("UI-Redesign Apple-Stil", `docs/ui-redesign/`) ab. Herleitung und
Zielbilder und Werte: Konzept `konzept-design-neu.md`, Bilder und
HTML-Quelle in `screenshots/design-neu/` (dort `quelle/style.css` mit allen
Werten, `quelle/gen.js` mit dem Aufbau jeder Seite); Arbeitsbrief
`.claude/design-neu-brief.md`. Bei neuen UI-Elementen zuerst hier nachsehen, danach im
`fieldvibe-design`-Skill (gleicher Inhalt, mit Code-Fundstellen).

Die Umstellung läuft in Etappen (A Tokens und Bausteine, B Office-Rahmen,
C Detailseiten, D Listen/Tabellen/Formulare, E Feld-App, F Plan/Tafel/
Kennzahlen/Portal/Login). Dieses Dokument beschreibt den Zielzustand; was
je Etappe noch aussteht, steht unter "Was offen bleibt".

## Grundregeln

| Thema | Regel |
|---|---|
| Aktionsfarbe | Hell: Graphit `#16181A` mit weißer Schrift. Dunkel: Logo-Lime `#D4FF3B` mit dunkler Schrift. Kein Blau mehr für Buttons und Links. Text auf gefüllter Aktionsfläche immer `text-tint-on`, nie `text-white` |
| Farbe | Farbe trägt nur **Status**. Sechs Status (Neu blau, Geplant grau, In Arbeit orange, Wartet violett, Erledigt grün, Fehlt/Überfällig rot). Kategorie-Icons sind neutral |
| Lime | Markiert "aktiv" und "läuft": aktiver Menüeintrag (Strich), gewählte Zeile (zarte Fläche `acc-soft`), Läuft-Pille. Auf Hell nie als Schriftfarbe auf Weiß (dort `acc-tx`, abgedunkelt) |
| Flächen | Drei Ebenen: Hintergrund `gbg` (warmes Grau), Inhaltsblatt `panel`, Karte `card`. Karten: 14 px Radius, Haarlinie statt Schatten |
| Schrift | Systemschrift. Seitentitel Office 22 px, Kartentitel 14,5, Fließtext Office 13,5, Meta 12. Keine Versalien in Abschnittsköpfen. Zahlen mit festen Ziffernbreiten (`tabular-nums` am `body`) |
| Radien | Felder und Buttons 9 px, Karten 14 px, Inhaltsblatt 16 px, Pillen rund |
| Icons | `lucide-react`, 16 px, Strichstärke 1,75, nie Emoji. Kategorie-Icons in neutralen Kacheln |
| Diagramme | Eine Reihe in Aktionsfarbe (`chart`), Vergleich in Grau (`chart2`). Mehrfarbig nur, wenn Status gezeigt wird |
| Verknüpfungen | Namen von Kunden, Aufträgen, Projekten sind Text mit feiner Unterstreichung und Pfeil (`.link-fein`, `VerknuepfungsLink`), nicht farbig |
| Dark Mode | Pflicht für jede Seite, kein Opt-out |
| Farben im Code | Nur über Tokens, keine Hex-Werte in Komponenten (Ausnahme: Canvas/Karten-APIs, siehe `statusDotFarbe`) |

## Tokens (`frontend/src/index.css`)

Die Token-**Namen** stammen aus der Apple-Phase und sind geblieben
(hunderte Verwendungen), die **Werte** folgen dem Konzept. Hell im
`@theme static`-Block, Dunkel im `.dark`-Block darunter; kein `dark:`-
Präfix pro Klasse nötig. `static`, damit auch nur per `var()` gelesene
Token (`--chart`, `--float`) immer ausgegeben werden.

| Token (Tailwind) | Konzept-Name | Bedeutung |
|---|---|---|
| `gbg` | `--bg` | Seitengrund, warmes Grau (hell `#F0F0EC`, dunkel `#0B0C0D`) |
| `panel` / `insp` / `side` | `--panel` | Inhaltsblatt, Seitenspalte, Sheets/Seitenpanel (`.ap-sheet-surface`) |
| `card` / `cell` / `win` | `--card` | Karten, Zeilen, Formularflächen |
| `fill` / `fill2` | `--fill`/`--fill2` | Neutrale Füllung (Chips, Hover, Spuren), dezent / kräftiger. Solide Farben, keine Alpha-Overlays |
| `label` / `label2` / `label3` | `--tx`/`--tx2`/`--tx3` | Text primär / sekundär / Meta, Platzhalter, Icons |
| `sep` / `sepstrong` | `--line`/`--line2` | Haarlinie (Listen, Tabellen) / Rand von Feldern, Buttons, Chips |
| `tint` / `tint-solid` | `--pri` | Aktionsfläche: hell Graphit, dunkel Lime. Auch Fokus-Ring und Indikatoren |
| `tint-on` | `--pri-tx` | Text und Icons **auf** Aktionsfläche (weiß / `#12140C`) |
| `tint-text` | `--tx` | Links und aktive Texte: normale Textfarbe, nie farbig (Altname, bleibt für die ~200 Verwendungen) |
| `tintbg` / `acc-soft` | `--acc-soft` | Gewählte Zeile, aktive Fläche (zartes Lime) |
| `acc` / `acc-tx` / `acc-soft` / `acc-line` | `--acc*` | Akzent: Fläche, Text auf `acc-soft` (hell Oliv `#466200`, dunkel Lime), zarte Fläche, Strich/Punkt |
| `live` / `live-text` / `live-bg` | Akzentwerte | Läuft-Pille, identisch zu `acc-line`/`acc-tx`/`acc-soft` |
| `chart` / `chart2` | `--chart`/`--chart2` | Diagramm Hauptreihe (Aktionsfarbe) / Vergleich (Grau) |
| `st-{key}` / `-bg` / `-dot` | `--neu-t/-b/-d` usw. | Status Text / Fläche / Punkt, Schlüssel `neu geplant arbeit wartet erledigt fehlt` |
| `tone-*` | — | Nur noch Namen für `IconBadge`/`StatusBadge`-Aufrufer; `rose`/`emerald`/`amber` zeigen Statusfarben, alle anderen `label2` |
| `origin-projekt` | — | Herkunft Projekt: Textfarbe (neutral), Einzelvorgang `label2` |
| `switch-on` / `switch-off` / `switch-thumb` | — | Schalter: an = Aktionsfarbe, Knopf an = `tint-on` |
| `--shadow-card-value` (`shadow-card`) | `--shadow` | Karte: Haarlinie als Ring plus kaum sichtbarer Schatten |
| `--float` (`shadow-float`) | `--float` | Schwebende Elemente: Leiste, Panel, Glas-Fenster |
| `glas`, `glas-rand`, `scrim`, `bar`, `menu` | — | Glas und Überlagerungen, nur im Farbton nachgezogen |

Kontraste (WCAG AA, geprüft): Text auf `gbg`/`panel`/`card`/`fill` ≥ 4,5:1
(`label3` ist dafür gegenüber dem Mockup abgedunkelt bzw. aufgehellt),
Statustexte auf ihrer Fläche ≥ 5,6:1, `tint-on` auf Aktionsfläche ≥ 16:1.
Ränder (`sepstrong` ≈ 1,5:1) liegen unter den 3:1 der WCAG-Regel für
Bedienelement-Grenzen; das ist der Wert des Konzepts und entspricht dem
bisherigen Stand. Weißer Text/Haken auf `st-erledigt-dot` (2,8:1) und
`st-arbeit-dot` (2,3:1) erreicht keine 3:1.

Fokus-Ring app-weit: `outline: 2px solid var(--tint)` (Graphit / Lime).

### Status (`components/apple/status.ts`)

`Vorgang.status` hat 7 echte Werte, abgebildet auf sechs Status-Token:

| Vorgang.status | Token | Farbe |
|---|---|---|
| `neu` | `neu` | Blau |
| `geplant` | `geplant` | Grau |
| `in_arbeit` | `arbeit` | Orange |
| `wartet_kunde` | `wartet` | Violett |
| `abgeschlossen` | `erledigt` | Grün |
| `abgerechnet` | `erledigt` | Grün (Label bleibt "Abgerechnet") |
| `storniert` | `geplant` | Grau (Titel durchgestrichen) |
| Mangel "Material fehlt" | `fehlt` | Rot |

Immer über `vorgangStatusZuToken()` mappen, nie lokale Kopien. Status-Anzeige
trägt **immer** Punkt und Text, Farbe nie allein. Vollflächen (Balken,
Plan-Blöcke): `STATUS_ZUSTAND_FLAECHE`.

### Typografie

Systemschrift (`--font-sans`). Benannte Stufen, keine rohen `text-[Npx]`
(Ausnahmen: Avatar-Initialen, SVG-Beschriftungen, Druck-HTML, Board-Knoten).
Die Skala gilt je Kontext; `.office-flaechen` überschreibt einzelne Stufen,
daher folgen auch geteilte Feld-Seiten in der Office-Shell automatisch der
Office-Skala.

| Klasse | Feld-App / Portal | Office (`.office-flaechen`) | Verwendung |
|---|---|---|---|
| `text-nav` | 10 px | 10 px | Navigationslabel |
| `text-meta` | 12 px | 12 px | Meta, Pillen, Zeitstempel, Tabellenköpfe |
| `text-sekundaer` | 13 px | 13 px | Sekundärtext, Buttons, Labels |
| `text-fliess` | 15 px | 13,5 px | Fließtext |
| `text-karte` | 14,5 px | 14,5 px | Kartentitel, Eckdaten-Wert |
| `text-zeile` | 17 px | 14,5 px | Listenzeilen, Sheet-Titel |
| `text-titel-mobil` | 22 px | 22 px | Titel Mobil, Kennzahlen |
| `text-titel-desktop` | 28 px | **22 px** | Seitentitel (Office 22, Feld-Hauptseite 28) |

Eingabefelder: auf Touch mindestens 16 px (iOS-Zoom); im Office ab 768 px
Breite 13,5 px. Abschnitts- und Spaltenköpfe in normaler Schreibung (11,5–13 px,
`font-semibold`, `text-label3`), kein `uppercase`, kein `tracking-wide`.
Kennzahlen groß: 28 px `font-semibold` mit `tracking-[-0.025em]`.

### Radien

`--radius-ap-sm` und `-input` 9 px (Buttons, Felder) · `-md` 10 px (kleine
Innenflächen) · `-card` und `-tile` 14 px · `-blatt` 16 px (Inhaltsblatt,
Seitenpanel) · `-pill` 999 px. Eckdaten-Kacheln und Eingabefelder im Editor
dürfen 12 px nutzen (`rounded-[12px]`, wie `.eck` im Mockup). Echte Kreise
(Avatare, Zähler, `AbhakKreis`) `rounded-full`.

## Icons

Ausschließlich `lucide-react`, 16 px (Kachel-Icons 0,57 × Kachelgröße),
`strokeWidth` 1,75. Kategorie-Icons sitzen in neutralen Kacheln: Fläche
`fill`, Icon `label2` (`SymbolKachel` 29 px, `IconBadge` 28/36 px, Radius 9).
Die Farb-Props (`farbe`, `tone`) bleiben aus Kompatibilität erhalten und
wirken nicht mehr. Farbige Icons nur, wenn sie Status tragen. Gestrichelt nur
für Ablageflächen (Drop-Zonen, Platzhalter).

## Bausteine

`components/apple/` (Feld und Office), CSS-Rezepte in `index.css`.

| Baustein | Datei | Beschreibung |
|---|---|---|
| Button | `.btn-ap` / `-primary` / `-ghost` / `-toolbar` | 32 px, Radius 9, Gewicht 550. Sekundär mit Rand `sepstrong`, Primär gefüllt (`tint-solid` + `tint-on`), Ghost ohne Rand, Toolbar quadratisch (Icon) |
| `.btn-ap-capsule(-primary\|-secondary)` | `index.css` | 44 px, rund, für große mobile Aktionen (Feld, Etappe E ersetzt sie durch die Feld-Hauptaktion) |
| `.card-ap` | `index.css` | Karte 14 px, Ring statt Schatten |
| `.field-ap`, `Select` | `index.css`, `Select.tsx` | Feld 9 px, Rand `sepstrong`; `aria-invalid="true"` = roter Rahmen + Statusfläche, Text darunter über `Feld` |
| `SearchField` | `SearchField.tsx` | 32 px (mobil 40), Rand `sepstrong`, Platzhalter `label3` |
| `SegmentedControl` | `SegmentedControl.tsx` | Ansichtsumschalter: Spur `fill2` (dunkel `fill`), aktives Segment als Karte |
| `StatusPille`, `VorgangStatusPille`, `StatusBadge` | `StatusPille.tsx` u. a. | 22 px, rund, Punkt + Text in Statusfarbe |
| `LaeuftPille`, `LaeuftPunkt` | `LaeuftPille.tsx` | Läuft-Pille in Akzentwerten, Punkt mit Halo, pulsiert nur `motion-safe` |
| `FilterChip` | `FilterChip.tsx` | 30 px, rund, Rand; aktiv gefüllt in Aktionsfarbe, Zähler fett |
| `Monogramm` | `Monogramm.tsx` | Avatar neutral (`fill2`, Initialen `label2`) |
| `Switch`, `AbhakKreis`, `StatusKreis` | gleichnamig | Schalter in Aktionsfarbe, Abhak-Kreis, Status-Kreis |
| `AbschnittskopfA`/`B`, `AbschnittsFusszeile` | `AbschnittsKopf.tsx` | Gruppenköpfe in normaler Schreibung |
| `HerkunftZeile` | `Herkunft.tsx` | Projekt neutral mit Ordner-Symbol, Einzelvorgang leiser; optional `verknuepft` |
| `VerknuepfungsLink` | `VerknuepfungsLink.tsx` | `Link` mit `.link-fein` und Pfeil (Kunde/Auftrag/Projekt/Vorgang) |
| **`Karte`** | `Karte.tsx` | Karte mit optionaler Kopfzeile: `titel`, `aktion` (rechts), `ebene` (`h2`/`h3`), `innen` (false für randlose Tabellen), `className` |
| **`EckdatenKachel`** | `EckdatenKachel.tsx` | Icon + Label (12 px), Wert (14,5 px fett, tabellarisch), zweite Zeile `label3`; Props `icon`, `label`, `wert`, `zweiteZeile?`, `extra?` (ersetzt zweite Zeile, z. B. Balken). Raster `grid-cols-3 gap-2.5` |
| **`StatusSchritte`** | `StatusSchritte.tsx` | Fortschritt in n Schritten: `schritte: string[]`, `aktuell: number` (Index), `status?` (Farbe des aktuellen). Erledigte in Aktionsfarbe, offene `fill2`, `<ol>` mit `aria-current="step"` |
| **`KpiKachel`** | `KpiKachel.tsx` | Kennzahl: `label`, `wert`, `trend?: {text, richtung: "auf"\|"ab", gut?}`, `trendText?`, `sparkline?: number[]`, `aktion?`. Plus `Sparklinie` (Linie in `chart`) |
| `GroupedList`, `Sheet`, `PulldownMenu`, `SeitenPanel` | gleichnamig | Gruppierte Liste, Sheet (mobil unten, ab 768 px zentriert), Pulldown, Seitenpanel |
| `SeitenKopf`, `AnsichtUmschalter`, `Karte`, `KennzahlKarte`, `TabellenRahmen` | `office/OfficeUi.tsx` | Office-Vorläufer. Die `Karte` dort bleibt bis Etappe C/D; neue Seiten nehmen `components/apple/Karte`, `EckdatenKachel`, `KpiKachel` |

**Cascade-Layer-Falle**: `.card-ap`/`.btn-ap` setzen Rand/Schatten als
plain CSS außerhalb jedes `@layer`; das gewinnt gegen Tailwind-Utilities
(`border-*`/`ring-*`). Farb-/Rand-Überschreibungen dort per Inline-`style`
(Beispiel `office/vorgaenge/VorgaengeRaster.tsx`, Auswahl-Ring).

## Seitenrahmen Office (Variante B)

Icon-Schiene mit Spalte (Etappe B). Variante A (dunkle schwebende Leiste)
liegt nur als Alternative in `screenshots/design-neu/menue/`.
Umsetzung: `components/rahmen/Rahmen.tsx` (Rahmen, Schiene, Spalte, Spaltenein-
träge; gemeinsam mit dem Super-Admin), `office/OfficeLayout.tsx`,
`office/LaeuftKarte.tsx`, Glocke und Hell/Dunkel im Seitenkopf in
`office/SeitenKopfSymbole.tsx`. Seiten ohne `SeitenKopf` (geteilte Feld-Seiten)
erreichen Meldungen über die Schiene und Hell/Dunkel über das Benutzermenü.

- **Schiene links (68 px)**: vier Workspaces Operativ, Sales, Finanzen,
  Verwaltung; unten Suche, Meldungen, Profil. Aktiv: Kachel in Aktionsfarbe.
- **Spalte (212 px)**: Einträge des gewählten Workspace; aktiv = Karte mit
  Lime-Strich links (`acc-line`, 3 px). Oben optional "Im Blick" mit Zählern,
  unten Karte mit laufender Zeit; beides nur, wo ein vorhandener Endpunkt
  die Zahl liefert, sonst weglassen (keine Fake-Daten). Die vier Zahlenkacheln
  der alten Seitenleiste entfallen.
- **Hauptfläche**: Inhaltsblatt `panel` mit 16 px Radius und Ring auf dem
  Seitengrund `gbg`.
- **Kopfzeile jeder Seite**: Titel mit Anzahl links; rechts Ansichtsumschalter,
  Meldungen, Hell/Dunkel und genau **eine** gefüllte Hauptaktion. Keine leere
  Kopfleiste.
- **Filterzeile**: Pillen für Schnellfilter mit Zahl, "Filter", rechts Gruppieren
  und Ansichten; Funktion unverändert.

## Die sieben Seitentypen

| Typ | Aufbau | Vorbild |
|---|---|---|
| 1 Liste mit Detail | Gruppierte Liste links (360–390 px), rechts die Informationsansicht | `office-vorgaenge`, `office-postfach` |
| 2 Tabelle | Optional Kennzahl-Kacheln, Filterzeile, Tabelle in einer `Karte`, Mehrfachauswahl mit schwebender Leiste | `office-kunden`, `office-rechnungen` |
| 3 Detailseite | Pfad, Titel mit Aktionen, Eckdaten-Kacheln, Reiter, zwei Spalten mit Karten | `office-vorgang-detail`, `office-kunde-profil` |
| 4 Übersicht | `KpiKachel`-Reihe, darunter Diagramm-Karten im 4er-Raster | `office-kennzahlen` |
| 5 Plan | Zeitraster, Mitarbeiter als Zeilen, Blöcke in Statusfarbe, Ablage "Ungeplant" links | `office-dispo` |
| 6 Tafel | Spalten je Status, Karten mit Fortschritt | `office-projekte` |
| 7 Formular | Reiter, Karten je Themenblock, zweispaltige Felder, Speichern-Leiste unten | `office-firmendaten`, `office-anlegen-panel` |

**Informationsansicht eines Vorgangs** (Typ 1 und 3): 1. Pfad Projekt › Auftrag
über dem Titel. 2. Statuskarte: Status, Läuft-Pille, `StatusSchritte`, daneben die
nächste Aktion. 3. Sechs `EckdatenKachel` (Zugewiesen, Fällig, Priorität, Zeit,
Termin, Positionen), jede mit erklärender zweiter Zeile. 4. Karte "Beschreibung
und Tätigkeiten", Karte "Ort und Kontakt". Dieselben Bausteine nutzt das
Kundenprofil, damit sich alle Detailseiten gleich lesen.

### Zuordnung der Office-Seiten

| Seite | Typ | Anmerkung |
|---|---|---|
| Vorgänge | 1 | Kanban-Ansicht Typ 6, Tabelle Typ 2 |
| Vorgang (ganze Seite) | 3 | Verlauf als rechte Spalte |
| Vorgangsanfragen | 1 | wie Vorgänge, Aktion "Annehmen" in der Statuskarte |
| Postfach | 1 | verknüpfter Vorgang als Karte über der Nachricht |
| Telefonate | 1 | Rückruf-Fälligkeit wie "Fällig" |
| Meine Aufgaben | 1 | Gruppen wie bisher |
| Meldungen, Highlights | 1 | ohne Detailspalte, nur Liste |
| Kundenverwaltung | 2 | Typ steht unter dem Namen statt in eigener Spalte |
| Kunde, Partner, Standort, Anlage | 3 | Eckdaten-Kacheln je Entität |
| Partner & Nachunternehmer | 2 | |
| Material, Prüfmittel | 2 | "bald fällig" als Status-Pille |
| Aufträge | 2 | Detail Typ 3 |
| Projekte | 6 | Tabelle Typ 2, Zeitplan Typ 5 |
| Zeitpläne | 5 | Zeilen sind Aufgaben statt Mitarbeiter |
| Dispo | 5 | |
| Abwesenheiten, Team-Zeiten | 5 | gestreifte Blöcke für Abwesenheit |
| Arbeitszeit | 2 | Monatsliste, Summenkacheln oben |
| Zeiten buchen | 2 | Gruppenzeilen, Sammelaktion in schwebender Leiste |
| Rechnungen & Angebote | 2 | Summenkacheln oben, Reiter für Angebote, Abschläge, Daueraufträge |
| Rechnung, Angebot (Detail) | 3 | Positionen als Tabelle in einer Karte |
| Rechnungseingang | 1 | Vollbild mit Beleg neben den Daten bleibt |
| Buchhaltung | 2 | |
| Leistungsverzeichnis | 2 | Detail Typ 3 |
| Kennzahlen | 4 | |
| Boards | frei | nur Werkzeugleisten folgen dem Konzept; Inhalte (Sticky-Notes, Rahmen) bleiben Nutzerinhalt |
| Organigramm | frei | Knoten als Karten im neuen Stil |
| Nutzer verwalten | 2 | |
| Account-Typen & Rechte | 7 | Rechte-Matrix als Tabelle in einer Karte |
| Firmendaten & Integrationen | 7 | |
| Formulare | 2 | Baukasten Typ 7 mit Vorschau rechts |
| Anlagen-Zusatzfelder | 7 | |
| Datenimport | 7 | Schritte als Statuskarte |
| Protokoll, KI-Aktivität | 2 | |
| Papierkorb | 2 | |
| Profil | 7 | |
| Anlegen (jede Seite) | 7 | Seitenpanel mit Scrim, siehe `office-anlegen-panel` |
| Globale Suche | bleibt | Glas-Fenster, Farben angepasst |

## Feld-App (mobil, PWA)

- **Rahmen**: schwebende Navigation unten mit vier Tabs (Heute, Vorgänge,
  Projekte, Mehr), aktiver Tab als Lime-Pille (`acc`); runde Knöpfe oben rechts.
  Genau ein `<h1>` pro Seite innerhalb von `<main>` (`FeldLayout`, `sr-only`
  wo die Seite keinen sichtbaren hat).
- **Heute**: Begrüßung, Karte mit laufender Zeit, Filter, Vorgänge als Karten mit
  genau einer Hauptaktion.
- **Vorgang**: Status, Titel, vier Schnellaktionen (Anrufen, Route, Foto, Notiz),
  Ort und Kontakt als Liste, feste Hauptaktion unten.
- **Listen**: Suche, Filter, gruppierte Liste; gilt auch für Material, Prüfmittel,
  Aufgaben, Projekte. "Zuletzt besucht" entfällt (kein Backend).
- **Formular**: große Felder, Auswahl als Pillen, feste Aktion unten; gilt für
  alle Anlegen-Sheets.
- **Mehr**: Profilkarte, Kacheln für Arbeit, Liste für Kommunikation und App.
- **Auswertung**: eine große Zahl, Balken je Tag, vier Kacheln.
- Die Feld-App schrumpft nicht: Skala siehe Typografie-Tabelle (Fließtext 15 px,
  Listenzeile 17 px, Titel 28 px), Touch-Ziele `.btn-touch` (44 px).
- **Feld-Bausteine** (Etappe E, `components/feld/`): `FeldSeitenkopf` (h1 28 px,
  optional Überzeile, runde Knöpfe), `RundKnopf` (44 px Tippfläche), `FeldHauptaktion`
  (54 px, fest unten, `mitNav` über der Leiste), `FeldListe` (`FeldAbschnitt`,
  `FeldKartenListe`, `FeldZeile`, `FeldKachel`, `FeldZaehler`), `PillenAuswahl`
  (Auswahl aus wenigen Optionen statt Select/Segment), `LaufendeZeitKarte`.
  Feld-Größen der vorhandenen Bausteine über `groesse="feld"`: `StatusPille`/
  `LaeuftPille` 24 px, `FilterChip` 36 px (aktiv invertiert, `bg-label text-gbg`),
  `SearchField` 44 px. Feld-Karten `card-feld` (18 px). Die Office-Größen bleiben.
- **Navigation**: `BottomNav` schwebt (66 px, 24 px Radius, Glas), aktiver Tab als
  Pille in `acc` mit `acc-on` (Token für Schrift auf Akzentfläche), Verlauf darüber.
  Unterseiten gehören zu einem Tab (Vorgang zu "Vorgänge", Kunden/Material/
  Arbeitszeit zu "Mehr").
- **Sheet** (`components/apple/Sheet.tsx`): in der Feld-App Klasse `sheet-feld`
  (nur `!istOfficeHost()`): Felder 52 px/14 px Radius (auch Formulare mit
  einzeln gesetzten Tailwind-Klassen), letzter gefüllter Knopf des Formulars klebt
  unten, oder explizit über die Prop `aktion`. Office-Dialog unverändert.
- Mockup-Teile ohne Backend fehlen bewusst: "Zuletzt besucht", Zähler "offen"
  je Kunde, Sollzeit/Überstunden-Saldo in "Meine Woche".

## Kundenportal und Anmeldung

- **Portal** (`components/PortalLayout.tsx`, `/portal/*`): schlanke Kopfzeile mit
  dem Namen des Betriebs, aktueller Auftrag mit `StatusSchritte`, nächster Termin,
  offene Rechnung, Anlagen. Gleiche Karten und Pillen wie im Office. BFSG-Regeln
  siehe Barrierefreiheit.
- **Anmeldung**: links Markenfläche in Graphit, rechts das Formular. Gilt auch für
  Registrieren und Passwort zurücksetzen.
- **Super-Admin** (`components/Layout.tsx`): nutzt den Office-Rahmen mit eigener
  Schiene, kein eigenes Bild. Ein echter `super_admin` sieht dieses Dashboard
  immer, auch auf `office.<domain>`; nur beim Impersonieren erscheint die
  Office-Shell (`App.tsx`).

## Zustände

Funktion unverändert, Stil neu: Laden als Skelett in Kartenform (`SkeletonList`/
`DetailSkeleton`), leer mit Erklärung und Hauptaktion (`EmptyState`), Fehler am
Feld mit rotem Rahmen und Text darunter (`Feld` + `aria-invalid`, siehe
`office-anlegen-panel`), Bestätigen als Dialog im Stil des Seitenpanels
(`useBestaetigung`; nicht destruktiv = Aktionsfarbe, destruktiv = rot), Rückmeldung
als schwebende Leiste unten (`Toast`, `shadow-float`).

## Dark Mode

Drei-Wege: hell/dunkel/automatisch (`ThemeContext.tsx`, `localStorage`-Key
`ui.appearance`, folgt `prefers-color-scheme`). `.dark`-Klasse auf `<html>`
(`@custom-variant dark (&:is(.dark *))`), Token wechseln automatisch. Prüfregel
für jede Änderung: hell **und** dunkel ansehen. Typische Stolpersteine: Lime als
Text nur dunkel, Text auf Aktionsfläche `text-tint-on`, `bg-white` fest nur für
Papier-Ansichten (Signatur, Druck).

## Barrierefreiheit

`frontend/e2e/apple-redesign.spec.ts` und `e2e/portal-a11y.spec.ts` prüfen mit
axe-core (Chromium) hell/dunkel. Verbindliche Konventionen:

- **Genau ein `<h1>` pro Seite**, innerhalb eines Landmarks (`<main>`).
- Text auf Aktionsfläche `text-tint-on`; `text-tint-text` ist normale Textfarbe,
  Links erkennt man an `.link-fein`/Gewicht, nicht an der Farbe.
- Segment-Umschalter: aktiv/inaktiv über Gewicht + Karte, inaktiv `label2`
  (≥ 5,8:1 auf `fill2`).
- Farbe trägt nie allein: Status = Punkt + Text, Herkunft = Symbol + Text, Läuft =
  Text + Punkt.
- Kundenportal (BFSG): Primäraktionen `.btn-ap-primary`, nie `bg-st-*-dot` mit
  weißem Text; Fehlermeldungen `role="alert"` (`Hinweiskasten ton="fehler"`).
- Bei Bulk-`sed` über Klassen Zahlen-Alternativen mit `\b` abschließen
  (`(50|100|200)\b`), sonst wird `500` zerlegt.

## Formulare

Native `<select>` nur über `components/apple/Select.tsx` (`.select-ap`, Chevron,
Mobil 44 px und 16 px, `groesse="kompakt"` ab md). Nativ bleiben `<select
multiple>` und der Rechte-Select im Organigramm. Lange Listen als
`SearchableSelect`. `.field-ap` für Standardfelder; bei Feldern mit eigener
Breite die Klassen einzeln setzen (`.field-ap` setzt `width: 100%`).

Anlegen: Button `+ Neuer X` (`NEU_BUTTON_KLASSE`) öffnet ein `AnlegenPanel` (Sheet
mobil, Seitenpanel Office). Felder über `Feld` (`components/FormularFeld.tsx`):
Label per `htmlFor`, Pflichtstern, Feldfehler `role="alert"` unter dem Feld,
`FELD_KLASSE` färbt bei `aria-invalid` rot (`noValidate`). Der Absende-Button
ist nur während der Anfrage deaktiviert.

## Button-Rangfolge

Pro Ansicht genau eine gefüllte Hauptaktion (`.btn-ap-primary`), alles andere
sekundär (`.btn-ap`) oder Ghost. Anlegen-Buttons nutzen `NEU_BUTTON_KLASSE`. Auf
Mobil ist bei Detailseiten mit klebender Leiste diese die Hauptaktion. Seltene und
destruktive Aktionen im "…"-Menü (`AktionsMenue`, Bestätigungsdialog bleibt).

## Desktop-Details

- **Karte oder Zeile?** Karte, wenn ein Eintrag für sich steht. Zeile/
  Tabelle, wenn Werte zwischen Einträgen verglichen werden (Beträge,
  Fälligkeiten) — Buchhaltung bleibt deshalb eine Tabelle mit
  `tabular-nums`, obwohl die Feld-App dort Karten zeigt
- Listen mit Detailansicht als zweispaltiges Panel (Liste links, die
  bestehende Detailseite rechts eingebettet)
- Übernommene Feld-App-Seiten laufen im Office in einer begrenzten
  Lesespalte (`max-w-3xl`); Ausnahmen in `max-w-[1400px]`: Leistungsverzeichnis (Übersicht als
  Tabelle, Detail mit Seitenspalte, `layout="dicht"`) und `/statistik`
  (eigene Office-Seite `office/zeit/OfficeArbeitszeitPage.tsx`: Monatsliste
  mit allen Kalendertagen statt der Feld-Wochenansicht), `/partner` als
  Tabelle mit Detailpanel (`office/partner/OfficePartnerPage.tsx`, Aufbau wie
  Kunden, Profilseite eingebettet) und `/zeiten-buchen` mit `layout="dicht"`
  (Tabelle mit Gruppenzeilen und sticky Sammelaktionen, Logik in
  `utils/zeitenBuchen.ts`)
- `/rechnungseingang` ist eine eigene Office-Seite (`office/rechnungseingang/OfficeRechnungseingangPage.tsx`):
  Kennzahlen, Tabelle mit Detailpanel (`layout="dicht"`), E-Rechnungen per Drag & Drop; "Ganze Seite"
  (`/rechnungseingang/:id/vollbild`, `max-w-[1400px]`) zeigt den Beleg neben den Daten

## Interaktionsmuster (UX-Überarbeitung Nov. 2026)

Je Interaktion genau ein Muster; vor einem neuen Baustein hier nachsehen.

- **Rückmeldung (Toast)**: `components/Toast.tsx`, `useToast()` mit `erfolg`/`fehler`/`info`. Erfolg/Info
  als `role="status"` (4 s), Fehler als `role="alert"` (8 s). Für Mutationen genügt `meta: { erfolg: "Gespeichert" }`;
  Fehler meldet der zentrale `MutationCache` in `main.tsx` automatisch, solange die Mutation kein eigenes
  `onError` hat (`meta.stumm` unterdrückt ihn). Umkehrbare Schnellaktionen (Abhaken, Erledigt setzen) bekommen statt
  einer Bestätigung `erfolg(text, { label: "Rückgängig", onClick })`; ein Toast mit Aktion bleibt 6 s stehen.
- **Bestätigen**: kein `window.confirm`. `useBestaetigung()` (`components/ConfirmDialog.tsx`):
  `if (!(await bestaetigen({ titel, text, bestaetigenLabel, destruktiv }))) return;`. Titel nennt die Aktion,
  Text die Folge, der Button das Verb ("Löschen", "Stornieren"); destruktiv = roter Button, Fokus startet auf "Abbrechen".
- **Anlegen**: `components/AnlegenPanel.tsx` -- Sheet in der Feld-App, Seitenpanel im Office (`istOfficeHost()`).
  Auslöser ist die gefüllte Hauptaktion "+ Neuer X" in der Seitenkopfzeile; kein Inline-Formular über der
  Liste, kein zweiter "Abbrechen"-Toggle. Schließen per X, Escape oder Hintergrund.
- **Zustände einer Datenansicht**: Laden (`SkeletonList`/`DetailSkeleton`, kein "Lädt…"-Text), Inhalt, leer
  (erklärt, warum, und bietet den nächsten Schritt an), Fehler (`components/FehlerZustand.tsx`, unterscheidet
  403/404/Netz, "Erneut versuchen" nur wo sinnvoll). Ein Fehler darf nie wie "leer" oder Dauerladen aussehen.
  Abfragen ohne Recht gar nicht starten (`enabled: hatRecht(...)`) und das zugehörige Feld ausblenden.
- **Kein Zugriff / 404**: Rechte laufen zentral über `RouteGuard` (`config/routenRechte.ts`, abgeleitet aus
  `NAV_SEITEN[].sichtbar`) und zeigen `components/KeinZugriff.tsx`; unbekannte Routen `components/NichtGefunden.tsx`.
  Keine stillen Redirects und keine seiteneigenen "Keine Berechtigung"-Texte. Menüeinträge nur anzeigen, wenn die
  Seite erreichbar ist (gleiche Regel wie das Backend).
- **Fehlerbehandlung**: `SeitenGrenze`/`ErrorBoundary` je Shell mit "Neu laden" und "Fehler melden".
- **Formulare**: Label per `htmlFor`/`useId`; Pflichtfeld mit rotem `*` (`aria-hidden`) und `noValidate`;
  eigene deutsche Fehlermeldung direkt am Feld (`role="alert"`, `aria-invalid`, `aria-describedby`);
  Absende-Button nur während der Anfrage deaktiviert (Muster: `NewVorgangPage`).
- **Suche**: Server-Suchfelder mit `useDebouncedValue` (300 ms).
- **Aktionsmenüs**: seltene/destruktive Aktionen in `AktionsMenue`/`apple/PulldownMenu` (Tippfläche 44 px mobil),
  nicht neben den Seitentitel. Die häufigste Aktion einer Seite ist ein beschrifteter Primärbutton.
- **Office-Navigation**: aktiver Eintrag und Workspace folgen der Route (`office/navAktiv.ts`); Hilfslinks
  (Seitenleiste anpassen, Fehler melden, mobile Ansicht, Abmelden) liegen im Nutzermenü. Der Rahmen selbst
  (Schiene + Spalte) kommt mit Etappe B, siehe "Seitenrahmen Office".

## Gesperrt und leer

Gesperrt: `GesperrtZustand` (`components/EmptyState.tsx`; Schloss, Erklärsatz, Zurück), genutzt von `KeinZugriff` und `FehlerZustand` (403). `EmptyState` hat einen `action`-Slot; leere Listen bieten die Anlegen-Aktion an, wenn das Recht da ist.

## Markenakzent "läuft gerade"

Token `live` / `live-text` / `live-bg` (= Akzentwerte). `LaeuftPille`/`LaeuftPunkt`
(`components/apple/LaeuftPille.tsx`) zeigen "läuft gerade" immer mit Text "Läuft"
und pulsierendem Punkt (nur `motion-safe`). Lime als Fläche/Strich markiert zusätzlich
"aktiv" (Menüeintrag, gewählte Zeile, aktiver Feld-Tab); nie als Status.

## Glas (schwebende Fenster)

Nur für Fenster, die über dem Seiteninhalt schweben, aktuell die globale Suche (`components/suche/GlobaleSuche.tsx`, Office). Klasse `.glas-flaeche` (Token `--glas`, `--glas-rand`, `--glas-schatten`), dahinter ein Scrim mit `--scrim`. 84 % deckend, Unschärfe 40 px; ohne `backdrop-filter` oder bei `prefers-reduced-transparency` deckend (`--menu`). Am Glas-Fenster und am Scrim keine Opacity-Animation, weil Chromium dabei die Unschärfe abschaltet und der Seitentext durchscheint; nur skalieren. Nicht für Karten, Panels oder Leisten. Mobil gibt es kein Glas-Fenster, dort bleibt die Suche eine Vollbild-Seite.

## Listenmuster (jede Liste/Übersicht)

Ladezustand `SkeletonList`/`DetailSkeleton` (nie „Lädt…“-Text), Fehler `FehlerZustand` mit „Erneut versuchen“, leer `EmptyState` (mit Anlegen-Aktion, wenn das Recht da ist; eigener Text bei Suche ohne Treffer), Anlegen über `NEU_BUTTON_KLASSE` + `AnlegenPanel` (kein Inline-Formular), Suche `SearchField` (mit `useDebouncedValue`, bei kleinen Listen clientseitig), Filter `FilterChip`/`SegmentedControl`/`Select`, Zeilen `card-ap` bzw. Tabelle in einer `Karte`, Status über `StatusPille`/`VorgangStatusPille`, Löschen im `AktionsMenue` mit `useBestaetigung`. Seitentitel: unter dem Plattform-`Layout` kommt das h1 aus dem Layout, sonst `SeitenKopf` (Office) bzw. `text-titel-mobil` (Feld).

**Gruppieren**: `components/filter/GruppierenMenue.tsx` rechts in der Filterzeile („Gruppieren: X“, Office als Pulldown, Feld als Knopf mit Sheet), Optionen mit Icon, „Nicht gruppieren“ und „Alle Gruppen einklappen“. Nur eine Gruppierungsebene; Gruppen sind einklappbare Zwischenzeilen (Button mit `aria-expanded`, Anzahl dahinter), die „Ohne X“-Gruppe steht immer zuletzt. Gruppierung und Sortierung stehen in der URL (`?gruppe=`, `?sort=`) und werden über `FilterLeiste ansichtenZusatz` in Ansichten mitgespeichert; eingeklappte Gruppen merkt sich nur der Browser. Vorbild: Meine Aufgaben.

## Freie Inhalte bleiben unangetastet

Whiteboard/Board-Feature (`office/boards/nodes/*`, `pages/feld/boards/*`):
frei wählbare Sticky-Note-/Karten-Farben sind Nutzerinhalt, kein Chrome. Nur die
Werkzeugleisten drumherum folgen dem Konzept.

## Was offen bleibt

Umsetzungsstand (Etappe A erledigt: Tokens, Buttons, Pillen, Karten, neue Bausteine):

- **Etappen B bis F** (Office-Rahmen, Detailseiten, Listen/Tabellen/Formulare,
  Feld-App, Plan/Tafel/Kennzahlen/Portal/Login) bauen die Seiten auf die Bausteine
  um; bis dahin tragen alle Seiten die neue Farbwelt, aber den alten Aufbau.
- **Rest-Palettenfarben**: einzelne Ad-hoc-Klassen (`bg-slate-*`, `bg-cyan-*`,
  `bg-indigo-*` in `Toast`, `PortalLayout`, Board-Knoten, Formular-Renderer) sind noch
  nicht auf Token umgestellt.
- **Nicht umgesetzt, brauchen Backend** (Konzept Abschnitt 9, Punkte 3 bis 7); wo das
  Zielbild sie zeigt, bleibt der Platz leer statt mit Fake-Daten gefüllt:
  3. Kartenausschnitt bei "Ort und Kontakt" (braucht einen Kartendienst)
  4. Sollzeit am Vorgang ("6:45 von 8:00 Std."; das Feld gibt es nicht)
  5. Zähler "Im Blick" je Workspace (für Sales und Finanzen fehlen Zähl-Endpunkte;
     die Seitenleisten-Kacheln zählen bisher clientseitig bis 200)
  6. Karte "Läuft" in der Seitenleiste, falls keine laufende Zeit per Endpunkt
     abrufbar ist
  7. "Zuletzt besucht" in der Feld-Kundenliste
- **Kontrast**: `sepstrong`-Ränder (≈ 1,5:1) und weiße Häkchen auf `st-erledigt-dot`
  bzw. `st-arbeit-dot` liegen unter 3:1 (Konzeptwerte, so übernommen).
- **Cross-Browser** nur Chromium (kein WebKit), Tablet-Breiten nicht geprüft; die
  e2e-Specs (`apple-redesign`, `portal-a11y`) sind für die neuen Farben nicht neu
  gelaufen (kein Dev-Stack in der Sandbox) und `portal-a11y` lief schon zuvor
  lokal nicht durch.
- **Board-Knoten** behalten rohe Schriftgrößen (Nutzerinhalt); `RechteTab`-Select
  bleibt nativ.
- **Listenmuster-Ausnahmen** bewusst ohne Muster: Board-Inhalte, Notiz-Sheet
  "Löschen", Entfernen-Aktionen ohne Bestätigungsdialog (Nachweis, Beleg, Bedarf,
  Verwendung), Rechnungssuche nur nach Nummer.
- **Office-Panels**: Aufträge- und Projekt-Detail nutzen `.office-panel` noch nicht.
- **`e2e/portal-a11y.spec.ts`** läuft im lokalen Stack nicht durch (Seiten rendern
  unter dem Mock nicht, schon vor diesem Stand).
