import { Inbox } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { SkeletonList } from "../../components/Skeleton";
import { StatusPille } from "../../components/apple/StatusPille";
import { StatusSchritte } from "../../components/apple/StatusSchritte";
import { STATUS_LABEL } from "../../config/vorgangDarstellung";
import type { PortalAuftrag } from "../../types";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken } from "../../utils/verknuepfung";
import { AUFTRAG_SCHRITTE, AUFTRAG_SCHRITT_INDEX, VORGANG_STATUS_BADGE } from "./status";
import { usePortalAuftraege } from "./usePortalAuftraege";

/** "Fr., 04.12., 08:00" */
export function portalTermin(iso: string): string {
  return new Date(iso).toLocaleString("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Berlin",
  });
}

function AuftragKarte({ auftrag }: { auftrag: PortalAuftrag }) {
  return (
    <Link to={`/portal/auftraege/${auftrag.id}`} className="card-interactive btn-touch block w-full card-ap p-4 text-left">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-meta text-label2">Auftrag Nr. {auftrag.auftragsnummer}</div>
          <div className="font-medium text-label">{auftrag.titel}</div>
        </div>
        <StatusPille status={auftragStatusZuToken(auftrag.status)} label={AUFTRAG_STATUS_LABEL[auftrag.status]} />
      </div>
      {auftrag.status !== "storniert" && (
        <StatusSchritte
          className="mt-3"
          schritte={AUFTRAG_SCHRITTE}
          aktuell={AUFTRAG_SCHRITT_INDEX[auftrag.status]}
          status={auftragStatusZuToken(auftrag.status)}
          ariaLabel="Fortschritt Ihres Auftrags"
        />
      )}
      {auftrag.naechster_termin && (
        <p className="mt-3 text-sekundaer text-label2">
          Nächster Termin: {portalTermin(auftrag.naechster_termin.start_at)} · {auftrag.naechster_termin.einsatz_titel}
        </p>
      )}
    </Link>
  );
}

/** "Ihre Aufträge": je Auftrag Status-Schritte und nächster Termin. Fällt auf die bisherige Vorgänge-Ansicht
 * zurück, wenn der Server die Auftrags-Endpunkte noch nicht kennt. */
export function PortalVorgaengePage() {
  const navigate = useNavigate();
  const { data, isLoading, error: ladeFehler, refetch: neuLaden } = usePortalAuftraege();
  const leer = data && (data.modus === "auftraege" ? data.auftraege.length === 0 : data.vorgaenge.length === 0);

  return (
    <div className="space-y-3">
      <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-label">Ihre Aufträge</h1>
      {isLoading ? (
        <SkeletonList count={3} />
      ) : ladeFehler && !data ? (
        <FehlerZustand fehler={ladeFehler} was="Die Aufträge" onErneut={() => void neuLaden()} />
      ) : !data || leer ? (
        <EmptyState icon={Inbox} text="Keine Aufträge vorhanden." />
      ) : data.modus === "auftraege" ? (
        <div className="space-y-2">
          {data.auftraege.map((a) => (
            <AuftragKarte key={a.id} auftrag={a} />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {data.vorgaenge.map((v) => (
            <button
              key={v.id}
              onClick={() => navigate(`/portal/vorgaenge/${v.id}`)}
              className="card-interactive btn-touch block w-full card-ap p-4 text-left"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-meta text-label2">Auftrag Nr. {v.vorgangsnummer}</div>
                  <div className="font-medium text-label">{v.titel}</div>
                </div>
                <span className={`px-2 py-1 text-sekundaer font-semibold ${VORGANG_STATUS_BADGE[v.status]}`}>
                  {STATUS_LABEL[v.status]}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
