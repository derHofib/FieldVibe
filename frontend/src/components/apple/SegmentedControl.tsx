/** Ansichtsumschalter wie .seg im Mockup: Spur --fill2 (dunkel --fill),
 * aktives Segment als Karte mit Haarlinie. Generisch ueber den Wertetyp,
 * damit sowohl "Alle/Einzelauftraege/Aus Projekten" als auch "Liste/Kacheln"
 * o.ae. darueber laufen koennen. */
export function SegmentedControl<T extends string>({
  ariaLabel,
  optionen,
  wert,
  onChange,
  groesse = "desktop",
  volleBreite = false,
}: {
  ariaLabel: string;
  optionen: { wert: T; label: string }[];
  wert: T;
  onChange: (wert: T) => void;
  groesse?: "desktop" | "mobil" | "touch";
  volleBreite?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex gap-0.5 rounded-[10px] bg-fill2 p-[3px] dark:bg-fill ${volleBreite ? "w-full" : ""}`}
    >
      {optionen.map((opt) => {
        const aktiv = opt.wert === wert;
        return (
          <button
            key={opt.wert}
            type="button"
            aria-pressed={aktiv}
            onClick={() => onChange(opt.wert)}
            className={`whitespace-nowrap rounded-[7px] px-3 text-sekundaer transition-colors ${
              volleBreite ? "flex-1" : ""
            } ${groesse === "touch" ? "h-11" : groesse === "mobil" ? "h-8" : "h-[26px]"} ${
              aktiv ? "bg-thumb font-semibold text-label shadow-card" : "font-medium text-label2 hover:text-label"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
