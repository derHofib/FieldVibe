import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { FeldSeitenkopf } from "./FeldSeitenkopf";

/** Kopf der Feld-Detailseiten (Vorbild Vorgang und Kunde): "Zurück" mit
 * Menü rechts, Überzeile (Nummer, Status), Titel 28 px, Unterzeile. Der <h1>
 * kommt aus `FeldSeitenkopf`. */
export function FeldDetailKopf({
  titel,
  ueber,
  unter,
  menue,
  aktionen,
  onZurueck,
}: {
  titel: ReactNode;
  ueber?: ReactNode;
  unter?: ReactNode;
  /** Oben rechts neben "Zurück" (Drei-Punkte-Menü). */
  menue?: ReactNode;
  /** Runde Knöpfe neben dem Titel (Hauptaktion der Seite). */
  aktionen?: ReactNode;
  onZurueck?: () => void;
}) {
  const navigate = useNavigate();
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={onZurueck ?? (() => navigate(-1))} className="text-sekundaer text-label2">
          ← Zurück
        </button>
        {menue}
      </div>
      <FeldSeitenkopf titel={titel} ueber={ueber} aktionen={aktionen} />
      {unter && <div className="text-fliess text-label2">{unter}</div>}
    </div>
  );
}
