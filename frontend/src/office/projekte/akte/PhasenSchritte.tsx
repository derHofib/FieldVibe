import { PROJEKT_PHASEN, type ProjektPhase } from "../../../api/projektAkte";
import { STATUS_ZUSTAND_FLAECHE } from "../../../components/apple/status";
import { PHASE_TOKEN } from "./akteDarstellung";

/** Phasen-Fortschritt wie `StatusSchritte`, jede Phase ist (mit Recht projekte.bearbeiten) anklickbar und setzt sie. */
export function PhasenSchritte({
  phase,
  onWaehle,
  darfSetzen,
  className = "",
}: {
  phase: ProjektPhase;
  onWaehle: (p: ProjektPhase) => void;
  darfSetzen: boolean;
  className?: string;
}) {
  const aktuell = PROJEKT_PHASEN.findIndex((p) => p.wert === phase);
  return (
    <ol aria-label="Projektphase" className={`flex gap-1 ${className}`}>
      {PROJEKT_PHASEN.map((p, i) => {
        const erledigt = i < aktuell;
        const aktiv = i === aktuell;
        const inhalt = (
          <>
            <div
              aria-hidden="true"
              className={`h-[5px] rounded-[9px] ${erledigt ? "bg-tint-solid" : aktiv ? STATUS_ZUSTAND_FLAECHE[PHASE_TOKEN[p.wert]] : "bg-fill2"}`}
            />
            <div
              className={`mt-[5px] truncate text-left text-meta ${
                aktiv ? "font-[650] text-label" : erledigt ? "font-medium text-label2" : "font-medium text-label3"
              }`}
            >
              {p.label}
              <span className="sr-only">{erledigt ? " (erledigt)" : aktiv ? " (aktuell)" : ""}</span>
            </div>
          </>
        );
        return (
          <li key={p.wert} aria-current={aktiv ? "step" : undefined} className="min-w-0 flex-1">
            {darfSetzen ? (
              <button
                type="button"
                onClick={() => !aktiv && onWaehle(p.wert)}
                title={aktiv ? undefined : `Phase auf „${p.label}“ setzen`}
                className="block w-full rounded-[6px] text-left hover:opacity-80"
              >
                {inhalt}
              </button>
            ) : (
              inhalt
            )}
          </li>
        );
      })}
    </ol>
  );
}
