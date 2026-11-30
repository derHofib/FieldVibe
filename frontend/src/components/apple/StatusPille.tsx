import { STATUS_KREIS_KLASSE, STATUS_PILLE_KLASSE, type StatusKey } from "./status";

/** Status-Pille wie .pill im Mockup: 22px hoch, rund, Punkt + Text in
 * Statusfarbe auf Statusfläche. Farbe transportiert den Status NIE allein
 * -- Punkt + Textlabel sind Pflicht. */
export function StatusPille({ status, label }: { status: StatusKey; label: string }) {
  return (
    <span
      className={`inline-flex h-[22px] items-center gap-1.5 rounded-[var(--radius-ap-pill)] pr-[9px] pl-2 text-meta font-[550] whitespace-nowrap ${STATUS_PILLE_KLASSE[status]}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full bg-current ${STATUS_KREIS_KLASSE[status]}`} aria-hidden="true" />
      {label}
    </span>
  );
}
