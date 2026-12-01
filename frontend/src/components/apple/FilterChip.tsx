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
  groesse = "desktop",
  aktivAlsAktion = false,
}: {
  label: string;
  anzahl?: number;
  status?: StatusKey;
  aktiv: boolean;
  onClick: () => void;
  /** "feld": 36 px, Karte statt Rand, aktiv invertiert (Mockup `.feld .chip`). */
  groesse?: "desktop" | "feld";
  /** "feld" mit Aktionsfarbe (hell Graphit, dunkel Lime) statt invertiert: für Auswahl in Formularen. */
  aktivAlsAktion?: boolean;
}) {
  const feld = groesse === "feld";
  return (
    <button
      type="button"
      aria-pressed={aktiv}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-ap-pill)] font-medium whitespace-nowrap ${
        feld ? "h-9 px-3.5 text-[14.5px]" : "h-[30px] px-[11px] text-sekundaer"
      } ${
        feld
          ? aktiv
            ? aktivAlsAktion
              ? "bg-tint-solid text-tint-on"
              : "bg-label text-gbg"
            : "bg-card text-label2 shadow-card"
          : aktiv
            ? "bg-tint-solid text-tint-on"
            : "text-label2 shadow-[inset_0_0_0_1px_var(--sepstrong)] hover:bg-fill"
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
