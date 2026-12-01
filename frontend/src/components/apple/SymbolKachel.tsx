import type { LucideIcon } from "lucide-react";

// Die Farbnamen bleiben als Typ erhalten (Aufrufer in suche/kategorien,
// FilterListe, VisualisierungTab setzen sie), werden aber nicht mehr
// dargestellt: Kategorie-Symbole sind neutral, Farbe traegt nur Status.
export type KachelFarbe = "blue" | "red" | "green" | "orange" | "indigo" | "gray";

/** Symbol-Kachel wie .ico im Mockup: quadratisch, 9px Radius, Fläche --fill,
 * Symbol in --label2 (Strichstärke 1,75). */
export function SymbolKachel({
  icon: Icon,
  farbe: _farbe,
  groesse = 29,
}: {
  icon: LucideIcon;
  farbe?: KachelFarbe;
  groesse?: number;
}) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-ap-sm)] bg-fill text-label2"
      style={{ width: groesse, height: groesse }}
      aria-hidden="true"
    >
      <Icon size={Math.round(groesse * 0.57)} strokeWidth={1.75} />
    </span>
  );
}
