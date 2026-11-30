import { ArrowUpRight, File, Folder } from "lucide-react";

/** Herkunft-Kennzeichnung: Projekt in Textfarbe + Ordner-Symbol, Einzelvorgang
 * eine Stufe leiser (--label2) + Dokument-Symbol. Farbe trägt nur Status,
 * deshalb unterscheiden Symbol + Text die beiden Fälle. Kompakte Inline-
 * Variante für Listenzeilen/Karten; für die größere Kachel-Darstellung
 * (Inspektor/Detailseite) siehe SymbolKachel. */
export function HerkunftZeile({
  projektName,
  gefuellt = false,
  verknuepft = false,
}: {
  projektName: string | null;
  /** Ordner-Symbol gefuellt (Mobil) statt Strich (Desktop). */
  gefuellt?: boolean;
  /** Name als Verknüpfung darstellen (feine Unterstreichung + Pfeil, .link-fein);
   * die Navigation selbst liegt beim umgebenden Link/Button. */
  verknuepft?: boolean;
}) {
  if (projektName) {
    return (
      <span className="inline-flex items-center gap-1 text-sekundaer font-medium text-origin-projekt">
        <Folder size={13} strokeWidth={1.75} className={gefuellt ? "fill-current" : undefined} aria-hidden="true" />
        {verknuepft ? (
          <span className="link-fein">
            {projektName}
            <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
          </span>
        ) : (
          projektName
        )}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-sekundaer text-label2">
      <File size={13} strokeWidth={1.75} aria-hidden="true" />
      Einzelvorgang
    </span>
  );
}
