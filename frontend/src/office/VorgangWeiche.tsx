import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router-dom";

import { vorgaengeApi } from "../api/endpoints";
import { FehlerZustand } from "../components/FehlerZustand";
import { DetailSkeleton } from "../components/Skeleton";
import { VorgangDetailPage } from "../pages/feld/VorgangDetailPage";
import { auftragLink, einsatzLink } from "../utils/verknuepfung";

/** Alte Vorgang-Links (`/vorgaenge/:id`, `/vollbild`, `/zeit` ...): lädt den Vorgang und leitet über `auftrag_id` in den
 * Auftrag weiter. Ein Auftrag mit nur einem Einsatz zeigt den Einsatz flach auf seiner Übersicht, dorthin geht es direkt
 * (so landet auch "Neuer Auftrag" nach dem Anlegen auf `/auftraege/{id}`). */
export function VorgangWeiche() {
  const { id } = useParams<{ id: string }>();
  const { data, error, refetch } = useQuery({
    queryKey: ["vorgang", id],
    queryFn: () => vorgaengeApi.get(id!),
    enabled: !!id,
  });

  if (error && !data) return <FehlerZustand fehler={error} was="Der Einsatz" onErneut={() => void refetch()} />;
  if (!data) return <DetailSkeleton />;
  // Eigenständig geführte Einsätze ohne Auftragsbezug (fehlendes Recht) bleiben als eigene Seite erreichbar.
  if (!data.auftrag_id) return <VorgangDetailPage id={data.id} layout="dicht" />;
  const einziger = data.auftrag_einsaetze_gesamt === 1;
  return <Navigate to={einziger ? auftragLink(data.auftrag_id) : einsatzLink(data.auftrag_id, data.id)} replace />;
}
