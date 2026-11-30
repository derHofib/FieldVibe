import { createContext, useContext, useEffect, type ReactNode } from "react";

/** Genau ein <h1> pro Seite: FeldLayout rendert einen unsichtbaren, solange
 * die Seite keinen eigenen sichtbaren hat. Seiten mit `FeldSeitenkopf`
 * melden sich hier an, dann entfällt der unsichtbare. */
const FeldTitelKontext = createContext<(aktiv: boolean) => void>(() => {});

export function FeldTitelProvider({ onEigenerTitel, children }: { onEigenerTitel: (aktiv: boolean) => void; children: ReactNode }) {
  return <FeldTitelKontext.Provider value={onEigenerTitel}>{children}</FeldTitelKontext.Provider>;
}

export function useEigenerSeitentitel() {
  const melden = useContext(FeldTitelKontext);
  useEffect(() => {
    melden(true);
    return () => melden(false);
  }, [melden]);
}
