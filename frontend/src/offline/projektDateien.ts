import type { ProjektDatei } from "../api/projektAkte";
import { getDb, type ProjektDateiCache } from "./db";

/** Obergrenze je Datei für die Offline-Kopie (Pläne sind meist PDFs; größere Dateien bleiben online-only). */
export const MAX_OFFLINE_BYTES = 20 * 1024 * 1024;

export function offlineSpeicherbar(datei: ProjektDatei): boolean {
  return datei.groesse <= MAX_OFFLINE_BYTES;
}

export async function getCachedProjektDateien(projektId: string): Promise<ProjektDateiCache[]> {
  const db = await getDb();
  return db.getAllFromIndex("projekt_dateien", "by-projekt", projektId);
}

export async function getCachedProjektDatei(id: string): Promise<ProjektDateiCache | undefined> {
  const db = await getDb();
  return db.get("projekt_dateien", id);
}

/** Gleicht den Offline-Speicher eines Projekts mit der aktuellen Planliste ab: Metadaten werden aktualisiert, Dateien,
 * die nicht mehr in der Liste stehen (neuer Stand, entfernt, nicht mehr für die Feld-App freigegeben), fliegen raus.
 * Eine neue Version einer Datei hat eine neue ID und wird deshalb frisch geladen. */
export async function projektDateienAbgleichen(projektId: string, aktuelle: ProjektDatei[]): Promise<void> {
  const db = await getDb();
  const vorhanden = await db.getAllFromIndex("projekt_dateien", "by-projekt", projektId);
  const ids = new Set(aktuelle.map((d) => d.id));
  for (const alt of vorhanden) {
    if (!ids.has(alt.id)) await db.delete("projekt_dateien", alt.id);
  }
  const behalten = new Map(vorhanden.map((v) => [v.id, v]));
  for (const meta of aktuelle) {
    const alt = behalten.get(meta.id);
    await db.put("projekt_dateien", { ...alt, id: meta.id, projekt_id: projektId, meta, cached_at: alt?.cached_at ?? new Date().toISOString() });
  }
}

/** Lädt die noch fehlenden Dateien (bis MAX_OFFLINE_BYTES) nacheinander und legt sie als Bytes in IndexedDB ab
 * (kein Blob: WebKit hält Blobs in IndexedDB nicht zuverlässig, siehe OutboxItem). Ein Fehler bei einer Datei bricht die
 * anderen nicht ab. `holen` liefert Bytes und Typ; `nachJeDatei` meldet Fortschritt für die Anzeige. */
export async function projektDateienLaden(
  projektId: string,
  dateien: ProjektDatei[],
  holen: (datei: ProjektDatei) => Promise<{ daten: ArrayBuffer; typ: string | null }>,
  nachJeDatei?: () => void,
): Promise<void> {
  const db = await getDb();
  for (const meta of dateien) {
    if (!offlineSpeicherbar(meta)) continue;
    const alt = await db.get("projekt_dateien", meta.id);
    if (alt?.daten) continue;
    try {
      const { daten, typ } = await holen(meta);
      if (daten.byteLength === 0 || daten.byteLength > MAX_OFFLINE_BYTES) continue;
      await db.put("projekt_dateien", {
        id: meta.id,
        projekt_id: projektId,
        meta,
        daten,
        typ: meta.mime ?? typ ?? "application/octet-stream",
        cached_at: new Date().toISOString(),
      });
      nachJeDatei?.();
    } catch {
      // Netz weg oder URL abgelaufen: beim nächsten Öffnen der Liste erneut versuchen.
    }
  }
}

/** Bytes als Blob für das Öffnen offline; null, wenn nicht gespeichert. */
export async function projektDateiBlob(id: string): Promise<Blob | null> {
  const eintrag = await getCachedProjektDatei(id);
  if (!eintrag?.daten) return null;
  return new Blob([eintrag.daten], { type: eintrag.typ ?? "application/octet-stream" });
}
