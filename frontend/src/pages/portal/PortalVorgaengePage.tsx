import { useQuery } from "@tanstack/react-query";
import { Inbox } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { kundenportalApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { SkeletonList } from "../../components/Skeleton";
import { STATUS_LABEL } from "../../config/vorgangDarstellung";
import { VORGANG_STATUS_BADGE } from "./status";
import { FehlerZustand } from "../../components/FehlerZustand";

export function PortalVorgaengePage() {
  const navigate = useNavigate();
  const { data: vorgaenge, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["portal-vorgaenge"],
    queryFn: kundenportalApi.vorgaenge,
  });

  return (
    <div className="space-y-3">
      <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-label">Ihre Aufträge</h1>
      {isLoading ? (
        <SkeletonList count={3} />
      ) : ladeFehler && !vorgaenge ? (
        <FehlerZustand fehler={ladeFehler} was="Die Aufträge" onErneut={() => void neuLaden()} />
      ) : !vorgaenge || vorgaenge.length === 0 ? (
        <EmptyState icon={Inbox} text="Keine Aufträge vorhanden." />
      ) : (
        <div className="space-y-2">
          {vorgaenge.map((v) => (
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
