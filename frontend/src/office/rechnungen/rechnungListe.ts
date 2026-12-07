import type { Rechnung, RechnungenFilter } from "../../types";

export type RechnungKachel = "abrechenbar" | "entwuerfe" | "offen" | "ueberfaellig" | "bezahlt";

export const RECHNUNG_KACHELN: readonly RechnungKachel[] = ["abrechenbar", "entwuerfe", "offen", "ueberfaellig", "bezahlt"];

export function kachelAusParam(wert: string | null): RechnungKachel | null {
  return RECHNUNG_KACHELN.includes(wert as RechnungKachel) ? (wert as RechnungKachel) : null;
}

const isoTag = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Serverfilter je Kachel; deckungsgleich mit GET /rechnungen/kennzahlen, damit Zahl und Liste zusammenpassen.
 * "abrechenbar" filtert keine Rechnungen, sondern zeigt die Arbeitsliste der Aufträge. */
export function kachelFilter(kachel: RechnungKachel | null, heute: Date = new Date()): RechnungenFilter {
  switch (kachel) {
    case "entwuerfe":
      return { status: ["entwurf"] };
    case "offen":
      return { status: ["versendet", "teilweise_bezahlt"], nur_offen: true };
    case "ueberfaellig":
      return { nur_ueberfaellig: true };
    case "bezahlt":
      return { status: ["bezahlt"], bezahlt_von: isoTag(new Date(heute.getFullYear(), heute.getMonth(), 1)) };
    default:
      return {};
  }
}

export type ZeilenAktion = "bearbeiten" | "zahlung" | "erinnern" | null;

/** Eine Aktion je Zeile, passend zum Stand (Konzept 5.3): Entwurf weiterschreiben, Überfälliges anmahnen,
 * sonst Offenes als Zahlung erfassen. Storno-Belege und Gutschriften bekommen keine Aktion. */
export function zeilenAktion(r: Pick<Rechnung, "status" | "ist_ueberfaellig" | "ist_storno" | "offener_betrag" | "rechnungsart">): ZeilenAktion {
  if (r.status === "entwurf") return "bearbeiten";
  if (r.ist_storno || r.rechnungsart === "gutschrift" || r.status === "storniert" || r.status === "bezahlt") return null;
  if (Number(r.offener_betrag) <= 0) return null;
  if (r.ist_ueberfaellig) return "erinnern";
  return "zahlung";
}

/** "seit gestern", "seit 9 Tagen" für den Block "Fertig und noch nicht abgerechnet"; ohne Datum leer. */
export function fertigSeitText(iso: string | null, heute: Date = new Date()): string {
  if (!iso) return "";
  const tage = Math.floor((new Date(isoTag(heute)).getTime() - new Date(iso.slice(0, 10)).getTime()) / 86_400_000);
  if (tage <= 0) return "seit heute";
  if (tage === 1) return "seit gestern";
  return `seit ${tage} Tagen`;
}

export function monatsName(heute: Date = new Date()): string {
  return heute.toLocaleDateString("de-DE", { month: "long" });
}

export const ERINNERUNG_TEXT = (nummer: string, faellig: string | null) =>
  `Guten Tag,\n\nzu unserer Rechnung ${nummer}${faellig ? ` vom Fälligkeitsdatum ${faellig}` : ""} konnten wir noch keinen Zahlungseingang feststellen. ` +
  "Bitte prüfen Sie die Zahlung. Die Rechnung finden Sie noch einmal im Anhang.\n\nSollte sich Ihre Zahlung mit dieser Nachricht überschnitten haben, betrachten Sie sie bitte als gegenstandslos.\n\nMit freundlichen Grüßen";
