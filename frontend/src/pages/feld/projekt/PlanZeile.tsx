import { CircleCheck, FileText } from "lucide-react";

import type { ProjektDatei } from "../../../api/projektAkte";
import { STATUS_PILLE_KLASSE } from "../../../components/apple/status";
import { FeldKachel, FeldZeile } from "../../../components/feld/FeldListe";
import { istNeu, planUnterzeile } from "./projektLogik";

/** Eine Planzeile der Feld-App: Titel, Stand, "neu"-Marke und Häkchen, wenn die Datei offline vorliegt. */
export function PlanZeile({
  datei,
  offline,
  onOeffnen,
  last,
}: {
  datei: ProjektDatei;
  offline: boolean;
  onOeffnen: () => void;
  last: boolean;
}) {
  return (
    <FeldZeile
      onClick={onOeffnen}
      pfeil={false}
      last={last}
      kachel={<FeldKachel icon={FileText} />}
      titel={datei.dateiname.replace(/\.[^.]+$/, "")}
      titelZweizeilig
      unter={planUnterzeile(datei)}
      rechts={
        <span className="flex shrink-0 items-center gap-2">
          {istNeu(datei.created_at) && (
            <span className={`inline-flex h-6 items-center rounded-[var(--radius-ap-pill)] px-2.5 text-[12.5px] font-[550] ${STATUS_PILLE_KLASSE.neu}`}>neu</span>
          )}
          {offline && (
            <span role="img" aria-label="offline verfügbar" className="text-label3">
              <CircleCheck size={22} strokeWidth={1.5} aria-hidden="true" />
            </span>
          )}
        </span>
      }
    />
  );
}
