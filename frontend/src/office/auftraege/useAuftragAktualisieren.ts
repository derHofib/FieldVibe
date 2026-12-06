import { useMutation, useQueryClient } from "@tanstack/react-query";

import { auftraegeApi } from "../../api/endpoints";

/** PATCH am Auftrag; danach Auftrag, Listen, Einsätze und Projekte neu laden (der Server zieht Einsätze mit). */
export function useAuftragAktualisieren(auftragId: string, onFertig?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof auftraegeApi.update>[1]) => auftraegeApi.update(auftragId, body),
    onSuccess: () => {
      for (const key of [["auftraege"], ["vorgaenge"], ["vorgang"], ["feed"], ["projekte"]]) {
        queryClient.invalidateQueries({ queryKey: key });
      }
      onFertig?.();
    },
  });
}
