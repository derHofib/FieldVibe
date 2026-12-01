import { FilterChip } from "../apple/FilterChip";

/** Auswahl aus wenigen Optionen als Pillen (Mockup `fNeu`: Leistungstyp), wo
 * Desktop ein Select/Segment zeigt. Bis etwa sechs Optionen; längere Listen
 * bleiben `Select`/`SearchableSelect`. Mit `abwaehlbar` hebt ein Tipp auf die
 * gewählte Pille die Auswahl wieder auf (optionale Felder). */
export function PillenAuswahl<T extends string | number>({
  optionen,
  wert,
  onChange,
  ariaLabel,
  abwaehlbar = false,
}: {
  optionen: { value: T; label: string }[];
  wert: T | "";
  onChange: (wert: T | "") => void;
  ariaLabel: string;
  abwaehlbar?: boolean;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {optionen.map((o) => (
        <FilterChip
          key={String(o.value)}
          groesse="feld"
          label={o.label}
          aktiv={o.value === wert}
          onClick={() => onChange(abwaehlbar && o.value === wert ? "" : o.value)}
        />
      ))}
    </div>
  );
}
