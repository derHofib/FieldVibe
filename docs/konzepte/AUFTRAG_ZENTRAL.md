# Auftrag als zentrale Einheit – technischer Vertrag

Fachkonzept: `/mnt/project-files/analyse/konzept-auftrag-als-vorgang.md` (freigegeben 05.12.2026).
Dieses Dokument ist der **gemeinsame Vertrag** zwischen Backend, Office, Feld-App, Portal und MCP.
Abweichungen nur nach Rücksprache; Ergänzungen (zusätzliche optionale Felder) sind erlaubt.

## 0. Begriffe

- **Auftrag** (`auftraege`) = zentrale Akte, Nummer `A-00001` (Belegzähler `auftrag`, Format wie
  andere Nummern: `{praefix}-{laufnummer:05d}`).
- **Einsatz** = bisheriger Vorgang (`vorgaenge`, Nummer `V-…` bleibt). Nur die **Oberfläche** sagt
  „Einsatz“; Tabellen, Routen (`/api/vorgaenge`), Typen (`Vorgang`) und Rechte-Bereich `vorgaenge`
  (Label „Aufträge“) bleiben technisch, wie sie sind.
- Jeder Einsatz gehört zu genau einem Auftrag (`vorgaenge.auftrag_id NOT NULL`).
- Kein eigener Menüpunkt „Vorgänge“/„Einsätze“ mehr. Einsätze sind nur im Auftrag, in der Dispo,
  in „Heute“ (Feld) und über die Suche erreichbar und öffnen immer im Auftrag.

## 1. Datenbank (Migration `0131_auftrag_zentral`, down_revision `0130_anlagen_im_vorgang`)

| Tabelle | Änderung |
|---|---|
| `auftraege` | `auftragsnummer text NOT NULL` + `UNIQUE (mandant_id, auftragsnummer)`; Status-Check `('angebot','offen','in_arbeit','abgeschlossen','abgerechnet','storniert')`; `erstellt_von` nullable (Portal-/Systemanlage) |
| `vorgaenge` | `einsatz_position integer NOT NULL DEFAULT 0`; `auftrag_id NOT NULL` |
| `vorgang_events` | `auftrag_id uuid NOT NULL REFERENCES auftraege ON DELETE CASCADE`, Index `(auftrag_id, created_at)`; `vorgang_id` **nullable** (Einträge direkt am Auftrag); Check `vorgang_id IS NOT NULL OR event_type = 'kommentar'` |
| `angebote` | `auftrag_id uuid NULL REFERENCES auftraege`, Index |
| `rechnungen` | `auftrag_id uuid NULL REFERENCES auftraege`, Index |

Trigger (plpgsql, SECURITY INVOKER – laufen unter RLS der App-Rolle, Mandant kommt aus der Zeile):

1. `vorgaenge BEFORE INSERT`: ist `auftrag_id` NULL → `parent_vorgang_id` gesetzt? dann dessen
   `auftrag_id`; sonst neuen Auftrag anlegen (mandant_id, kunde_id, standort_id, einheit,
   projekt_id, titel, beschreibung, erstellt_von, erstellt_via, status `offen`). `einsatz_position`
   = max(Position im Auftrag)+1, wenn 0/NULL. Damit gilt die Regel für **alle** Anlagewege
   (Office, Feld/Offline-Outbox, Portal-Anfrage, Dauerauftrag, Mangel, Partner, MCP, Tests).
2. `auftraege BEFORE INSERT`: `auftragsnummer` NULL → aus `beleg_zaehler` (belegart `auftrag`,
   atomarer Upsert wie `numbering_service._naechste_laufnummer`), `'A-' || lpad(n, 5, '0')`.
3. `vorgaenge AFTER INSERT/UPDATE OF status, auftrag_id, geloescht_am/DELETE`: Auftragsstatus neu
   ableiten (alter und neuer Auftrag). Regel: `storniert` bleibt. Betrachtet werden nicht gelöschte,
   nicht stornierte Einsätze; keine → Status bleibt. Alle `abgerechnet` → `abgerechnet`; alle in
   (`abgeschlossen`,`abgerechnet`) → `abgeschlossen`; einer in (`in_arbeit`,`wartet_kunde`,
   `abgeschlossen`,`abgerechnet`) → `in_arbeit`; sonst `angebot` falls bisher `angebot`, sonst `offen`.
4. `vorgang_events BEFORE INSERT`: `auftrag_id` NULL → aus `vorgaenge`.
5. `angebote`/`rechnungen BEFORE INSERT OR UPDATE OF vorgang_id`: `auftrag_id` NULL und
   `vorgang_id` gesetzt → aus `vorgaenge`.

Backfill (in `rls_fuer_backfill_aufheben(...)`, Beispiel 0119): Vorgänge ohne Auftrag → je Kette
(Wurzel über `parent_vorgang_id`) **ein** Auftrag mit Daten des Wurzel-Vorgangs, `created_at` des
Wurzel-Vorgangs; Nummern für **alle** Aufträge nach `created_at` vergeben und Zähler danach setzen;
`einsatz_position` je Auftrag nach `created_at`; `auftrag_id` in Events/Angeboten/Rechnungen
ableiten; Status einmal berechnen. Anzahl angelegter Aufträge/zusammengeführter Ketten loggen.

## 2. Rechte und Sichtbarkeit

- `/api/auftraege*` nutzt den Bereich **`vorgaenge`** (Label „Aufträge“) statt `projekte`
  (sehen/erstellen/bearbeiten/loeschen).
- Sichtbar ist ein Auftrag, wenn `vorgang_scope_filter` None ist **oder** er mindestens einen
  sichtbaren Einsatz hat **oder** sein Kunde im Kunden-Scope liegt.
- Einsätze im Auftrag, die der Nutzer nicht sehen darf, erscheinen nur als Kurzzeile
  (`nur_kurz: true`, ohne Beschreibung/Zeiten).
- Eigenständig geführte Einsätze (`verknuepfung_eigenstaendig`) bleiben für Nutzer ohne
  `vorgaenge.eigenstaendig_setzen` ohne Auftragsbezug (wie bisher Projekt/Auftrag ausgeblendet).
- Dokumente: Angebote/Rechnungen nur mit `abrechnung.sehen`, Formulare nur mit `formulare.sehen`
  bzw. wie bisher am Vorgang.

## 3. REST-API

### Bestehend, erweitert

- `VorgangRead` + `auftragsnummer: str | null`, `auftrag_titel` (gibt es), `einsatz_position: int`,
  `auftrag_einsaetze_gesamt: int` (für „Einsatz 2 von 4“).
- `POST /api/vorgaenge` ohne `auftrag_id` → Trigger legt Auftrag an; Antwort enthält `auftrag_id`.
- `PATCH /api/vorgaenge/{id}` mit `auftrag_id: null` → Einsatz bekommt einen **neuen eigenen**
  Auftrag (statt 400). Mit anderer `auftrag_id` → Umhängen wie bisher.
- `GET /api/rechnungen/abrechenbare-vorgaenge?auftrag_id=…` (zusätzlich zu `kunde_id`, eins von
  beiden Pflicht); `RechnungCreate.auftrag_id` optional.

### `AuftragRead` (Liste und Kopf), zusätzlich zu den heutigen Feldern

```ts
auftragsnummer: string;
status: "angebot" | "offen" | "in_arbeit" | "abgeschlossen" | "abgerechnet" | "storniert";
einsaetze_gesamt: number;      // = vorgaenge_gesamt (bleibt als Alias)
einsaetze_erledigt: number;    // = vorgaenge_erledigt (bleibt als Alias)
faelligkeit_am: string | null; // früheste Fälligkeit offener Einsätze
prioritaet: number | null;     // höchste (5 = Dringend) offener Einsätze
leistungstyp: string | null;   // des ersten Einsatzes
abrechnungsart: string | null; // des ersten Einsatzes
zustaendige: { user_id: string; name: string }[]; // distinct, Reihenfolge der Einsätze
laeuft: { user_id: string; name: string; start_at: string; vorgang_id: string } | null;
naechster_termin: { start_at: string; ende_at: string | null; vorgang_id: string;
                    einsatz_titel: string; user_name: string | null } | null;
erster_einsatz_id: string | null; // für flache Ein-Einsatz-Ansicht
```

### Neu

| Methode/Pfad | Zweck |
|---|---|
| `GET /api/auftraege?status=&nur_offen=&kunde_id=&projekt_id=&q=&mir_zugewiesen=&ueberfaellig=&limit=&offset=` | Liste (wie Vorgänge-Liste), sortiert Fälligkeit, dann `updated_at` |
| `POST /api/auftraege` | wie heute, optional `erster_einsatz: VorgangCreate` (ohne `auftrag_id`) → legt beides an, Antwort `AuftragDetail` |
| `GET /api/auftraege/{id}` | `AuftragDetail` = `AuftragRead` + `einsaetze: EinsatzKurz[]` + `summen` |
| `GET /api/auftraege/{id}/dokumente?art=&vorgang_id=` | `AuftragDokument[]` |
| `GET /api/auftraege/{id}/verlauf?vorgang_id=&typ=&limit=&vor_id=` | `VorgangEvent[]` des ganzen Auftrags, jedes mit `vorgangsnummer` (null = am Auftrag) |
| `POST /api/auftraege/{id}/kommentare` `{ body, kundensichtbar? }` | Kommentar am Auftrag (`vorgang_id` NULL) |
| `PUT /api/auftraege/{id}/einsaetze/reihenfolge` `{ vorgang_ids: string[] }` | Reihenfolge |

```ts
interface EinsatzKurz {
  id: string; vorgangsnummer: string; titel: string; status: VorgangStatus;
  einsatz_position: number; zugewiesener_user_id: string | null; zugewiesener_name: string | null;
  partner_name: string | null; faelligkeit_am: string | null; prioritaet: number;
  leistungstyp: string; naechster_termin_start: string | null; zeit_minuten: number;
  laeuft: boolean; nur_kurz: boolean;
}
interface AuftragSummen {
  zeit_minuten: number; positionen_netto: string | null; angebot_netto: string | null;
  abgerechnet_netto: string; offene_maengel: number; anlagen: number; dokumente: number;
  verlauf: number;
}
interface AuftragDokument {
  art: "angebot" | "rechnung" | "abschlag" | "formular" | "foto" | "datei" | "mail" | "telefonat";
  id: string; titel: string; untertitel: string | null; datum: string;
  status: string | null; betrag_netto: string | null;
  vorgang_id: string | null; vorgangsnummer: string | null;
  link: string | null;       // Frontend-Pfad (z. B. /rechnungen/…) oder null
  download_url: string | null; vorschau_url: string | null; // Fotos/Dateien/PDF
}
```

### Kundenportal

- `GET /api/kundenportal/auftraege` / `GET /api/kundenportal/auftraege/{id}`:
  `{ id, auftragsnummer, titel, status, naechster_termin: {start_at, einsatz_titel} | null,
     einsaetze: {id, titel, status, termin_start}[], dokumente: AuftragDokument[] (nur freigegeben:
     Angebote, versendete Rechnungen, kundensichtbare Formulare) }`. Bestehende `/vorgaenge`-Routen
  bleiben für Altlinks.

## 4. Oberfläche

- Office: `/auftraege` ersetzt `/vorgaenge` (Ansichten Feed · Kanban · Raster · Liste, Filterzeile),
  Startseite `/auftraege`. `/auftraege/:id` = Auftrag-Detail (Reiter Übersicht, Einsätze, Dokumente,
  Zeit, Positionen, Anlagen, Verlauf), `/auftraege/:id/einsaetze/:vorgangId` = Einsatz im Auftrag.
  Alte Pfade `/vorgaenge`, `/vorgaenge/:id/*` leiten weiter (Auftrag über `VorgangRead.auftrag_id`).
- Feld-App: Reiter „Aufträge“ statt „Vorgänge“, „Heute“ bleibt einsatzbasiert mit Auftragsbezug,
  Auftrag-Seite mit „Dein Einsatz“, Dokumente, alle Einsätze. Einsatz-Detail = bisherige
  Vorgang-Detailseite.
- Ein-Einsatz-Aufträge werden flach angezeigt (Einsatz-Inhalt direkt im Auftrag).
- Texte: „Vorgang“ → „Einsatz“ bzw. „Auftrag“, je nachdem, was gemeint ist.

## 5. MCP

- Glossar `app/mcp/begriffe.md` + Server-Anleitung: Auftrag = Akte, Einsatz = Arbeitsschritt
  (technisch Vorgang).
- `auftrag_speichern` mit optionalem `erster_einsatz`; `einsatz_speichern` (neu, = bisheriges
  `vorgang_speichern`, `auftrag_id` oder `neuer_auftrag`), `vorgang_speichern` bleibt als Alias.
- `lesen(typ="auftrag")` liefert Einsätze, Summen, Dokumentliste.

## 6. Ergänzungen Etappe C/D (Backend)

- **Angebot**: `POST /api/angebote` nimmt `auftrag_id` (ohne `vorgang_id`; mit beidem muss der Einsatz im Auftrag liegen,
  sonst 422). Anlegen setzt einen Auftrag mit Status `offen` und ohne gestarteten Einsatz auf `angebot`; Annahme (Büro
  oder Portal) setzt `angebot` → `offen` und legt den Einsatz (`auftrag_vorgang_id`, beim Mangel-Pfad der Reparatur-
  Einsatz) im **selben** Auftrag an; ohne `auftrag_id` entsteht wie bisher ein Auto-Auftrag, der danach am Angebot
  steht. Ablehnung: `angebot` → `offen`, wenn kein weiteres Angebot des Auftrags in `entwurf`/`versendet` ist.
- **Portal-Auftrag** (`AuftragPortalRead`): `einsaetze` nur Einsätze des Portal-Kunden (Titel/Status/Termin);
  `dokumente` ohne `vorgang_id`-Bezug, Pfade immer `/api/kundenportal/…` bzw. `/portal/…`; Formulare nur
  `kundensichtbar`, ohne Download (keine Portal-Route).
- **Feed/Dispo**: `FeedCard.auftrag_id/termin_start/termin_ende` (nächster nicht abgesagter Termin, der heute oder später
  endet); `TerminRead.auftrag_id/auftragsnummer` in Liste/Detail/Create/Update. Eigenständige Einsätze ohne Recht
  `vorgaenge.eigenstaendig_setzen`: Auftragsbezug `null`.
- **Verlauf**: `autor_name` je Eintrag.
- **Leere Aufträge**: bleiben bestehen; `nur_offen` blendet leere `in_arbeit`-Aufträge aus. Wird der letzte Einsatz eines
  erkennbar automatisch angelegten Auftrags (leer, Titel = Einsatztitel, keine Belege/Kommentare/Aufgaben/Kontakte)
  umgehängt, kommt der Auftrag in den Papierkorb; Hängt ein Einsatz zurück in einen Papierkorb-Auftrag, wird er
  wiederhergestellt (Rückgängig im KI-Journal). Der Verlauf des Einsatzes (`vorgang_events.auftrag_id`) zieht beim
  Umhängen mit; Angebote/Rechnungen bleiben am Auftrag.
- **MCP**: `einsatz_speichern` (+ Alias `vorgang_speichern`), `auftrag_speichern.erster_einsatz` als eine Journal-Aktion
  (Undo löscht den Auftrag, der Einsatz geht per Kaskade mit; Konflikt, wenn inzwischen weitere Einsätze dazukamen).
  `einsatz_speichern` ohne `auftrag_id` legt einen Auto-Auftrag an und nimmt ihn beim Rückgängig mit. Undo eines
  Umhängens mit `vorher = null` (Journal vor 0131) löst den Einsatz in einen neuen eigenen Auftrag. `kennzahlen_vorgaenge`
  liefert zusätzlich `offene_auftraege_gesamt`.
