import type { ReactNode } from "react";

import { useEigenerSeitentitel } from "./FeldTitel";

/** Seitenkopf der Feld-App (Mockup: h1 28 px, optional Überzeile, runde
 * Knöpfe rechts). Der <h1> ist der einzige der Seite. */
export function FeldSeitenkopf({ titel, ueber, aktionen }: { titel: ReactNode; ueber?: ReactNode; aktionen?: ReactNode }) {
  useEigenerSeitentitel();
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        {ueber && <p className="text-fliess font-medium text-label2">{ueber}</p>}
        <h1 className="text-titel-desktop font-semibold leading-[34px] tracking-[-0.025em] text-label">{titel}</h1>
      </div>
      {aktionen && <div className="flex shrink-0 items-center gap-2">{aktionen}</div>}
    </div>
  );
}
