import type { BrauchtDichZaehler, ProjektListenKennzahlen } from "../../api/projektAkte";
import type { Projekt } from "../../types";
import { heuteIso } from "../../utils/format";

const TAG = 86_400_000;
const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

export type ProjektKachel = "laufend" | "braucht_dich" | "ueber_plan";
export type ProjektAnsicht = "liste" | "phasen" | "zeitachse";

/** Kalendertag als UTC-Mitternacht, damit Zeitzonen keine halben Tage in die Balken schieben. */
export function tagMs(iso: string): number {
  return Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
}

export const istLaufend = (p: Projekt) => !p.archiviert && (p.phase ?? "umsetzung") !== "abgeschlossen";

/** Fortschritt = erledigte Einsätze (stornierte zählen als erledigt, wie am Auftrag). */
export function fortschritt(p: Projekt): { erledigt: number; gesamt: number; prozent: number } | null {
  if (p.anzahl_vorgaenge === undefined || p.anzahl_offen === undefined) return null;
  const gesamt = p.anzahl_vorgaenge;
  const erledigt = gesamt - p.anzahl_offen;
  return { erledigt, gesamt, prozent: gesamt > 0 ? Math.round((erledigt / gesamt) * 100) : 0 };
}

export interface Achse {
  von: number;
  bis: number;
  heute: number;
}

/** Gemeinsame Zeitachse aller Projekte mit Zeitraum; heute liegt immer darauf. null, wenn kein Projekt einen hat. */
export function zeitachse(projekte: Projekt[], heute: string = heuteIso()): Achse | null {
  const tage = projekte.flatMap((p) => [p.start_am, p.ende_am]).filter((d): d is string => !!d).map(tagMs);
  if (tage.length === 0) return null;
  const h = tagMs(heute);
  const von = Math.min(h, ...tage);
  const bis = Math.max(h, ...tage) + TAG;
  return { von, bis, heute: h };
}

export function achsenAnteil(ms: number, achse: Achse): number {
  return Math.min(1, Math.max(0, (ms - achse.von) / Math.max(achse.bis - achse.von, TAG)));
}

export function achsenText(achse: Achse): string {
  const von = new Date(achse.von);
  const bis = new Date(achse.bis - TAG);
  const a = MONATE[von.getUTCMonth()];
  const b = MONATE[bis.getUTCMonth()];
  return a === b && von.getUTCFullYear() === bis.getUTCFullYear() ? a : `${a} – ${b}`;
}

/** Rot, wenn etwas blockiert oder über der Zeit/dem Budget ist; nur offene Angebote sind "wartet". */
export function brauchtDichDringend(z: BrauchtDichZaehler): boolean {
  return z.gesamt - z.angebote_offen > 0;
}

export interface KachelWerte {
  laufend: number;
  planung: number;
  abnahme: number;
  brauchtDich: number;
  behinderungen: number;
  meilensteine: number;
  /** null ohne Recht projekte.budget_sehen. */
  auftragswert: number | null;
  abgerechnet: number | null;
  ueberPlan: number | null;
}

/** Kacheln über allen laufenden Projekten (nicht nur den gefilterten), damit sie als Filter stabil bleiben. */
export function kachelWerte(projekte: Projekt[], kennzahlen: Map<string, ProjektListenKennzahlen>): KachelWerte {
  const laufende = projekte.filter(istLaufend);
  const mitBudget = laufende.some((p) => kennzahlen.get(p.id)?.budget);
  const w: KachelWerte = {
    laufend: laufende.length,
    planung: laufende.filter((p) => p.phase === "planung").length,
    abnahme: laufende.filter((p) => p.phase === "abnahme").length,
    brauchtDich: 0,
    behinderungen: 0,
    meilensteine: 0,
    auftragswert: mitBudget ? 0 : null,
    abgerechnet: mitBudget ? 0 : null,
    ueberPlan: mitBudget ? 0 : null,
  };
  for (const p of laufende) {
    const k = kennzahlen.get(p.id);
    if (!k) continue;
    w.brauchtDich += k.braucht_dich.gesamt;
    w.behinderungen += k.braucht_dich.behinderungen;
    w.meilensteine += k.braucht_dich.meilensteine_ueberfaellig;
    if (k.budget && w.auftragswert !== null) {
      w.auftragswert += Number(k.budget.auftragswert);
      w.abgerechnet! += Number(k.budget.abgerechnet);
      if (k.budget.ueber_plan) w.ueberPlan! += 1;
    }
  }
  return w;
}

export function kachelPasst(kachel: ProjektKachel, p: Projekt, k: ProjektListenKennzahlen | undefined): boolean {
  if (kachel === "laufend") return istLaufend(p);
  if (kachel === "braucht_dich") return istLaufend(p) && (k?.braucht_dich.gesamt ?? 0) > 0;
  return istLaufend(p) && !!k?.budget?.ueber_plan;
}

export function kachelAusParam(wert: string | null): ProjektKachel | null {
  return wert === "laufend" || wert === "braucht_dich" || wert === "ueber_plan" ? wert : null;
}

/** Projekt zur URL-Angabe `?projekt=` finden: Nummer (P-0012) oder UUID aus alten Links. */
export function projektZuParam(projekte: Projekt[], wert: string | null): Projekt | undefined {
  if (!wert) return undefined;
  const gross = wert.toUpperCase();
  return projekte.find((p) => p.id === wert || p.projektnummer === gross);
}

export const projektSchluessel = (p: Projekt) => p.projektnummer ?? p.id;
