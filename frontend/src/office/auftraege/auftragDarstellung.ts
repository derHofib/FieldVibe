import { GRUPPEN_LABEL, gruppiereNachFaelligkeit } from "../../config/vorgangDarstellung";
import type { Auftrag, AuftragStatus, AuftragSummen } from "../../types";
import { AUFTRAG_STATUS_LABEL } from "../../utils/verknuepfung";

export type AuftragGruppierung = "faelligkeit" | "status" | "kunde" | "projekt" | "keine";

export const AUFTRAG_GRUPPIERUNGEN: { wert: AuftragGruppierung; label: string }[] = [
  { wert: "faelligkeit", label: "Fälligkeit" },
  { wert: "status", label: "Status" },
  { wert: "kunde", label: "Kunde" },
  { wert: "projekt", label: "Projekt" },
];

/** Reihenfolge der Auftragsstatus in Kanban-Spalten und Statusgruppen. */
export const AUFTRAG_STATUS_REIHENFOLGE: AuftragStatus[] = ["angebot", "offen", "in_arbeit", "abgeschlossen", "abgerechnet"];

/** Offen = noch in Arbeit am Auftrag; "Fertig" wartet auf die Abrechnung und steht unter "Abrechenbar". */
export const istAuftragOffen = (status: AuftragStatus) => status === "angebot" || status === "offen" || status === "in_arbeit";

export interface AuftragsGruppeAnzeige {
  key: string;
  titel: string;
  auftraege: Auftrag[];
  warnung?: boolean;
}

/** Ältere Server-Stände liefern die Einsatz-Zähler nur unter dem alten Namen. */
export const einsaetzeGesamt = (a: Auftrag) => a.einsaetze_gesamt ?? a.vorgaenge_gesamt ?? 0;
export const einsaetzeErledigt = (a: Auftrag) => a.einsaetze_erledigt ?? a.vorgaenge_erledigt ?? 0;

export function gruppiereAuftraege(auftraege: Auftrag[], art: AuftragGruppierung): AuftragsGruppeAnzeige[] {
  if (art === "keine") return [{ key: "alle", titel: "Alle", auftraege }];
  if (art === "faelligkeit") {
    return gruppiereNachFaelligkeit(auftraege.map((a) => ({ a, faelligkeit_am: a.faelligkeit_am ?? null }))).map((g) => ({
      key: g.gruppe,
      titel: GRUPPEN_LABEL[g.gruppe],
      auftraege: g.cards.map((c) => c.a),
      warnung: g.gruppe === "ueberfaellig",
    }));
  }
  if (art === "status") {
    return AUFTRAG_STATUS_REIHENFOLGE.concat("storniert")
      .map((s) => ({ key: s, titel: AUFTRAG_STATUS_LABEL[s], auftraege: auftraege.filter((a) => a.status === s) }))
      .filter((g) => g.auftraege.length > 0);
  }
  const schluessel = (a: Auftrag) => (art === "kunde" ? a.kunde_name : a.projekt_name) ?? "";
  const leer = art === "kunde" ? "Ohne Kunde" : "Ohne Projekt";
  const buckets = new Map<string, Auftrag[]>();
  for (const a of auftraege) (buckets.get(schluessel(a)) ?? buckets.set(schluessel(a), []).get(schluessel(a))!).push(a);
  return [...buckets]
    .sort(([x], [y]) => (x === "" ? 1 : y === "" ? -1 : x.localeCompare(y, "de")))
    .map(([name, liste]) => ({ key: name || "__leer", titel: name || leer, auftraege: liste }));
}

/** Minuten als "11:55" (Stunden:Minuten). */
export function formatMinuten(minuten: number): string {
  const m = Math.max(0, Math.round(minuten));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** "Fr., 04.12., 08:00" */
export function formatTermin(iso: string): string {
  const d = new Date(iso);
  const tag = d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  const zeit = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${tag}, ${zeit}`;
}

/** Vergangene Termine eines erledigten Einsatzes: ein Tag "Do., 12.11.", mehrere "02. – 04.12.". */
export function formatTerminSpanne(von: string, bis?: string | null): string {
  const a = new Date(von);
  const b = bis ? new Date(bis) : a;
  if (a.toDateString() === b.toDateString()) return a.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  const ende = b.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
  const anfang =
    a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
      ? `${String(a.getDate()).padStart(2, "0")}.`
      : a.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
  return `${anfang} – ${ende}`;
}

/** Schritte der Statusleiste; ohne Angebot im Verlauf entfällt der erste Schritt. */
export function statusSchritte(status: AuftragStatus, mitAngebot: boolean): { schritte: string[]; aktuell: number } {
  const alle: AuftragStatus[] = mitAngebot ? AUFTRAG_STATUS_REIHENFOLGE : AUFTRAG_STATUS_REIHENFOLGE.filter((s) => s !== "angebot");
  const index = alle.indexOf(status);
  // Storniert steht ausserhalb der Kette: nichts als erledigt markieren.
  return { schritte: alle.map((s) => AUFTRAG_STATUS_LABEL[s]), aktuell: status === "storniert" ? -1 : index };
}

/** Abgerechnet im Verhältnis zum Angebot, in Prozent (0-100), oder null ohne Angebotssumme. */
export function abgerechnetAnteil(summen: Pick<AuftragSummen, "abgerechnet_netto" | "angebot_netto"> | undefined): number | null {
  const angebot = Number(summen?.angebot_netto);
  if (!summen || !Number.isFinite(angebot) || angebot <= 0) return null;
  return Math.min(100, Math.round((Number(summen.abgerechnet_netto) / angebot) * 100));
}
