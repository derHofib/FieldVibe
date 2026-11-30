import { useEffect, useRef, useState, type ReactNode } from "react";

export const CHIP = "inline-flex items-center gap-1.5 rounded-[var(--radius-ap-pill)] px-2.5 py-1 text-sekundaer font-medium whitespace-nowrap";
export const CHIP_NEUTRAL = `${CHIP} bg-fill text-label`;
export const CHIP_BUTTON = `min-h-11 md:min-h-8 ${CHIP_NEUTRAL} hover:bg-fill2`;

/** Kleines Popover für Chips mit Suche/Datum (PulldownMenu kann nur Einträge).
 * Esc und Klick außerhalb schließen; Esc gibt den Fokus an den Chip zurück. */
export function ChipPopover({
  chip,
  label,
  children,
}: {
  chip: (p: { offen: boolean; toggeln: () => void }) => ReactNode;
  label: string;
  children: (schliessen: () => void) => ReactNode;
}) {
  const [offen, setOffen] = useState(false);
  const wurzel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!offen) return;
    const aussen = (e: MouseEvent) => {
      if (wurzel.current && !wurzel.current.contains(e.target as Node)) setOffen(false);
    };
    const taste = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // Esc soll ein umgebendes Seitenpanel nicht mitschließen
      setOffen(false);
      wurzel.current?.querySelector<HTMLElement>("button")?.focus();
    };
    document.addEventListener("mousedown", aussen);
    document.addEventListener("keydown", taste);
    return () => {
      document.removeEventListener("mousedown", aussen);
      document.removeEventListener("keydown", taste);
    };
  }, [offen]);
  return (
    <div ref={wurzel} className="relative min-w-0">
      {chip({ offen, toggeln: () => setOffen((v) => !v) })}
      {offen && (
        <div
          role="dialog"
          aria-label={label}
          className="absolute top-full left-0 z-40 mt-1 w-64 rounded-[10px] border-[0.5px] p-[5px]"
          style={{ backgroundColor: "var(--menu)", borderColor: "var(--sepstrong)", boxShadow: "0 10px 30px rgba(0,0,0,.22)" }}
        >
          {children(() => setOffen(false))}
        </div>
      )}
    </div>
  );
}

export const POPOVER_EINTRAG =
  "flex min-h-[30px] w-full items-center gap-2 rounded-[6px] px-2 text-left text-sekundaer text-label hover:bg-tint-solid hover:text-tint-on focus-visible:bg-tint-solid focus-visible:text-tint-on focus-visible:outline-none disabled:opacity-40";
