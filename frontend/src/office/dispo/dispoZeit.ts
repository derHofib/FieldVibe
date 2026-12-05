import type { AbwesenheitKalenderEintrag, ArbeitszeitSoll, Termin } from "../../types";
import { SOLL_WOCHENTAG_FELDER } from "../../types";

export type DispoAnsicht = "tag" | "woche" | "monat";

/** Beschriftung eines Termin-Blocks: "A-00051 · Einsatztitel", sonst nur der Titel. */
export function terminBeschriftung(t: Pick<Termin, "titel" | "auftragsnummer">): string {
  return t.auftragsnummer ? `${t.auftragsnummer} · ${t.titel}` : t.titel;
}

export function addTage(d: Date, n: number): Date {
  const date = new Date(d);
  date.setDate(date.getDate() + n);
  return date;
}

function tagesBeginn(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Lokales Kalenderdatum als "YYYY-MM-DD" (kein toISOString: das springt in UTC auf den Vortag). */
export function datumKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function wochenBeginn(d: Date): Date {
  const tag = tagesBeginn(d);
  return addTage(tag, -((tag.getDay() + 6) % 7));
}

/** ISO 8601: Woche mit dem ersten Donnerstag des Jahres ist KW 1. */
export function isoKalenderwoche(d: Date): number {
  const donnerstag = addTage(wochenBeginn(d), 3);
  const jahresStart = new Date(donnerstag.getFullYear(), 0, 1);
  const tageSeitStart = Math.round((donnerstag.getTime() - jahresStart.getTime()) / 86400000);
  return Math.floor(tageSeitStart / 7) + 1;
}

export function monatsBeginn(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function tageImMonat(d: Date): Date[] {
  const anzahl = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return Array.from({ length: anzahl }, (_, i) => new Date(d.getFullYear(), d.getMonth(), i + 1));
}

export function terminStunden(t: Pick<Termin, "start_at" | "ende_at">): number {
  return Math.max(0, (new Date(t.ende_at).getTime() - new Date(t.start_at).getTime()) / 3600000);
}

/** Geplante Stunden eines Technikers im Zeitraum [von, bis). Abgesagte zählen nicht;
 * ein Termin über Mitternacht zählt komplett am Starttag. */
export function geplanteStunden(termine: Termin[], technikerId: string, von: Date, bis: Date): number {
  return termine
    .filter((t) => {
      if (t.techniker_id !== technikerId || t.status === "abgesagt") return false;
      const start = new Date(t.start_at).getTime();
      return start >= von.getTime() && start < bis.getTime();
    })
    .reduce((summe, t) => summe + terminStunden(t), 0);
}

/** Wochen-Soll aus dem zum Wochenbeginn gültigen Eintrag (größtes gueltig_ab <= Wochenbeginn);
 * null, wenn keiner gilt. */
export function wochenSoll(eintraege: ArbeitszeitSoll[] | undefined, wochenbeginn: Date): number | null {
  const key = datumKey(wochenbeginn);
  const gueltig = (eintraege ?? [])
    .filter((e) => e.gueltig_ab <= key)
    .sort((a, b) => (a.gueltig_ab < b.gueltig_ab ? 1 : -1))[0];
  if (!gueltig) return null;
  return SOLL_WOCHENTAG_FELDER.reduce((summe, f) => summe + (parseFloat(gueltig[f]) || 0), 0);
}

export function formatStunden(h: number): string {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(Math.round(h * 10) / 10);
}

export interface AbwesenheitAmTag {
  art: AbwesenheitKalenderEintrag["art"];
  halb: boolean;
}

export function abwesenheitAmTag(
  eintraege: AbwesenheitKalenderEintrag[] | undefined,
  userId: string,
  tag: Date,
): AbwesenheitAmTag | null {
  const key = datumKey(tag);
  const treffer = (eintraege ?? []).filter((e) => e.user_id === userId && e.von <= key && key <= e.bis);
  if (treffer.length === 0) return null;
  const e = treffer[0];
  const halb = (key === e.von && e.halber_tag_von) || (key === e.bis && e.halber_tag_bis);
  return { art: e.art, halb };
}

const MONATE = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

function kurz(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
}

/** Text im Datumsfeld des Seitenkopfs je Ansicht. */
export function zeitraumLabel(ansicht: DispoAnsicht, tag: Date): string {
  if (ansicht === "tag") {
    return tag.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  }
  if (ansicht === "monat") return `${MONATE[tag.getMonth()]} ${tag.getFullYear()}`;
  const mo = wochenBeginn(tag);
  return `KW ${isoKalenderwoche(tag)} · ${kurz(mo)}–${kurz(addTage(mo, 4))}`;
}
