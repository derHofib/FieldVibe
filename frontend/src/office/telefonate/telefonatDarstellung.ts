import type { StatusKey } from "../../components/apple/status";
import type { Telefonat, TelefonatErgebnis } from "../../types";
import { istRueckrufOffen } from "../../utils/telefonat";

export const zeit = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function ergebnisToken(e: TelefonatErgebnis): StatusKey {
  return e === "erreicht" ? "erledigt" : e === "nicht_erreicht" ? "arbeit" : "geplant";
}

export type TelefonatGruppe = "rueckruf" | "heute" | "woche" | "frueher";

export const TELEFONAT_GRUPPEN_LABEL: Record<TelefonatGruppe, string> = {
  rueckruf: "Rückruf offen",
  heute: "Heute",
  woche: "Diese Woche",
  frueher: "Früher",
};

const REIHENFOLGE: TelefonatGruppe[] = ["rueckruf", "heute", "woche", "frueher"];

const tagesbeginn = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Offene Rückrufe zuerst (nach Fälligkeit), danach nach Beginn; innerhalb einer Gruppe neueste zuerst. */
export function gruppiereTelefonate(liste: Telefonat[], jetzt = new Date()): { gruppe: TelefonatGruppe; eintraege: Telefonat[] }[] {
  const heute = tagesbeginn(jetzt);
  const wocheStart = heute - ((jetzt.getDay() + 6) % 7) * 86_400_000;
  const buckets = new Map<TelefonatGruppe, Telefonat[]>();
  for (const t of liste) {
    const beginn = new Date(t.beginn).getTime();
    const g: TelefonatGruppe = istRueckrufOffen(t) ? "rueckruf" : beginn >= heute ? "heute" : beginn >= wocheStart ? "woche" : "frueher";
    (buckets.get(g) ?? buckets.set(g, []).get(g)!).push(t);
  }
  return REIHENFOLGE.filter((g) => buckets.has(g)).map((gruppe) => {
    const eintraege = buckets.get(gruppe)!;
    eintraege.sort((a, b) =>
      gruppe === "rueckruf"
        ? (a.rueckruf_am ?? "").localeCompare(b.rueckruf_am ?? "")
        : b.beginn.localeCompare(a.beginn),
    );
    return { gruppe, eintraege };
  });
}
