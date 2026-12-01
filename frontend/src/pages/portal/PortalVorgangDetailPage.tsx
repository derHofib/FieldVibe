import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";

import { kundenportalApi } from "../../api/endpoints";
import { KontaktListeKompakt } from "../../components/vorOrt/KontaktListeKompakt";
import { SkeletonCard } from "../../components/Skeleton";
import { FehlerZustand } from "../../components/FehlerZustand";
import { STATUS_LABEL } from "../../config/vorgangDarstellung";
import { STATUS_ERKLAERUNG, VORGANG_SCHRITTE, VORGANG_SCHRITT_INDEX, VORGANG_STATUS_BADGE } from "./status";
import type { PortalVorgangEvent } from "../../types";
import { StatusSchritte } from "../../components/apple/StatusSchritte";
import { vorgangStatusZuToken } from "../../components/apple/status";

function PortalEventBubble({ event }: { event: PortalVorgangEvent }) {
  if (event.is_system) {
    return (
      <div className="my-2 text-center text-sekundaer text-label2">
        {event.body ?? event.event_type} ·{" "}
        {new Date(event.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}
      </div>
    );
  }

  return (
    <div className="mb-3 card-ap p-3">
      <div className="mb-1 text-meta text-label2">
        {new Date(event.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}
      </div>
      {event.event_type === "foto" && event.foto_url && (
        <a href={event.foto_url} target="_blank" rel="noreferrer">
          <img
            src={event.foto_thumbnail_url ?? event.foto_url}
            alt="Foto"
            className="mb-2 max-h-64 rounded-md object-cover"
          />
        </a>
      )}
      {event.body && (
        <p className="whitespace-pre-wrap break-words text-fliess text-label">{event.body}</p>
      )}
    </div>
  );
}

export function PortalVorgangDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: vorgang, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["portal-vorgang", id],
    queryFn: () => kundenportalApi.vorgang(id!),
    enabled: !!id,
  });
  const { data: events } = useQuery({
    queryKey: ["portal-vorgang-events", id],
    queryFn: () => kundenportalApi.vorgangEvents(id!),
    enabled: !!id,
  });

  if (isLoading) return <SkeletonCard />;
  if (!vorgang) return <FehlerZustand fehler={ladeFehler} was="Der Auftrag" zurueck onErneut={() => void neuLaden()} />;

  const eventsChronological = [...(events ?? [])].reverse();

  return (
    <div className="space-y-4">
      <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
        ← Zurück
      </button>

      <div className="card-ap p-4">
        <div className="text-meta text-label2">Auftrag Nr. {vorgang.vorgangsnummer}</div>
        <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-label">{vorgang.titel}</h1>
        {vorgang.beschreibung && (
          <p className="mt-2 text-fliess text-label">{vorgang.beschreibung}</p>
        )}
        <span className={`mt-2 inline-block px-2 py-1 text-sekundaer font-semibold ${VORGANG_STATUS_BADGE[vorgang.status]}`}>
          {STATUS_LABEL[vorgang.status]}
        </span>
        <p className="mt-1 text-sekundaer text-label2">{STATUS_ERKLAERUNG[vorgang.status]}</p>
        {vorgang.status !== "storniert" && (
          <StatusSchritte
            className="mt-4"
            schritte={VORGANG_SCHRITTE}
            aktuell={VORGANG_SCHRITT_INDEX[vorgang.status]}
            status={vorgangStatusZuToken(vorgang.status)}
            ariaLabel="Fortschritt Ihres Auftrags"
          />
        )}
      </div>

      <KontaktListeKompakt titel="Ansprechpartner vor Ort" kontakte={vorgang.vor_ort_kontakte ?? []} />

      <div>
        {eventsChronological.length === 0 ? (
          <p className="text-center text-sekundaer text-label2">Noch keine Einträge.</p>
        ) : (
          eventsChronological.map((event) => <PortalEventBubble key={event.id} event={event} />)
        )}
      </div>
    </div>
  );
}
