import type { AuslastungZelle } from "../../../api/projektAkte";

export type AuslastungTon = "ueber" | "voll" | "frei" | "abwesend" | "normal";

/** Ab diesem Anteil am Soll gilt eine Woche als voll (orange), darüber als überplant (rot). */
export const VOLL_AB = 0.9;

export function auslastungTon(z: AuslastungZelle): AuslastungTon {
  // Ganze Woche abwesend (Soll durch Urlaub o. ä. auf 0 gefallen): schraffiert statt "frei".
  if (z.abwesend_tage > 0 && z.soll_stunden === 0) return "abwesend";
  if (z.soll_stunden !== null && z.soll_stunden > 0) {
    if (z.stunden > z.soll_stunden) return "ueber";
    if (z.stunden >= z.soll_stunden * VOLL_AB) return "voll";
  }
  if (z.stunden === 0) return "frei";
  return "normal";
}

export function auslastungText(z: AuslastungZelle): string {
  const ton = auslastungTon(z);
  if (ton === "abwesend") return "–";
  if (ton === "frei") return "frei";
  return z.stunden.toLocaleString("de-DE", { maximumFractionDigits: 1 });
}

export function auslastungTitel(z: AuslastungZelle): string {
  const teile = [`${z.stunden.toLocaleString("de-DE", { maximumFractionDigits: 1 })} Std. geplant`];
  if (z.soll_stunden !== null) teile.push(`Soll ${z.soll_stunden.toLocaleString("de-DE", { maximumFractionDigits: 1 })} Std.`);
  else teile.push("kein Arbeitszeitmodell");
  if (z.abwesend_tage > 0) teile.push(`${z.abwesend_tage.toLocaleString("de-DE")} ${z.abwesend_tage === 1 ? "Tag" : "Tage"} abwesend`);
  return teile.join(" · ");
}

/** Montag (ISO-Datum) n Wochen vor/nach `montag`. */
export function wochenVersatz(montag: string, wochen: number): string {
  const d = new Date(`${montag}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + wochen * 7);
  return d.toISOString().slice(0, 10);
}

/** Startpunkt des Plans: Montag der aktuellen Woche abzüglich des Rückblicks. */
export function startMontag(jetzt: Date = new Date(), rueckblickWochen = 2): string {
  const d = new Date(Date.UTC(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - rueckblickWochen * 7);
  return d.toISOString().slice(0, 10);
}
