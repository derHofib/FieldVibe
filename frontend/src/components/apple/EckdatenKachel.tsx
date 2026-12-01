import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Eckdaten-Kachel (Mockup `eck()`): Icon + Label, darunter der Wert fett und
 * mit festen Ziffernbreiten, darunter eine erklärende zweite Zeile in
 * --label3. Statt der zweiten Zeile kann `extra` stehen (z. B. Fortschritts-
 * balken). Kacheln sitzen in einem Raster (`grid-cols-3 gap-2.5`), die Kachel
 * selbst hat keine feste Breite. */
export function EckdatenKachel({
  icon: Icon,
  label,
  wert,
  zweiteZeile,
  extra,
  iconKlasse,
  className = "",
}: {
  icon: LucideIcon;
  label: string;
  wert: ReactNode;
  zweiteZeile?: ReactNode;
  extra?: ReactNode;
  /** Überschreibt die Icon-Farbe (z. B. Statusfarbe der Priorität). */
  iconKlasse?: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 rounded-[12px] bg-card px-3.5 pt-[11px] pb-3 shadow-card ${className}`}>
      <div className="flex items-center gap-1.5 text-meta font-medium text-label3">
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" className={`shrink-0 ${iconKlasse ?? ""}`} />
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-karte font-semibold text-label tabular-nums">{wert}</div>
      {extra ?? (zweiteZeile !== undefined && <div className="mt-0.5 truncate text-meta text-label3">{zweiteZeile}</div>)}
    </div>
  );
}
