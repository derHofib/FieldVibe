import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { ApiError } from "../../../api/client";
import { projektAkteApi, type ProjektDatei } from "../../../api/projektAkte";
import {
  getCachedProjektDateien,
  projektDateiBlob,
  projektDateienAbgleichen,
  projektDateienLaden,
} from "../../../offline/projektDateien";
import { plaeneSortiert } from "./projektLogik";

interface PlaeneAntwort {
  dateien: ProjektDatei[];
  /** Liste stammt aus dem Offline-Speicher, weil der Server nicht erreichbar war. */
  ausCache: boolean;
}

/** Für die Feld-App freigegebene Projektdateien (nur aktueller Stand). Online: Liste vom Server, danach werden die
 * Dateien bis 20 MB als Bytes in IndexedDB gelegt; offline: Liste und Dateien aus dem Offline-Speicher. */
export function usePlaene(projektId: string | undefined) {
  const queryClient = useQueryClient();
  const geladenFuer = useRef<string | null>(null);

  const liste = useQuery({
    queryKey: ["projekt-plaene", projektId],
    queryFn: async (): Promise<PlaeneAntwort> => {
      try {
        const antwort = await projektAkteApi.dateien(projektId!, { nur_aktuell: true });
        const dateien = plaeneSortiert(antwort.dateien.filter((d) => d.sichtbar_feld));
        await projektDateienAbgleichen(projektId!, dateien).catch(() => undefined);
        return { dateien, ausCache: false };
      } catch (err) {
        if (err instanceof ApiError) throw err;
        const zwischengespeichert = await getCachedProjektDateien(projektId!);
        if (zwischengespeichert.length > 0) {
          return { dateien: plaeneSortiert(zwischengespeichert.map((c) => c.meta)), ausCache: true };
        }
        throw err;
      }
    },
    enabled: !!projektId,
    // Offline soll die queryFn laufen und auf den Speicher zurückfallen, statt zu pausieren.
    networkMode: "always",
    retry: (n, e) => !(e instanceof ApiError) && n < 1,
  });

  const offline = useQuery({
    queryKey: ["projekt-plaene-offline", projektId],
    queryFn: async () => new Set((await getCachedProjektDateien(projektId!)).filter((c) => !!c.daten).map((c) => c.id)),
    enabled: !!projektId,
    networkMode: "always",
  });

  const dateien = liste.data?.dateien;
  const ausCache = liste.data?.ausCache ?? true;
  useEffect(() => {
    if (!projektId || !dateien || ausCache) return;
    // Je Anzeige der Liste einmal; Aktualisierungen (neuer Stand) kommen mit der nächsten Listenabfrage.
    const schluessel = `${projektId}:${dateien.map((d) => d.id).join(",")}`;
    if (geladenFuer.current === schluessel) return;
    geladenFuer.current = schluessel;
    void projektDateienLaden(
      projektId,
      dateien,
      async (d) => {
        const { url } = await projektAkteApi.dateiUrl(projektId, d.id);
        const antwort = await fetch(url);
        if (!antwort.ok) throw new Error("Download fehlgeschlagen");
        return { daten: await antwort.arrayBuffer(), typ: antwort.headers.get("content-type") };
      },
      () => void queryClient.invalidateQueries({ queryKey: ["projekt-plaene-offline", projektId] }),
    ).then(() => queryClient.invalidateQueries({ queryKey: ["projekt-plaene-offline", projektId] }));
  }, [projektId, dateien, ausCache, queryClient]);

  return { liste, dateien: dateien ?? [], offlineIds: offline.data ?? new Set<string>() };
}

/** Öffnet einen Plan: aus dem Offline-Speicher, sonst über die kurzlebige URL des Servers. */
export async function planOeffnen(projektId: string, datei: ProjektDatei): Promise<void> {
  const blob = await projektDateiBlob(datei.id);
  if (blob) {
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const { url } = await projektAkteApi.dateiUrl(projektId, datei.id);
  window.open(url, "_blank", "noopener");
}
