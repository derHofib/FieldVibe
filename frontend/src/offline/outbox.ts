import { apiFetch, apiFetchForm, ApiError } from "../api/client";
import type { Telefonat, TelefonatCreate, Vorgang, VorgangAnlage, VorgangAnlageNeu, VorgangEvent } from "../types";
import { getDb, type OutboxItem } from "./db";

type Listener = () => void;
const listeners = new Set<Listener>();
function notify(): void {
  listeners.forEach((l) => l());
}

/** For components that want to re-render when the outbox changes (count
 * badges, "nicht synchronisiert" markers) without polling IndexedDB. */
export function subscribeOutbox(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function queueKommentar(
  vorgangId: string,
  body: string,
  kundensichtbar: boolean,
  partnerSichtbar = false,
): Promise<string> {
  const clientUuid = crypto.randomUUID();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: vorgangId,
    kind: "kommentar",
    body,
    kundensichtbar,
    partnerSichtbar,
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

export async function queueFoto(
  vorgangId: string,
  file: Blob,
  fotoName: string,
  kundensichtbar: boolean,
  clientUuid: string = crypto.randomUUID(),
): Promise<string> {
  const fotoDaten = await file.arrayBuffer();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: vorgangId,
    kind: "foto",
    fotoDaten,
    fotoTyp: file.type || "image/jpeg",
    fotoName,
    kundensichtbar,
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

export async function queueDokument(
  vorgangId: string,
  file: Blob,
  dokumentName: string,
  kundensichtbar: boolean,
  clientUuid: string = crypto.randomUUID(),
): Promise<string> {
  const dokumentDaten = await file.arrayBuffer();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: vorgangId,
    kind: "dokument",
    dokumentDaten,
    dokumentTyp: file.type || "application/octet-stream",
    dokumentName,
    kundensichtbar,
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

/** Bautagebuch-Foto "heute" offline vormerken; Bytes lokal wie bei queueFoto (kein File-Verweis, siehe OutboxItem). */
export async function queueBautagebuchFoto(projektId: string, file: Blob, fotoName: string): Promise<string> {
  const clientUuid = crypto.randomUUID();
  const fotoDaten = await file.arrayBuffer();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: null,
    kind: "bautagebuch_foto",
    projektId,
    fotoDaten,
    fotoTyp: file.type || "image/jpeg",
    fotoName,
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

export async function queueBautagebuchNotiz(projektId: string, text: string, art: "anordnung" | "leistung"): Promise<string> {
  const clientUuid = crypto.randomUUID();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: null,
    kind: "bautagebuch_notiz",
    projektId,
    bautagebuchNotiz: { text, art },
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

export async function queueBehinderung(
  projektId: string,
  behinderung: { beginn: string; ursache: string; folgen?: string | null },
): Promise<string> {
  const clientUuid = crypto.randomUUID();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: null,
    kind: "behinderung",
    projektId,
    behinderung,
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

export async function queueStatusChange(vorgangId: string, status: string): Promise<string> {
  const clientUuid = crypto.randomUUID();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: vorgangId,
    kind: "status",
    statusValue: status,
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

/** Telefonat offline vormerken; der Server dedupliziert über client_uuid, ein
 * doppelter Sync legt also keinen zweiten Eintrag an. vorgang_id bleibt für
 * Telefonate nur am Kunden null (Verlauf zeigt sie dann nicht). */
export async function queueTelefonat(body: TelefonatCreate): Promise<string> {
  const clientUuid = body.client_uuid ?? crypto.randomUUID();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: body.vorgang_id ?? null,
    kind: "telefonat",
    telefonat: { ...body, client_uuid: clientUuid },
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

/** Anlage im Vorgang offline vormerken (Tiefgarage ohne Netz). Die Client-ID wandert
 * als `id` in den Body; der Server liefert bei erneutem Senden dieselbe Anlage. */
export async function queueAnlageImVorgang(vorgangId: string, body: VorgangAnlageNeu): Promise<string> {
  const clientUuid = body.id ?? crypto.randomUUID();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: vorgangId,
    kind: "anlage_im_vorgang",
    anlageNeu: { ...body, id: clientUuid },
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

export async function queueVorgang(payload: {
  kunde_id: string;
  anlage_id?: string | null;
  titel: string;
  beschreibung?: string;
  abrechnungsart: string;
  leistungstyp: string;
  // "Neuer Einsatz" in bestehendem Auftrag; ohne Wert legt der Server den Auftrag selbst an.
  auftrag_id?: string | null;
}): Promise<string> {
  const clientUuid = crypto.randomUUID();
  const db = await getDb();
  await db.put("outbox", {
    client_uuid: clientUuid,
    vorgang_id: null,
    kind: "vorgang",
    vorgangKundeId: payload.kunde_id,
    vorgangAnlageId: payload.anlage_id ?? null,
    vorgangTitel: payload.titel,
    vorgangBeschreibung: payload.beschreibung,
    vorgangAbrechnungsart: payload.abrechnungsart,
    vorgangLeistungstyp: payload.leistungstyp,
    vorgangAuftragId: payload.auftrag_id ?? null,
    created_at: new Date().toISOString(),
  });
  notify();
  return clientUuid;
}

/** Noch nicht gesendete Projekt-Eintraege (Bautagebuch, Behinderung) fuer die Anzeige in der Projektseite. */
export async function getProjektOutboxItems(projektId: string): Promise<OutboxItem[]> {
  const db = await getDb();
  return (await db.getAll("outbox")).filter((i) => i.projektId === projektId);
}

export async function getOutboxItems(vorgangId?: string): Promise<OutboxItem[]> {
  const db = await getDb();
  const items = await db.getAll("outbox");
  return vorgangId ? items.filter((i) => i.vorgang_id === vorgangId) : items;
}

export async function getOutboxCount(): Promise<number> {
  const db = await getDb();
  return db.count("outbox");
}

let syncing = false;

class DateiVerlorenError extends Error {}

const MELDUNG_FOTO_VERLOREN = "Foto ist auf dem Gerät nicht mehr vorhanden, bitte neu aufnehmen";
const MELDUNG_DOKUMENT_VERLOREN = "Datei ist auf dem Gerät nicht mehr vorhanden, bitte neu anhängen";

function verlorenMeldung(item: OutboxItem): string {
  return item.kind === "foto" || item.kind === "bautagebuch_foto" ? MELDUNG_FOTO_VERLOREN : MELDUNG_DOKUMENT_VERLOREN;
}

/** Liest einen Legacy-Blob; null, wenn die Datei verloren ist (iOS-Verweis ins Leere). */
async function legacyBytesLesen(blob: Blob | undefined): Promise<ArrayBuffer | null> {
  if (!blob) return null;
  try {
    const daten = await blob.arrayBuffer();
    return daten.byteLength > 0 ? daten : null;
  } catch {
    return null;
  }
}

/** Liefert den zu sendenden Blob; Legacy-Eintraege werden bei Erfolg auf *Daten
 * umgeschrieben, damit sie nicht erneut auf dem fluechtigen Verweis beruhen. */
async function dateiBlobFuer(item: OutboxItem, db: Awaited<ReturnType<typeof getDb>>): Promise<Blob> {
  const istFoto = item.kind === "foto" || item.kind === "bautagebuch_foto";
  const daten = istFoto ? item.fotoDaten : item.dokumentDaten;
  const typ = (istFoto ? item.fotoTyp : item.dokumentTyp) ?? "";
  if (daten) return new Blob([daten], { type: typ });

  const legacy = await legacyBytesLesen(istFoto ? item.fotoBlob : item.dokumentBlob);
  if (!legacy) throw new DateiVerlorenError();
  const { fotoBlob: _f, dokumentBlob: _d, ...rest } = item;
  const neu: OutboxItem = istFoto
    ? { ...rest, fotoDaten: legacy, fotoTyp: item.fotoBlob?.type || "image/jpeg" }
    : { ...rest, dokumentDaten: legacy, dokumentTyp: item.dokumentBlob?.type || "application/octet-stream" };
  await db.put("outbox", neu);
  return new Blob([legacy], { type: istFoto ? neu.fotoTyp : neu.dokumentTyp });
}

/** Frueher abgelehnte Datei-Eintraege ("file: Field required" = Datei war beim
 * Senden schon weg): Ist der Blob inzwischen lesbar, wird der Eintrag erneut
 * versendbar, sonst bekommt er die lokale Fehlermeldung. */
async function kaputteDateienWiederherstellen(db: Awaited<ReturnType<typeof getDb>>): Promise<void> {
  const alle = await db.getAll("outbox");
  for (const item of alle) {
    if (item.kind !== "foto" && item.kind !== "dokument") continue;
    if (!item.failed || item.fotoDaten || item.dokumentDaten) continue;
    if (!item.errorMessage?.includes("file: Field required")) continue;
    const istFoto = item.kind === "foto";
    const legacy = await legacyBytesLesen(istFoto ? item.fotoBlob : item.dokumentBlob);
    if (legacy) {
      const { fotoBlob: _f, dokumentBlob: _d, failed: _x, errorMessage: _e, fehlerLokal: _l, ...rest } = item;
      await db.put(
        "outbox",
        istFoto
          ? { ...rest, fotoDaten: legacy, fotoTyp: item.fotoBlob?.type || "image/jpeg" }
          : { ...rest, dokumentDaten: legacy, dokumentTyp: item.dokumentBlob?.type || "application/octet-stream" },
      );
    } else {
      await db.put("outbox", { ...item, errorMessage: verlorenMeldung(item), fehlerLokal: true });
    }
    notify();
  }
}

/** Discards a permanently failed item (the server rejected it outright, a
 * retry would just fail again the same way) so it stops taking up space in
 * the queue and the "nicht synchronisiert" list. */
export async function discardOutboxItem(clientUuid: string): Promise<void> {
  const db = await getDb();
  await db.delete("outbox", clientUuid);
  notify();
}

/** Sends queued items one at a time, oldest first, in original order.
 * A transient failure (network drop, timeout, 5xx) stops the whole run --
 * the same item is retried first on the next sync, preserving order. A
 * permanent rejection (4xx: the server looked at the request and said no)
 * would just fail again identically, so it's marked failed and left for the
 * user to see/discard instead of blocking every later item behind it. */
export async function syncOutbox(): Promise<void> {
  if (syncing || !navigator.onLine) return;
  syncing = true;
  try {
    const db = await getDb();
    await kaputteDateienWiederherstellen(db);
    const items = (await db.getAll("outbox"))
      .filter((i) => !i.failed)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));

    for (const item of items) {
      try {
        await sendOutboxItem(item, db);
        await db.delete("outbox", item.client_uuid);
        notify();
      } catch (err) {
        if (err instanceof DateiVerlorenError) {
          await db.put("outbox", { ...item, failed: true, fehlerLokal: true, errorMessage: verlorenMeldung(item) });
          notify();
          continue;
        }
        if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
          await db.put("outbox", { ...item, failed: true, errorMessage: err.message });
          notify();
          continue;
        }
        break;
      }
    }
  } finally {
    syncing = false;
  }
}

/** Aufnahmetag (lokaler Kalendertag) eines Outbox-Eintrags: so landet ein nachgereichtes Foto/Notiz im Bautagebuch des Tages, an dem es erfasst wurde. */
function aufnahmetag(createdAt: string): string {
  const d = new Date(createdAt);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function sendOutboxItem(
  item: OutboxItem,
  db: Awaited<ReturnType<typeof getDb>>,
): Promise<unknown> {
  if (item.kind === "bautagebuch_foto") {
    const formData = new FormData();
    formData.append("datei", await dateiBlobFuer(item, db), item.fotoName ?? "foto.jpg");
    formData.append("datum", aufnahmetag(item.created_at));
    // Die Outbox-ID macht ein erneutes Senden nach Verbindungsabbruch idempotent.
    formData.append("client_uuid", item.client_uuid);
    return apiFetchForm(`/api/projekte/${item.projektId}/bautagebuch/heute/foto`, formData);
  }

  if (item.kind === "bautagebuch_notiz") {
    return apiFetch(`/api/projekte/${item.projektId}/bautagebuch/heute/notiz`, {
      method: "POST",
      body: JSON.stringify({ ...item.bautagebuchNotiz, datum: aufnahmetag(item.created_at), client_uuid: item.client_uuid }),
    });
  }

  if (item.kind === "behinderung") {
    return apiFetch(`/api/projekte/${item.projektId}/behinderungen`, {
      method: "POST",
      body: JSON.stringify({ ...item.behinderung, client_uuid: item.client_uuid }),
    });
  }

  if (item.kind === "vorgang") {
    return apiFetch<Vorgang>("/api/vorgaenge", {
      method: "POST",
      body: JSON.stringify({
        kunde_id: item.vorgangKundeId,
        anlage_id: item.vorgangAnlageId ?? null,
        titel: item.vorgangTitel,
        beschreibung: item.vorgangBeschreibung,
        abrechnungsart: item.vorgangAbrechnungsart,
        leistungstyp: item.vorgangLeistungstyp,
        ...(item.vorgangAuftragId ? { auftrag_id: item.vorgangAuftragId } : {}),
        client_uuid: item.client_uuid,
      }),
    });
  }

  if (item.kind === "anlage_im_vorgang") {
    return apiFetch<VorgangAnlage>(`/api/vorgaenge/${item.vorgang_id}/anlagen/neu`, {
      method: "POST",
      body: JSON.stringify({ ...item.anlageNeu, id: item.client_uuid }),
    });
  }

  if (item.kind === "telefonat") {
    return apiFetch<Telefonat>("/api/telefonate", {
      method: "POST",
      body: JSON.stringify({ ...item.telefonat, client_uuid: item.client_uuid }),
    });
  }

  if (item.kind === "status") {
    return apiFetch<Vorgang>(`/api/vorgaenge/${item.vorgang_id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: item.statusValue }),
    });
  }

  if (item.kind === "kommentar") {
    return apiFetch<VorgangEvent>(`/api/vorgaenge/${item.vorgang_id}/events`, {
      method: "POST",
      body: JSON.stringify({
        event_type: "kommentar",
        body: item.body,
        kundensichtbar: item.kundensichtbar,
        partner_sichtbar: item.partnerSichtbar ?? false,
        client_uuid: item.client_uuid,
      }),
    });
  }

  if (item.kind === "dokument") {
    const formData = new FormData();
    formData.append("file", await dateiBlobFuer(item, db), item.dokumentName ?? "dokument");
    formData.append("kundensichtbar", String(item.kundensichtbar ?? false));
    formData.append("client_uuid", item.client_uuid);
    return apiFetchForm<VorgangEvent>(`/api/vorgaenge/${item.vorgang_id}/events/dokument`, formData);
  }

  const formData = new FormData();
  formData.append("file", await dateiBlobFuer(item, db), item.fotoName ?? "foto.jpg");
  formData.append("kundensichtbar", String(item.kundensichtbar ?? false));
  formData.append("client_uuid", item.client_uuid);
  return apiFetchForm<VorgangEvent>(`/api/vorgaenge/${item.vorgang_id}/events/foto`, formData);
}
