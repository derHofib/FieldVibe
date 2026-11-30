import type { ReactNode } from "react";

import { LaeuftPille } from "../../../components/apple/LaeuftPille";
import { StatusSchritte } from "../../../components/apple/StatusSchritte";
import { vorgangStatusZuToken } from "../../../components/apple/status";
import { VorgangStatusPille } from "../../../components/VorgangStatusPille";
import type { VorgangStatus } from "../../../types";

const SCHRITTE = ["Neu", "Geplant", "In Arbeit", "Abgeschlossen", "Abgerechnet"];

// "Wartet auf Kunde" ist kein eigener Fortschrittsschritt, sondern eine Pause
// innerhalb von "In Arbeit": gleicher Index, nur in Wartet-Farbe und mit eigener Beschriftung.
const SCHRITT_INDEX: Record<Exclude<VorgangStatus, "storniert">, number> = {
  neu: 0,
  geplant: 1,
  in_arbeit: 2,
  wartet_kunde: 2,
  abgeschlossen: 3,
  abgerechnet: 4,
};

function gestartetText(iso: string): string {
  const d = new Date(iso);
  const heute = new Date();
  const uhr = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === heute.toDateString()) return `gestartet heute, ${uhr}`;
  return `gestartet ${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}, ${uhr}`;
}

/** Statuskarte der Informationsansicht (Mockup `infoNeu()`): Status, Läuft-Pille
 * und "Schritt n von 5" über der Schrittleiste, rechts die Aktionen. Die Karte
 * bekommt die Aktionen fertig als Knoten, sie kennt keine Statusübergänge. */
export function VorgangStatusKarte({
  status,
  laeuft,
  gestartetAm,
  aktionen,
  extras,
}: {
  status: VorgangStatus;
  laeuft: boolean;
  /** Erster Zeiteintrag am Vorgang (ISO); ohne Wert entfällt der Zusatz. */
  gestartetAm?: string;
  aktionen: ReactNode;
  /** Weitere Knöpfe (Zeit erfassen, Telefonat, Übernehmen) unter den Hauptaktionen. */
  extras?: ReactNode;
}) {
  const storniert = status === "storniert";
  const index = storniert ? -1 : SCHRITT_INDEX[status];
  const schritte = status === "wartet_kunde" ? SCHRITTE.map((s, i) => (i === 2 ? "Wartet auf Kunde" : s)) : SCHRITTE;

  return (
    <section aria-label="Status" className="card-ap flex flex-wrap items-start gap-x-6 gap-y-4 p-4 @container">
      <div className="min-w-[260px] flex-1">
        <div className="mb-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <VorgangStatusPille status={status} />
          {laeuft && <LaeuftPille label="Läuft" />}
          <span className="text-sekundaer text-label2">
            {storniert ? "Vorgang abgebrochen" : `Schritt ${index + 1} von ${SCHRITTE.length}`}
            {!storniert && gestartetAm && ` · ${gestartetText(gestartetAm)}`}
          </span>
        </div>
        {!storniert && (
          <StatusSchritte schritte={schritte} aktuell={index} status={vorgangStatusZuToken(status)} ariaLabel="Fortschritt des Vorgangs" />
        )}
        {extras && <div className="mt-3.5 flex flex-wrap gap-2">{extras}</div>}
      </div>
      {aktionen && <div className="flex w-full shrink-0 flex-col gap-2 @md:w-[190px]">{aktionen}</div>}
    </section>
  );
}
