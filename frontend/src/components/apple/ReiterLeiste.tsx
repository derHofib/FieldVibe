/** Reiterleiste der Detailseiten (Mockup `.tabs`): Text-Reiter mit Strich in
 * Aktionsfarbe unter dem aktiven, optional mit Zähler. Rein darstellend: den
 * Inhalt je Reiter rendert die Seite selbst (role=tablist, aria-selected). */
export function ReiterLeiste<T extends string>({
  ariaLabel,
  reiter,
  aktiv,
  onWaehle,
  className = "",
}: {
  ariaLabel: string;
  reiter: { wert: T; label: string; zaehler?: number | string; warnung?: boolean }[];
  aktiv: T;
  onWaehle: (wert: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`scrollbar-none flex gap-5 overflow-x-auto border-b-[0.5px] border-sep text-fliess ${className}`}
    >
      {reiter.map((r) => (
        <button
          key={r.wert}
          type="button"
          role="tab"
          aria-selected={aktiv === r.wert}
          onClick={() => onWaehle(r.wert)}
          className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2 font-medium whitespace-nowrap ${
            aktiv === r.wert ? "border-tint text-label" : "border-transparent text-label2 hover:text-label"
          }`}
        >
          {r.label}
          {r.zaehler !== undefined && (
            <span
              className={`rounded-[var(--radius-ap-pill)] px-1.5 text-meta font-medium ${
                r.warnung ? "bg-st-fehlt-bg text-st-fehlt" : "bg-fill text-label2"
              }`}
            >
              <span className="sr-only">: </span>
              {r.zaehler}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
