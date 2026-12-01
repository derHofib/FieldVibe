import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

/** Kopf einer Office-Detailseite (Typ 3): Pfad mit Rücksprung, Titel, Meta-Zeile
 * und rechts die Aktionen. Dieselbe Anordnung wie im Vorgang (`VorgangKopf`,
 * Variante `breit`), damit sich alle Detailseiten gleich lesen. */
export function DetailKopf({
  zurueckLabel,
  zurueckZiel,
  pfadEnde,
  titel,
  meta,
  aktionen,
}: {
  zurueckLabel: string;
  zurueckZiel: string;
  /** Letztes Pfadglied, z. B. die Nummer. */
  pfadEnde?: ReactNode;
  titel: ReactNode;
  meta?: ReactNode;
  aktionen?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 text-sekundaer text-label2">
          <button type="button" onClick={() => navigate(zurueckZiel)} className="inline-flex items-center gap-1.5 hover:text-label">
            ← {zurueckLabel}
          </button>
          {pfadEnde && (
            <>
              <span className="text-label3" aria-hidden="true">
                /
              </span>
              <span className="font-medium tabular-nums">{pfadEnde}</span>
            </>
          )}
        </div>
        <h1 className="ap-heading text-titel-desktop font-semibold text-label">{titel}</h1>
        {meta && <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-fliess text-label2">{meta}</div>}
      </div>
      {aktionen && <div className="flex items-center gap-2">{aktionen}</div>}
    </div>
  );
}
