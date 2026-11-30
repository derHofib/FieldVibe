import { X } from "lucide-react";
import type { ReactNode } from "react";

import { useEscapeSchliesst } from "../hooks/useEscapeSchliesst";
import { Karte } from "../components/apple/Karte";

/** Liste links, Detailpanel rechts (Muster der Vorgangsliste). Ohne Auswahl
 * nutzt die Liste die volle Breite. Escape und das X schließen das Panel. */
export function ListeMitPanel({
  liste,
  panel,
  panelTitel,
  onSchliessen,
  nurPanel = false,
  kopfAktionen,
}: {
  liste: ReactNode;
  /** null = kein Panel offen */
  panel: ReactNode | null;
  panelTitel: string;
  onSchliessen: () => void;
  /** Bei offenem Panel die Liste ausblenden und das Panel allein (max. max-w-3xl) zeigen. */
  nurPanel?: boolean;
  /** Optional: Aktionen in der Panel-Kopfzeile, links neben dem X. */
  kopfAktionen?: ReactNode;
}) {
  useEscapeSchliesst(onSchliessen, panel !== null);

  const alleinig = nurPanel && panel !== null;

  return (
    <div
      className={`grid items-start gap-4 ${
        alleinig
          ? "max-w-3xl grid-cols-1"
          : panel !== null
            ? "grid-cols-[minmax(0,1fr)_minmax(420px,520px)]"
            : "grid-cols-1"
      }`}
    >
      {!alleinig && <div className="min-w-0">{liste}</div>}
      {panel !== null && (
        <Karte innen={false} className="office-panel sticky top-5 max-h-[calc(100vh-2.5rem)] overflow-y-auto">
          <section aria-label={panelTitel}>
            <div className="flex items-center justify-between border-b border-sep py-2 pr-2.5 pl-4">
              <span className="text-sekundaer font-semibold text-label">{panelTitel}</span>
              <div className="flex items-center gap-1">
              {kopfAktionen}
              <button
                onClick={onSchliessen}
                aria-label="Panel schließen"
                title="Schließen (Esc)"
                className="rounded-full p-1.5 text-label2 hover:bg-fill hover:text-label"
              >
                <X size={16} strokeWidth={2} />
              </button>
              </div>
            </div>
            <div className="px-4 pb-4">{panel}</div>
          </section>
        </Karte>
      )}
    </div>
  );
}
