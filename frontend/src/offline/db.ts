import { openDB, type DBSchema, type IDBPDatabase } from "idb";

import type { ProjektDatei } from "../api/projektAkte";
import type { Anlage, FeedCard, Kunde, TelefonatCreate, VorgangAnlageNeu, VorgangEvent } from "../types";

export interface OutboxItem {
  client_uuid: string;
  // "vorgang" hat noch keinen Server-Vorgang und damit keine vorgang_id --
  // die entsteht erst beim erfolgreichen Sync (siehe app/api/routes/
  // vorgaenge.py::create_vorgang, das denselben client_uuid als
  // Idempotenz-Schluessel nutzt wie VorgangEvent.client_uuid).
  vorgang_id: string | null;
  kind:
    | "kommentar"
    | "foto"
    | "dokument"
    | "vorgang"
    | "status"
    | "telefonat"
    | "anlage_im_vorgang"
    | "bautagebuch_foto"
    | "bautagebuch_notiz"
    | "behinderung";
  created_at: string;
  // "kommentar": JSON-Body fuer POST .../events
  body?: string;
  kundensichtbar?: boolean;
  partnerSichtbar?: boolean;
  // "foto": Bytes werden lokal gehalten, bis online gesendet werden kann. Kein
  // File/Blob direkt: WebKit/iOS legt ein File aus <input type=file> nur als
  // Verweis auf eine temporaere Datei ab, die nach App-Wechsel/Reload weg ist.
  // fotoBlob/dokumentBlob bleiben als Legacy-Felder fuer Bestandseintraege.
  fotoDaten?: ArrayBuffer;
  fotoTyp?: string;
  fotoBlob?: Blob;
  fotoName?: string;
  // "dokument": analog zu "foto", aber beliebiger Dateityp
  dokumentDaten?: ArrayBuffer;
  dokumentTyp?: string;
  dokumentBlob?: Blob;
  dokumentName?: string;
  // "vorgang": Felder fuer die komplette Neuanlage eines Vorgangs offline
  vorgangKundeId?: string;
  vorgangAnlageId?: string | null;
  vorgangTitel?: string;
  vorgangBeschreibung?: string;
  vorgangAbrechnungsart?: string;
  vorgangLeistungstyp?: string;
  vorgangAuftragId?: string | null;
  // "status": neuer Status fuer einen bestehenden Vorgang
  statusValue?: string;
  // "telefonat": kompletter POST-Body (client_uuid steckt darin und im Eintrag)
  telefonat?: TelefonatCreate;
  // "anlage_im_vorgang": POST-Body fuer .../anlagen/neu; body.id == client_uuid,
  // damit ein doppelter Sync dieselbe Anlage liefert statt eine zweite anzulegen.
  anlageNeu?: VorgangAnlageNeu;
  // Projekt-Bautagebuch aus der Feld-App ("bautagebuch_*", "behinderung"): vorgang_id bleibt null. Das Foto nutzt
  // fotoDaten/fotoTyp/fotoName wie "foto"; der Server ordnet "heute" beim Senden zu.
  projektId?: string;
  bautagebuchNotiz?: { text: string; art: "anordnung" | "leistung" };
  behinderung?: { beginn: string; ursache: string; folgen?: string | null };
  // Vom Server abgelehnt (z. B. 409 "bereits abgeschlossen") statt eines
  // Netzwerkfehlers -- ein erneuter Versuch wuerde denselben Fehler
  // liefern, darf aber nicht den Rest der Warteschlange blockieren.
  failed?: boolean;
  errorMessage?: string;
  // Fehler entstand auf dem Geraet (Datei verloren), nicht beim Server.
  fehlerLokal?: boolean;
}

/** Plan/Datei eines Projekts für die Offline-Ansicht der Feld-App: Metadaten immer, Bytes nur bis zur Größenobergrenze. */
export interface ProjektDateiCache {
  id: string;
  projekt_id: string;
  meta: ProjektDatei;
  daten?: ArrayBuffer;
  typ?: string;
  cached_at: string;
}

interface FieldVibeDB extends DBSchema {
  feed: { key: string; value: FeedCard };
  vorgang_events: { key: number; value: VorgangEvent; indexes: { "by-vorgang": string } };
  kunden: { key: string; value: Kunde };
  anlagen: { key: string; value: Anlage };
  outbox: { key: string; value: OutboxItem };
  projekt_dateien: { key: string; value: ProjektDateiCache; indexes: { "by-projekt": string } };
}

let dbPromise: Promise<IDBPDatabase<FieldVibeDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<FieldVibeDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FieldVibeDB>("fieldvibe-offline", 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore("feed", { keyPath: "id" });
          const events = db.createObjectStore("vorgang_events", { keyPath: "id" });
          events.createIndex("by-vorgang", "vorgang_id");
          db.createObjectStore("kunden", { keyPath: "id" });
          db.createObjectStore("anlagen", { keyPath: "id" });
          db.createObjectStore("outbox", { keyPath: "client_uuid" });
        }
        if (oldVersion < 2) {
          const dateien = db.createObjectStore("projekt_dateien", { keyPath: "id" });
          dateien.createIndex("by-projekt", "projekt_id");
        }
      },
    });
  }
  return dbPromise;
}

/** Wischt alle lokal zwischengespeicherten Daten (Cache + Outbox) --
 * bei einem geteilten Geraet (Firmenhandy/-tablet) duerfen weder
 * Kunden-/Vorgangsdaten des vorherigen Nutzers sichtbar bleiben, noch
 * dessen noch nicht synchronisierte Outbox-Eintraege spaeter unter der
 * Identitaet des naechsten angemeldeten Nutzers hochgeladen werden. */
export async function clearAllOfflineData(): Promise<void> {
  const db = await getDb();
  await Promise.all(
    (["feed", "vorgang_events", "kunden", "anlagen", "outbox", "projekt_dateien"] as const).map((store) =>
      db.clear(store),
    ),
  );
}
