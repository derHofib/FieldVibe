import type { ProjektDatei } from "../../../api/projektAkte";
import type { EinsatzKurz, ProjektAufgabe } from "../../../types";
import { datumZuIso } from "../../../utils/format";

export type FeldReiter = "uebersicht" | "plaene" | "aufgaben" | "tagebuch";
export const FELD_REITER: FeldReiter[] = ["uebersicht", "plaene", "aufgaben", "tagebuch"];

/** URL-Segment (auch aus Links der Office-Akte und des Backends) auf den Feld-Reiter abbilden. */
export function reiterAusSegment(segment: string | undefined): FeldReiter {
  switch (segment) {
    case "plaene":
    case "dateien":
      return "plaene";
    case "aufgaben":
    case "boards":
      return "aufgaben";
    case "tagebuch":
    case "bautagebuch":
      return "tagebuch";
    default:
      return "uebersicht";
  }
}

const NEU_TAGE = 7;

/** "neu" = jünger als sieben Tage; `jetzt` für Tests. */
export function istNeu(erstellt: string, jetzt: number = Date.now()): boolean {
  return jetzt - new Date(erstellt).getTime() < NEU_TAGE * 86_400_000;
}

/** "04.12." aus einem Zeitstempel (lokaler Kalendertag). */
export function tagKurz(zeitstempel: string): string {
  const d = new Date(zeitstempel);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.`;
}

export function uhrzeit(zeitstempel: string): string {
  return new Date(zeitstempel).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}

/** Neueste zuerst; innerhalb der Liste bleibt die Serverreihenfolge nicht erhalten. */
export function plaeneSortiert(dateien: ProjektDatei[]): ProjektDatei[] {
  return [...dateien].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Zweite Zeile eines Plans: "Stand C · neu seit 04.12." bzw. Stand oder Datum. */
export function planUnterzeile(d: ProjektDatei, jetzt: number = Date.now()): string {
  const teile: string[] = [];
  if (d.stand) teile.push(`Stand ${d.stand}`);
  if (istNeu(d.created_at, jetzt)) teile.push(`neu seit ${tagKurz(d.created_at)}`);
  else if (!d.stand) teile.push(tagKurz(d.created_at));
  return teile.join(" · ");
}

export interface EinsatzHeute {
  einsatz: EinsatzKurz;
  auftragsnummer: string | null;
  auftragTitel: string;
  /** "Einsatz 2 von 4" im Auftrag. */
  position: number;
  gesamt: number;
}

/** Eigene Einsätze, die heute einen Termin haben oder gerade laufen. `heute` = lokaler Kalendertag (YYYY-MM-DD). */
export function einsaetzeHeute(
  auftraege: { auftragsnummer: string | null; titel: string; einsaetze_gesamt?: number; einsaetze: EinsatzKurz[] }[],
  userId: string | undefined,
  heute: string = datumZuIso(new Date()),
): EinsatzHeute[] {
  if (!userId) return [];
  const treffer: EinsatzHeute[] = [];
  for (const a of auftraege) {
    for (const e of a.einsaetze) {
      if (e.nur_kurz || e.zugewiesener_user_id !== userId) continue;
      if (e.status === "abgeschlossen" || e.status === "abgerechnet" || e.status === "storniert") continue;
      const heutigerTermin = !!e.naechster_termin_start && datumZuIso(new Date(e.naechster_termin_start)) === heute;
      if (!heutigerTermin && !e.laeuft) continue;
      treffer.push({ einsatz: e, auftragsnummer: a.auftragsnummer, auftragTitel: a.titel, position: e.einsatz_position, gesamt: a.einsaetze_gesamt ?? a.einsaetze.length });
    }
  }
  return treffer.sort((x, y) => (x.einsatz.naechster_termin_start ?? "").localeCompare(y.einsatz.naechster_termin_start ?? ""));
}

/** Eigene Karten eines Projekts: mir zugewiesen, offene zuerst nach Fälligkeit. */
export function eigeneKarten(karten: ProjektAufgabe[], userId: string | undefined): ProjektAufgabe[] {
  if (!userId) return [];
  return karten
    .filter((k) => k.zugewiesen_an === userId && !!k.board_id)
    .sort((a, b) => {
      if (!!a.erledigt_am !== !!b.erledigt_am) return a.erledigt_am ? 1 : -1;
      return (a.faelligkeit_am ?? "9999").localeCompare(b.faelligkeit_am ?? "9999");
    });
}
