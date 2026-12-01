import type { VorgangEvent } from "../../../types";

/** Zwei "anlage_angelegt"-Events derselben Person werden zusammengefasst, wenn
 * sie direkt aufeinander folgen und höchstens so weit auseinander liegen. */
const BUENDEL_FENSTER_MS = 2 * 60 * 1000;

export interface AnlageAngelegtPayload {
  anzahl: number;
  bezeichnungen: string[];
  anlagentypen: string[];
}

function text(wert: unknown): string | null {
  return typeof wert === "string" && wert.trim() ? wert.trim() : null;
}

/** Liest die Anzeige-Daten eines (ggf. gebündelten) Events. */
export function anlageAngelegtPayload(event: VorgangEvent): AnlageAngelegtPayload {
  const p = event.payload as { anzahl?: unknown; bezeichnungen?: unknown; anlagentypen?: unknown };
  const bezeichnungen = Array.isArray(p.bezeichnungen)
    ? p.bezeichnungen.filter((b): b is string => typeof b === "string")
    : [text(event.payload.bezeichnung)].filter((b): b is string => !!b);
  const anlagentypen = Array.isArray(p.anlagentypen)
    ? p.anlagentypen.filter((t): t is string => typeof t === "string")
    : [text(event.payload.anlagentyp)].filter((t): t is string => !!t);
  const anzahl = typeof p.anzahl === "number" ? p.anzahl : 1;
  return { anzahl, bezeichnungen, anlagentypen };
}

/** Bündelt aufeinanderfolgende "anlage_angelegt"-Events (Liste neueste zuerst) zu einem
 * Eintrag, damit vier Wallboxen nicht vier Verlaufszeilen erzeugen. Der Sammel-Eintrag
 * behält id und Zeit des neuesten Events; ein dazwischenliegendes anderes Event trennt. */
export function buendleAnlageEvents(events: VorgangEvent[]): VorgangEvent[] {
  const ergebnis: VorgangEvent[] = [];
  // Zeit des jeweils ältesten Events im aktuellen Bündel (Liste läuft absteigend).
  let aeltesteZeit = 0;
  for (const event of events) {
    const letzter = ergebnis[ergebnis.length - 1];
    const zeit = new Date(event.created_at).getTime();
    if (
      event.event_type === "anlage_angelegt" &&
      letzter?.event_type === "anlage_angelegt" &&
      letzter.author_user_id === event.author_user_id &&
      aeltesteZeit - zeit <= BUENDEL_FENSTER_MS
    ) {
      const alt = anlageAngelegtPayload(letzter);
      const neu = anlageAngelegtPayload(event);
      ergebnis[ergebnis.length - 1] = {
        ...letzter,
        payload: {
          ...letzter.payload,
          anzahl: alt.anzahl + neu.anzahl,
          // Ältere Anlagen stehen vorn: chronologische Lesereihenfolge.
          bezeichnungen: [...neu.bezeichnungen, ...alt.bezeichnungen],
          anlagentypen: Array.from(new Set([...neu.anlagentypen, ...alt.anlagentypen])),
        },
      };
      aeltesteZeit = zeit;
      continue;
    }
    ergebnis.push(event);
    aeltesteZeit = zeit;
  }
  return ergebnis;
}
