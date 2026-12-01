import { STATUS_ZUSTAND_FLAECHE, type StatusKey } from "./status";

/** Fortschritt in Schritten (Mockup Statuskarte in infoNeu()): ein Balken je
 * Schritt mit Beschriftung darunter. Erledigte Schritte in Aktionsfarbe, der
 * aktuelle in der Statusfarbe, offene in --fill2. Reine Oberfläche: die
 * Schritte und der aktuelle Index kommen als Props, die Komponente kennt
 * keinen Vorgang-Status. */
export function StatusSchritte({
  schritte,
  aktuell,
  status = "arbeit",
  ariaLabel = "Fortschritt",
  className = "",
}: {
  schritte: string[];
  /** Index des aktuellen Schritts (0-basiert); >= schritte.length = alles erledigt, -1 = noch nichts. */
  aktuell: number;
  /** Statusfarbe des aktuellen Schritts. */
  status?: StatusKey;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <ol aria-label={ariaLabel} className={`flex gap-1 ${className}`}>
      {schritte.map((label, i) => {
        const erledigt = i < aktuell;
        const aktiv = i === aktuell;
        return (
          <li key={label} aria-current={aktiv ? "step" : undefined} className="min-w-0 flex-1">
            <div
              aria-hidden="true"
              className={`h-[5px] rounded-[9px] ${
                erledigt ? "bg-tint-solid" : aktiv ? STATUS_ZUSTAND_FLAECHE[status] : "bg-fill2"
              }`}
            />
            <div
              className={`mt-[5px] truncate text-meta ${
                aktiv ? "font-[650] text-label" : erledigt ? "font-medium text-label2" : "font-medium text-label3"
              }`}
            >
              {label}
              <span className="sr-only">{erledigt ? " (erledigt)" : aktiv ? " (aktuell)" : ""}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
