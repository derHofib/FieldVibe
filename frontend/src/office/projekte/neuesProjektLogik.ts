import type { ProjektVorlage, ProjektVorlageDetail } from "../../types";

const TAG = 86_400_000;
const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
/** Statusfarben der Reihe nach, wie im Zielbild (Planung grau, dann blau, orange, violett, grün). */
export const PHASEN_FARBEN = ["bg-st-geplant-dot", "bg-st-neu-dot", "bg-st-arbeit-dot", "bg-st-wartet-dot", "bg-st-erledigt-dot"];

const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

export function addTage(start: string, tage: number): string {
  return iso(ms(start) + tage * TAG);
}

export function wochenText(tage: number): string {
  const w = Math.max(1, Math.round(tage / 7));
  return `${w} ${w === 1 ? "Woche" : "Wochen"}`;
}

function mehrzahl(n: number, eins: string, viele: string) {
  return `${n} ${n === 1 ? eins : viele}`;
}

function aufzaehlung(namen: string[]): string {
  const q = namen.map((n) => `„${n}“`);
  return q.length <= 1 ? q.join("") : `${q.slice(0, -1).join(", ")} und ${q[q.length - 1]}`;
}

/** Inhalt einer Vorlage in einer Zeile ("4 Phasen, 14 Schritte, 5 Meilensteine · Boards … · Ordner …"). */
export function vorlageBeschreibung(v: ProjektVorlage): string {
  const teile: string[] = [];
  const zeitplan = [
    v.anzahl_phasen ? mehrzahl(v.anzahl_phasen, "Phase", "Phasen") : null,
    v.anzahl_schritte ? mehrzahl(v.anzahl_schritte, "Schritt", "Schritte") : null,
    v.anzahl_meilensteine ? mehrzahl(v.anzahl_meilensteine, "Meilenstein", "Meilensteine") : null,
  ].filter(Boolean);
  if (zeitplan.length) teile.push(zeitplan.join(", "));
  if (v.boards?.length) teile.push(`${v.boards.length === 1 ? "Board" : "Boards"} ${aufzaehlung(v.boards)}`);
  if (v.ordner?.length) teile.push(`Ordner ${v.ordner.join(", ")}`);
  return teile.join(" · ");
}

export interface VorschauBalken {
  titel: string;
  links: number;
  breite: number;
  farbe: string;
  meilenstein: boolean;
}

export interface Vorschau {
  balken: VorschauBalken[];
  monate: { label: string; links: number }[];
  /** Letzter Tag des Zeitplans aus der Vorlage. */
  endeVorlage: string;
  /** Die Vorlage dauert länger als bis zum geplanten Ende. */
  ueberEnde: boolean;
}

/** Legt die Vorlage ab `start` auf die Zeitachse (wie beim Anlegen: Abstände und Dauern exakt aus der Vorlage).
 * Gezeigt werden die Phasen, ohne Phasen die ersten Schritte und Meilensteine. */
export function vorlageVorschau(v: ProjektVorlageDetail, start: string, ende: string | null): Vorschau | null {
  if (v.elemente.length === 0) return null;
  const phasen = v.elemente.filter((e) => e.typ === "phase");
  const zeilen = (phasen.length ? phasen : v.elemente).slice(0, 6);
  const nullpunkt = Math.min(...v.elemente.map((e) => e.offset_tage));
  const letzter = Math.max(...v.elemente.map((e) => e.offset_tage + e.dauer_tage));
  const endeVorlage = addTage(start, letzter - nullpunkt - 1);
  const von = ms(start);
  const bis = Math.max(ms(endeVorlage), ende ? ms(ende) : 0) + TAG;
  const spanne = bis - von;
  const anteil = (t: number) => ((t - von) / spanne) * 100;
  const balken = zeilen.map((e, i) => {
    const a = von + (e.offset_tage - nullpunkt) * TAG;
    return {
      titel: e.titel,
      links: anteil(a),
      breite: Math.max((e.dauer_tage * TAG * 100) / spanne, 1.5),
      farbe: PHASEN_FARBEN[i % PHASEN_FARBEN.length],
      meilenstein: e.typ === "meilenstein",
    };
  });
  const monate: Vorschau["monate"] = [];
  const d = new Date(von);
  d.setUTCDate(1);
  for (let i = 0; i < 24; i += 1) {
    const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1);
    if (t >= bis) break;
    monate.push({ label: MONATE[new Date(t).getUTCMonth()], links: Math.max(anteil(t), 0) });
  }
  return { balken, monate, endeVorlage, ueberEnde: !!ende && ms(endeVorlage) > ms(ende) };
}
