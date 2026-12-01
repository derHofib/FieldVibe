import type { ReactNode } from "react";

export interface ReiterEintrag<T extends string> {
  key: T;
  label: string;
  /** Kleine Zahl hinter dem Namen (z. B. Anzahl aktiver Integrationen). */
  zaehler?: number;
}

/** Reiterleiste der Office-Seiten (Zielbild office-firmendaten): Text mit Unterstrich am aktiven Reiter, auf einer
 * Haarlinie über die ganze Breite. Der Inhalt eines Reiters hängt per `aria-labelledby` an `reiterId(key)`. */
export function Reiter<T extends string>({
  reiter,
  aktiv,
  onWechsel,
  ariaLabel,
  rechts,
}: {
  reiter: ReiterEintrag<T>[];
  aktiv: T;
  onWechsel: (key: T) => void;
  ariaLabel: string;
  rechts?: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3 border-b border-sep">
      <div role="tablist" aria-label={ariaLabel} className="flex gap-6">
        {reiter.map((r) => {
          const gewaehlt = r.key === aktiv;
          return (
            <button
              key={r.key}
              id={reiterId(r.key)}
              type="button"
              role="tab"
              aria-selected={gewaehlt}
              onClick={() => onWechsel(r.key)}
              className={`-mb-px flex items-center gap-1.5 border-b-2 pb-2.5 text-fliess ${
                gewaehlt ? "border-tint font-semibold text-label" : "border-transparent font-medium text-label2 hover:text-label"
              }`}
            >
              {r.label}
              {r.zaehler !== undefined && (
                <span className="rounded-full bg-fill px-1.5 text-meta font-medium text-label2 tabular-nums">{r.zaehler}</span>
              )}
            </button>
          );
        })}
      </div>
      {rechts}
    </div>
  );
}

export const reiterId = (key: string) => `reiter-${key}`;
