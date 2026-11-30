import type { ReactNode } from "react";

import { Karte } from "../../../components/apple/Karte";

/** Benannter Abschnitt der Vorgang-Übersicht: Karte mit Kopfzeile, die Aktion
 * steht rechts im Kopf, damit klar ist, was ein "Bearbeiten" bearbeitet. */
export function Abschnitt({
  titel,
  aktion,
  children,
  className = "",
}: {
  titel: string;
  aktion?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Karte titel={titel} aktion={aktion} className={className}>
      {children}
    </Karte>
  );
}

export const ABSCHNITT_AKTION = "inline-flex min-h-11 items-center whitespace-nowrap text-sekundaer font-medium text-tint-text hover:underline md:min-h-6";
