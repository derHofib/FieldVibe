import type { Angebot, AngebotStatus } from "../../types";

export type AngebotKachel = "entwuerfe" | "versendet" | "ohne_antwort" | "angenommen";

export const ANGEBOT_KACHELN: readonly AngebotKachel[] = ["entwuerfe", "versendet", "ohne_antwort", "angenommen"];

export function angebotKachelAusParam(wert: string | null): AngebotKachel | null {
  return ANGEBOT_KACHELN.includes(wert as AngebotKachel) ? (wert as AngebotKachel) : null;
}

/** Query-Parameter für GET /angebote; Kachel und Status aus der Filterleiste schließen sich aus, die Kachel gewinnt. */
export function angebotListenParameter({
  kachel,
  status,
  kundeId,
  q,
}: {
  kachel: AngebotKachel | null;
  status: AngebotStatus[];
  kundeId?: string;
  q?: string;
}): Record<string, string> {
  const p: Record<string, string> = {};
  if (kachel === "entwuerfe") p.status = "entwurf";
  else if (kachel === "versendet") p.status = "versendet";
  else if (kachel === "angenommen") p.status = "angenommen";
  else if (kachel === "ohne_antwort") p.ohne_antwort = "true";
  else if (status.length > 0) p.status = status.join(",");
  if (kundeId) p.kunde_id = kundeId;
  if (q?.trim()) p.q = q.trim();
  return p;
}

export type AngebotZeilenAktion = "bearbeiten" | "nachfassen" | "auftrag" | null;

export function angebotZeilenAktion(a: Pick<Angebot, "status" | "auftrag_id">): AngebotZeilenAktion {
  if (a.status === "entwurf") return "bearbeiten";
  if (a.status === "versendet") return "nachfassen";
  if (a.status === "angenommen" && a.auftrag_id) return "auftrag";
  return null;
}
