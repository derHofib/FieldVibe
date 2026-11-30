# Brief: Umstellung auf Design „Graphit & Lime“ (gemeinsam für alle Etappen)

Freigegeben von Dennis am 30.11.2026: die App komplett auf das neue Design umstellen.

## Quellen (Pflichtlektüre)
- Konzept: `/mnt/project-files/analyse/konzept-design-neu.md` (Grundregeln Abschnitt 2,
  Office-Rahmen 3, Seitentypen 4, Zuordnung aller Seiten 5, Feld-App 6, Portal/Login 7,
  Zustände 8, Etappen 10).
- Zielbilder: `/mnt/project-files/screenshots/design-neu/*.png` (je hell/dunkel; mit Read
  ansehen). Menü-Variante B (`menue/menue-b-*`) und die neue Vorgang-Informationsansicht
  (`vorgang-info/info-office-vorgaenge-*`) sind Standard.
- HTML-Quelle der Bilder: `/mnt/project-files/screenshots/design-neu/quelle/`
  (`style.css` = Tokens und Bausteine, `gen.js` = Aufbau jeder Seite). Maße, Abstände,
  Radien und Schriftgrößen von dort übernehmen.
- Bestehende Regeln: `docs/DESIGN.md`, `.claude/skills/fieldvibe-design/SKILL.md`,
  `CLAUDE.md`.

## Leitplanken
- Nur Frontend (`frontend/src`), keine Migration, kein Backend.
- NICHT umsetzen (brauchen Backend, kommen später): Kartenausschnitt bei „Ort und
  Kontakt“, Sollzeit am Vorgang („von 8:00 Std.“), Zähler „Im Blick“ für Workspaces ohne
  vorhandenen Endpunkt, Karte „Läuft“ in der Seitenleiste falls keine laufende Zeit per
  vorhandenem Endpunkt abrufbar ist, „Zuletzt besucht“. Wo das Zielbild so etwas zeigt,
  den Platz sinnvoll ohne die Funktion gestalten (weglassen, nicht mit Fake-Daten füllen).
- Vorhandene Funktionen, Routen, Rechte (RouteGuard), Tests und a11y-Eigenschaften
  bleiben erhalten. Keine Funktion entfernen, nur weil das Zielbild sie nicht zeigt.
- Dark Mode ist Pflicht: jede Änderung hell und dunkel prüfen. Farben nur über Tokens,
  keine Hex-Werte in Komponenten.
- Aktionsfarbe: hell Graphit mit weißer Schrift, dunkel Lime mit dunkler Schrift. Text
  auf gefüllter Aktionsfläche immer `text-tint-on` (nie `text-white`).
- Lime nie als Schriftfarbe auf hellem Grund.
- Kommentare nur Deutsch, nur nicht-offensichtliches WARUM.
- Kleine thematische Commits, nach jedem Commit `git push` (Sandbox setzt den Working
  Tree manchmal zurück).
- Vor Abschluss: im Ordner `frontend` `npm run lint`, `npm run test`, `npm run build`
  grün. Fehlende node_modules: `npm ci`. Tests, die feste Klassen wie `bg-tint-solid`
  oder Texte prüfen, sachgerecht anpassen, nicht löschen.
