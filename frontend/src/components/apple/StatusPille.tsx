import { STATUS_KREIS_KLASSE, STATUS_PILLE_KLASSE, type StatusKey } from "./status";

/** Status-Pille wie .pill im Mockup: 22px hoch, rund, Punkt + Text in
 * Statusfarbe auf Statusfläche. Farbe transportiert den Status NIE allein
 * -- Punkt + Textlabel sind Pflicht. `groesse="feld"`: 24 px/12,5 px
 * wie `.feld .pill` im Mockup. */
export function StatusPille({ status, label, groesse = "desktop" }: { status: StatusKey; label: string; groesse?: "desktop" | "feld" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-ap-pill)] pr-[9px] pl-2 font-[550] ${
        groesse === "feld" ? "h-6 text-[12.5px]" : "h-[22px] text-meta"
      } whitespace-nowrap ${STATUS_PILLE_KLASSE[status]}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full bg-current ${STATUS_KREIS_KLASSE[status]}`} aria-hidden="true" />
      {label}
    </span>
  );
}
