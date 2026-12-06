import { ChevronDown, ChevronUp, Maximize2 } from "lucide-react";
import { useEffect, useRef } from "react";

/** Blättern in einer Schnellansicht neben der Liste (Aufträge, Projekte): ↑/↓, "x von n" und der Knopf zur ganzen Seite. */
export function BlaetternLeiste({
  index,
  anzahl,
  onBlaettern,
  einheit,
  oeffnenText,
  onOeffnen,
}: {
  index: number;
  anzahl: number;
  onBlaettern: (richtung: -1 | 1) => void;
  /** Für die Knopf-Beschriftung, z. B. "Auftrag" → "Vorheriger Auftrag". */
  einheit: { vorheriger: string; naechster: string };
  oeffnenText: string;
  onOeffnen: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => onBlaettern(-1)}
        disabled={index <= 0}
        aria-label={einheit.vorheriger}
        className="btn-touch rounded-full p-1.5 text-label2 hover:bg-fill hover:text-label disabled:opacity-40"
      >
        <ChevronUp size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => onBlaettern(1)}
        disabled={index >= anzahl - 1}
        aria-label={einheit.naechster}
        className="btn-touch rounded-full p-1.5 text-label2 hover:bg-fill hover:text-label disabled:opacity-40"
      >
        <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      {index >= 0 && (
        <span className="mr-1 text-sekundaer text-label2 tabular-nums">
          {index + 1} von {anzahl}
        </span>
      )}
      <button type="button" onClick={onOeffnen} className="btn-ap">
        <Maximize2 size={14} strokeWidth={1.75} aria-hidden="true" />
        {oeffnenText}
      </button>
    </div>
  );
}

/** ↑/↓ blättern, solange `aktiv`; in Eingabefeldern bleiben die Pfeiltasten beim Feld. */
export function usePfeilBlaettern(aktiv: boolean, onBlaettern: (richtung: -1 | 1) => void) {
  // Ref statt Abhängigkeit, damit der Listener nicht bei jedem Render neu hängt.
  const rueckruf = useRef(onBlaettern);
  rueckruf.current = onBlaettern;
  useEffect(() => {
    if (!aktiv) return;
    function aufTaste(e: KeyboardEvent) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const el = e.target as HTMLElement | null;
      if (el?.tagName === "INPUT" || el?.tagName === "TEXTAREA" || el?.tagName === "SELECT" || el?.isContentEditable) return;
      e.preventDefault();
      rueckruf.current(e.key === "ArrowDown" ? 1 : -1);
    }
    document.addEventListener("keydown", aufTaste);
    return () => document.removeEventListener("keydown", aufTaste);
  }, [aktiv]);
}
