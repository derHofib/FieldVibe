import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export type ZellenFeld = "beschreibung" | "menge" | "einheit" | "einzelpreis";

/** Eine direkt bearbeitbare Zelle der Positionstabelle. Zeigt den formatierten
 * Wert, beim Fokus den Rohwert; übernimmt beim Verlassen, mit Enter oder Tab.
 * Escape verwirft. Pfeil hoch/runter springt in dieselbe Spalte der Nachbarzeile. */
export function ZellenEingabe({
  wert,
  anzeige,
  feld,
  zeilenIndex,
  label,
  ausrichtung = "links",
  fett = false,
  onUebernehmen,
  onEnter,
  onVerschieben,
  pruefen,
}: {
  wert: string;
  anzeige?: string;
  feld: ZellenFeld;
  zeilenIndex: number;
  label: string;
  ausrichtung?: "links" | "rechts";
  fett?: boolean;
  /** Nur bei geändertem Text; gibt der Aufrufer false zurück, bleibt der Entwurf stehen. */
  onUebernehmen: (text: string) => void;
  onEnter?: () => void;
  onVerschieben?: (richtung: -1 | 1) => void;
  /** Fehlermeldung bei ungültiger Eingabe (z. B. keine Zahl), sonst null. */
  pruefen?: (text: string) => string | null;
}) {
  const [fokus, setFokus] = useState(false);
  const [entwurf, setEntwurf] = useState(wert);
  const [fehler, setFehler] = useState<string | null>(null);
  const verworfen = useRef(false);

  useEffect(() => {
    if (!fokus) setEntwurf(wert);
  }, [wert, fokus]);

  const uebernehmen = () => {
    if (verworfen.current) {
      verworfen.current = false;
      return;
    }
    const text = entwurf.trim();
    if (text === wert.trim()) {
      setFehler(null);
      return;
    }
    const meldung = pruefen?.(text) ?? null;
    setFehler(meldung);
    if (meldung) return;
    onUebernehmen(text);
  };

  const nachbar = (richtung: -1 | 1, ziel: HTMLElement) => {
    const tabelle = ziel.closest("[data-beleg-tabelle]");
    if (!tabelle) return;
    const alle = Array.from(tabelle.querySelectorAll<HTMLInputElement>(`input[data-feld="${feld}"]`));
    const pos = alle.indexOf(ziel as HTMLInputElement);
    alle[pos + richtung]?.focus();
  };

  const aufTaste = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      uebernehmen();
      verworfen.current = true;
      e.currentTarget.blur();
      onEnter?.();
    } else if (e.key === "Escape") {
      verworfen.current = true;
      setEntwurf(wert);
      setFehler(null);
      e.currentTarget.blur();
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      onVerschieben?.(e.key === "ArrowUp" ? -1 : 1);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      nachbar(e.key === "ArrowUp" ? -1 : 1, e.currentTarget);
    }
  };

  return (
    <input
      value={fokus ? entwurf : (anzeige ?? wert)}
      onChange={(e) => setEntwurf(e.target.value)}
      onFocus={(e) => {
        setFokus(true);
        setEntwurf(wert);
        verworfen.current = false;
        const feld = e.target;
        // select() fokussiert in Chromium; ist der Fokus inzwischen weiter (schnelles Tab), holte er ihn zurück
        // und zwei Zellen fokussierten sich gegenseitig endlos.
        requestAnimationFrame(() => {
          if (document.activeElement === feld) feld.select();
        });
      }}
      onBlur={() => {
        setFokus(false);
        uebernehmen();
      }}
      onKeyDown={aufTaste}
      data-feld={feld}
      data-zeile={zeilenIndex}
      aria-label={label}
      aria-invalid={fehler ? "true" : undefined}
      title={fehler ?? undefined}
      inputMode={feld === "menge" || feld === "einzelpreis" ? "decimal" : undefined}
      className={`beleg-zelle w-full min-w-0 rounded-[var(--radius-ap-sm)] bg-transparent px-1.5 py-1 text-fliess text-label outline-none transition-shadow hover:shadow-[inset_0_0_0_1px_var(--sep)] focus:bg-card focus:shadow-[inset_0_0_0_2px_var(--tint-solid)] aria-[invalid=true]:shadow-[inset_0_0_0_2px_var(--st-fehlt-dot)] ${
        ausrichtung === "rechts" ? "text-right tabular-nums" : ""
      } ${fett ? "font-semibold" : ""}`}
    />
  );
}
