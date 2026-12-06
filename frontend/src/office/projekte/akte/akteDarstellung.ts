import { STATUS_PILLE_KLASSE, type StatusKey } from "../../../components/apple/status";
import type { BudgetAmpel, EtikettFarbe, ProjektPhase } from "../../../api/projektAkte";
import { formatEuro } from "../../../utils/format";

/** Etikett-Farben sind dieselben sechs Statusfarben wie überall (Konzept: Farbe nur für Status). */
export const ETIKETT_PILLE_KLASSE: Record<EtikettFarbe, string> = STATUS_PILLE_KLASSE;
export const ETIKETT_FARBEN: { wert: EtikettFarbe; label: string }[] = [
  { wert: "neu", label: "Blau" },
  { wert: "geplant", label: "Grau" },
  { wert: "arbeit", label: "Orange" },
  { wert: "wartet", label: "Violett" },
  { wert: "erledigt", label: "Grün" },
  { wert: "fehlt", label: "Rot" },
];

export const PHASE_TOKEN: Record<ProjektPhase, StatusKey> = {
  planung: "neu",
  umsetzung: "arbeit",
  abnahme: "wartet",
  abgeschlossen: "erledigt",
};

export const AMPEL_LABEL: Record<BudgetAmpel, string> = {
  im_plan: "im Plan",
  ueber_plan: "über Plan",
  fertig: "fertig",
  angebot: "Angebot",
  offen: "offen",
};
export const AMPEL_TOKEN: Record<BudgetAmpel, StatusKey> = {
  im_plan: "erledigt",
  ueber_plan: "fehlt",
  fertig: "erledigt",
  angebot: "neu",
  offen: "geplant",
};

/** Geld ohne Nachkommastellen für Tabellen; fehlender Wert = Gedankenstrich. */
export function geldKurz(wert: string | number | null | undefined): string {
  if (wert === null || wert === undefined || wert === "") return "–";
  const zahl = Number(wert);
  if (Number.isNaN(zahl)) return "–";
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(zahl);
}

export function geld(wert: string | number | null | undefined): string {
  if (wert === null || wert === undefined || wert === "") return "–";
  return formatEuro(wert);
}

/** "04.12." aus ISO-Datum (Kalendertag ohne Zeitzonen-Umrechnung). */
export function datumKurz(iso: string | null | undefined): string {
  if (!iso) return "–";
  const [, m, t] = iso.slice(0, 10).split("-");
  return `${t}.${m}.`;
}

export function datumLang(iso: string | null | undefined): string {
  if (!iso) return "–";
  const [j, m, t] = iso.slice(0, 10).split("-");
  return `${t}.${m}.${j}`;
}

export function zeitraumText(start?: string | null, ende?: string | null): string | null {
  if (!start && !ende) return null;
  return `${datumLang(start)} – ${datumLang(ende)}`;
}

export function groesseText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
}

/** Stunden:Minuten aus Minuten. */
export function stundenText(minuten: number): string {
  const h = Math.floor(minuten / 60);
  const m = minuten % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

export const REITER_WERTE = ["uebersicht", "auftraege", "boards", "zeitplan", "dateien", "budget", "bautagebuch"] as const;
export type AkteReiter = (typeof REITER_WERTE)[number];
