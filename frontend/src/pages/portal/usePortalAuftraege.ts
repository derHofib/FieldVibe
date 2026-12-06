import { useQuery } from "@tanstack/react-query";

import { ApiError } from "../../api/client";
import { kundenportalApi } from "../../api/endpoints";
import type { PortalAuftrag, PortalVorgang } from "../../types";

export type PortalAuftraegeAntwort =
  | { modus: "auftraege"; auftraege: PortalAuftrag[] }
  // Älterer Server ohne /kundenportal/auftraege (404): bisherige Vorgänge-Ansicht.
  | { modus: "vorgaenge"; vorgaenge: PortalVorgang[] };

export async function ladePortalAuftraege(): Promise<PortalAuftraegeAntwort> {
  try {
    return { modus: "auftraege", auftraege: await kundenportalApi.auftraege() };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return { modus: "vorgaenge", vorgaenge: await kundenportalApi.vorgaenge() };
    }
    throw err;
  }
}

export function usePortalAuftraege() {
  return useQuery({ queryKey: ["portal-auftraege"], queryFn: ladePortalAuftraege });
}
