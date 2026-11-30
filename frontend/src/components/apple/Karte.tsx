import { useId, type ReactNode } from "react";

/** Karte mit optionaler Kopfzeile (Mockup `.card`, Kartenköpfe in infoNeu()):
 * 14px Radius, Haarlinie statt Schatten, Titel 14,5px fett links, rechts
 * eine Aktion (Ghost-Button, Icon-Button, Zähler). Ohne `titel` ist es eine
 * reine Fläche. */
export function Karte({
  titel,
  aktion,
  ebene = "h2",
  innen = true,
  className = "",
  children,
}: {
  titel?: ReactNode;
  /** Rechts in der Kopfzeile, z. B. ein `btn-ap-ghost` oder `btn-ap-toolbar`. */
  aktion?: ReactNode;
  /** Überschriftsebene des Titels (h2 in Seiten, h3 in Karten-in-Karten). */
  ebene?: "h2" | "h3";
  /** false: kein Innenabstand, z. B. für Tabellen, die bis zum Rand laufen. */
  innen?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const titelId = useId();
  const Titel = ebene;
  const kopf = titel !== undefined || aktion !== undefined;
  return (
    <section aria-labelledby={titel !== undefined ? titelId : undefined} className={`card-ap ${className}`}>
      {kopf && (
        <div className={`flex items-center justify-between gap-3 ${innen ? "px-4 pt-3.5" : "px-4 py-3.5"}`}>
          {titel !== undefined ? (
            <Titel id={titelId} className="min-w-0 truncate text-karte font-semibold tracking-[-0.005em] text-label">
              {titel}
            </Titel>
          ) : (
            <span />
          )}
          {aktion && <div className="flex shrink-0 items-center gap-1">{aktion}</div>}
        </div>
      )}
      {children !== undefined && (
        <div className={innen ? `px-4 pb-3.5 ${kopf ? "pt-2" : "pt-3.5"}` : ""}>{children}</div>
      )}
    </section>
  );
}
