import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";

import { projektAufgabenApi } from "../../api/endpoints";
import { Karte } from "../../components/apple/Karte";
import { FehlerZustand } from "../../components/FehlerZustand";
import { DetailSkeleton } from "../../components/Skeleton";
import { DetailKopf } from "../DetailKopf";
import { AufgabePanelHost } from "./MeineAufgabenOffice";

/** "Ganze Seite" einer Aufgabe (`/meine-aufgaben/:id`): Detailseite mit Pfad und Titel im Kopf, darunter dieselben Felder wie im Split-Panel. */
export function MeineAufgabeSeite() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["projekt-aufgaben", "einzel", id],
    queryFn: () => projektAufgabenApi.get(id),
    enabled: !!id,
  });
  const zurueck = () => navigate("/meine-aufgaben");

  return (
    <div className="max-w-[1100px]">
      <DetailKopf zurueckLabel="Meine Aufgaben" zurueckZiel="/meine-aufgaben" titel={data?.titel ?? "Aufgabe"} />
      {isLoading ? (
        <DetailSkeleton />
      ) : error || !data ? (
        <FehlerZustand fehler={error} was="Die Aufgabe" onErneut={() => void refetch()} />
      ) : (
        <Karte innen={false} className="office-panel">
          <AufgabePanelHost aufgabe={data} onClose={zurueck} ganzeSeite />
        </Karte>
      )}
    </div>
  );
}
