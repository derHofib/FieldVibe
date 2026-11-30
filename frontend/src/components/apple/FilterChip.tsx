import { STATUS_KREIS_KLASSE, type StatusKey } from "./status";

/** Filter-Chip wie .chip im Mockup: rund, 30px, Rand --sepstrong; aktiv
 * gefüllt in Aktionsfarbe. Erneuter Klick auf einen aktiven Chip hebt
 * den Filter wieder auf (Toggle-Verhalten liegt beim Aufrufer). */
export function FilterChip({
  label,
  anzahl,
  status,
  aktiv,
  onClick,
}: {
  label: string;
  anzahl?: number;
  status?: StatusKey;
  aktiv: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={aktiv}
      onClick={onClick}
      className={`inline-flex h-[30px] items-center gap-1.5 rounded-[var(--radius-ap-pill)] px-[11px] text-sekundaer font-medium whitespace-nowrap ${
        aktiv ? "bg-tint-solid text-tint-on" : "text-label2 shadow-[inset_0_0_0_1px_var(--sepstrong)] hover:bg-fill"
      }`}
    >
      {status && (
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${aktiv ? "bg-tint-on" : `bg-current ${STATUS_KREIS_KLASSE[status]}`}`}
          aria-hidden="true"
        />
      )}
      {label}
      {anzahl !== undefined && <b className={`font-semibold ${aktiv ? "" : "text-label"}`}>{anzahl}</b>}
    </button>
  );
}
