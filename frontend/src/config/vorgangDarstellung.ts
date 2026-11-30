import { STATUS_PILLE_KLASSE, vorgangStatusZuToken } from "../components/apple/status";
import type { FeedCard, VorgangStatus } from "../types";
import { heuteIso } from "../utils/format";

/** Beschriftungen und Farbklassen der Vorgangs-Status, gemeinsam genutzt von
 * Feld-App (pages/feld/FeedPage.tsx) und Desktop-Oberflaeche (office/). Zwei
 * Kopien wuerden bei jedem neuen Status auseinanderlaufen. */

export const STATUS_LABEL: Record<VorgangStatus, string> = {
  neu: "Neu",
  geplant: "Geplant",
  in_arbeit: "In Arbeit",
  wartet_kunde: "Wartet auf Kunde",
  abgeschlossen: "Abgeschlossen",
  abgerechnet: "Abgerechnet",
  storniert: "Storniert",
};

// Pille in Statusfarbe (Fläche + Text aus den Status-Tokens); Aufrufer ergänzen
// nur Padding und Schrift. Der Radius ist enthalten, Farbe allein trägt den Status
// nicht -- das Label steht immer daneben.
export const STATUS_BADGE = Object.fromEntries(
  (Object.keys(STATUS_LABEL) as VorgangStatus[]).map((s) => [
    s,
    `rounded-[var(--radius-ap-pill)] ${STATUS_PILLE_KLASSE[vorgangStatusZuToken(s)]}`,
  ]),
) as Record<VorgangStatus, string>;

/** Für Stellen, die den Status nur als String kennen (z. B. Suchtreffer,
 * Auswertungen nach Status) -- unbekannte Werte werden unverändert gezeigt. */
export function statusLabel(status: string): string {
  return (STATUS_LABEL as Record<string, string>)[status] ?? status;
}

export const LEISTUNGSTYP_LABEL: Record<string, string> = {
  installation: "Installation",
  pruefung: "Prüfung",
  wartung: "Wartung",
  stoerung: "Störung",
  beratung: "Beratung",
  planung: "Planung",
};

/** Spalten des Kanban-Boards. "abgerechnet"/"storniert" fehlen bewusst -- sie
 * sind Endzustaende, die eine Arbeitsansicht nur zumuellen wuerden. */
export const KANBAN_SPALTEN: VorgangStatus[] = [
  "neu",
  "geplant",
  "in_arbeit",
  "wartet_kunde",
  "abgeschlossen",
];

export function istUeberfaellig(faelligkeitAm: string | null): boolean {
  if (!faelligkeitAm) return false;
  return faelligkeitAm < heuteIso();
}

export function tageSeit(iso: string): number {
  const diff = Date.now() - new Date(iso).getTime();
  return Math.floor(diff / 86_400_000);
}

/** Gruppierung nach Faelligkeit -- urspruenglich nur im Feed der Feld-App,
 * jetzt auch von der Office-Vorgaengeliste/dem Raster genutzt (siehe
 * Design-Vorschlag "Feed neu gedacht"). */
export type FaelligkeitsGruppe = "ueberfaellig" | "heute" | "diese_woche" | "ohne_frist";

export const GRUPPEN_LABEL: Record<FaelligkeitsGruppe, string> = {
  ueberfaellig: "Überfällig",
  heute: "Heute fällig",
  diese_woche: "Diese Woche",
  ohne_frist: "Ohne Frist",
};

export const GRUPPEN_REIHENFOLGE: FaelligkeitsGruppe[] = ["ueberfaellig", "heute", "diese_woche", "ohne_frist"];

export function faelligkeitsGruppe(card: Pick<FeedCard, "faelligkeit_am">): FaelligkeitsGruppe {
  const iso = card.faelligkeit_am?.slice(0, 10);
  if (!iso) return "ohne_frist";
  const heute = heuteIso();
  if (iso < heute) return "ueberfaellig";
  if (iso === heute) return "heute";
  return "diese_woche";
}

// Karten nach Faelligkeit gruppieren, damit man beim Durchscrollen sofort
// sieht, was zuerst dran ist, statt jede Karte einzeln nach Datum abzusuchen.
// Reihenfolge innerhalb einer Gruppe bleibt wie vom Server sortiert.
export function gruppiereNachFaelligkeit<T extends Pick<FeedCard, "faelligkeit_am">>(
  cards: T[],
): { gruppe: FaelligkeitsGruppe; cards: T[] }[] {
  const buckets = new Map<FaelligkeitsGruppe, T[]>();
  for (const card of cards) {
    const gruppe = faelligkeitsGruppe(card);
    (buckets.get(gruppe) ?? buckets.set(gruppe, []).get(gruppe)!).push(card);
  }
  return GRUPPEN_REIHENFOLGE.filter((g) => buckets.has(g)).map((gruppe) => ({ gruppe, cards: buckets.get(gruppe)! }));
}

/** Priorität eines Vorgangs: 1 (niedrig) bis 5 (hoch), wie im Backend (`ge=1, le=5`). */
export const PRIORITAET_LABEL: Record<number, string> = {
  1: "Niedrig",
  2: "Eher niedrig",
  3: "Normal",
  4: "Erhöht",
  5: "Dringend",
};

export const PRIORITAET_STUFEN = [1, 2, 3, 4, 5] as const;

export const prioritaetLabel = (p: number): string => PRIORITAET_LABEL[p] ?? String(p);

/** "4 · Erhöht" für Kacheln und Auswahllisten. */
export const prioritaetText = (p: number): string => `${p} · ${prioritaetLabel(p)}`;

/** Flaggenfarbe: ab Stufe 4 Statusfarbe (Erhöht = arbeit, Dringend = fehlt), sonst neutral. */
export const prioritaetIconKlasse = (p: number): string | undefined =>
  p >= 5 ? "text-st-fehlt" : p === 4 ? "text-st-arbeit" : undefined;
