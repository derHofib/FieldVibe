import { useQuery } from "@tanstack/react-query";
import { Box } from "lucide-react";
import { Link } from "react-router-dom";

import { auftraegeApi } from "../../api/endpoints";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { einsatzLink } from "../../utils/verknuepfung";
import { Abschnitt } from "../../pages/feld/vorgang/Abschnitt";

/** Schreibgeschützte Übersicht der Anlagen aller Einsätze eines Auftrags; Anlegen passiert im Einsatz. */
export function AuftragAnlagenKarte({ auftragId }: { auftragId: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["auftraege", auftragId, "anlagen"],
    queryFn: () => auftraegeApi.anlagen(auftragId),
  });

  return (
    <Abschnitt titel="Anlagen">
      {error && !data ? (
        <FehlerZustand fehler={error} was="Die Anlagen" onErneut={() => void refetch()} />
      ) : !data ? (
        <p className="text-sekundaer text-label2">Lädt…</p>
      ) : data.length === 0 ? (
        <EmptyState icon={Box} text="Noch keine Anlagen. Anlagen werden im Einsatz angelegt." />
      ) : (
        <ul className="divide-y-[0.5px] divide-sep">
          {data.map((a) => (
            <li key={a.id} className="space-y-0.5 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <Link to={`/anlagen/${a.id}`} className="link-fein text-fliess font-medium text-label">
                  {a.bezeichnung}
                </Link>
                <span className="text-sekundaer text-label2">{a.anlagentyp ?? "–"}</span>
              </div>
              <p className="text-sekundaer text-label2">
                {[[a.hersteller, a.modell].filter(Boolean).join(" · "), a.seriennummer ? `Seriennr. ${a.seriennummer}` : ""]
                  .filter(Boolean)
                  .join(" · ") || "Keine Stammdaten"}
              </p>
              {a.vorgaenge.length > 0 && (
                <p className="flex flex-wrap items-center gap-x-3 text-sekundaer text-label2">
                  Einsätze:
                  {a.vorgaenge.map((v) => (
                    <VerknuepfungsLink key={v.id} to={einsatzLink(auftragId, v.id)} title={v.titel}>
                      {v.vorgangsnummer}
                    </VerknuepfungsLink>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Abschnitt>
  );
}
