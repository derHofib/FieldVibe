import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { notificationsApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { SkeletonList } from "../../components/Skeleton";
import { istOfficeHost } from "../../office/hostname";
import type { NotificationEntry } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { FeldKartenListe, FeldZeile } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";

function targetPath(n: NotificationEntry): string | null {
  if (n.ref_entity_type === "vorgang" && n.ref_entity_id) return `/vorgaenge/${n.ref_entity_id}`;
  if (n.ref_entity_type === "anlage" && n.ref_entity_id) return `/anlagen/${n.ref_entity_id}`;
  if (n.ref_entity_type === "kunde" && n.ref_entity_id) return `/kunden/${n.ref_entity_id}`;
  if (n.ref_entity_type === "eingangsrechnung" && n.ref_entity_id) return `/rechnungseingang/${n.ref_entity_id}`;
  if (n.ref_entity_type === "angebot" && n.ref_entity_id) return `/angebote/${n.ref_entity_id}`;
  if (n.ref_entity_type === "vorgang_anfrage" && n.ref_entity_id) return `/anfragen/${n.ref_entity_id}`;
  // Zeitplan-Antraege: Office oeffnet das Projekt im Zeitplan-Tab, die Feld-App die Zeitplan-Liste.
  if (n.ref_entity_type === "projekt" && n.ref_entity_id) {
    return istOfficeHost() ? `/projekte?projekt=${n.ref_entity_id}&tab=zeitplan` : `/projekte/${n.ref_entity_id}/zeitplan`;
  }
  return null;
}

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data: notifications, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => notificationsApi.list(),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: number) => notificationsApi.markRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  function handleClick(n: NotificationEntry) {
    if (n.gelesen_am === null) markReadMutation.mutate(n.id);
    const path = targetPath(n);
    if (path) navigate(path);
  }

  const office = istOfficeHost();
  const alleGelesenKnopf =
    notifications && notifications.some((n) => !n.gelesen_am) ? (
      <button onClick={() => markAllReadMutation.mutate()} className="btn-touch text-sekundaer font-medium text-tint ">
        Alle als gelesen markieren
      </button>
    ) : null;

  return (
    <div className="space-y-4">
      {office ? (
        <div className="flex items-center justify-between">
          <h1 className="text-titel-mobil font-bold text-label">Benachrichtigungen</h1>
          {alleGelesenKnopf}
        </div>
      ) : (
        <>
          <FeldSeitenkopf titel="Benachrichtigungen" />
          {alleGelesenKnopf && <div className="-mt-2">{alleGelesenKnopf}</div>}
        </>
      )}

      {isLoading ? (
        <SkeletonList count={4} />
      ) : ladeFehler && !notifications ? (
        <FehlerZustand fehler={ladeFehler} was="Die Benachrichtigungen" onErneut={() => void neuLaden()} />
      ) : !notifications || notifications.length === 0 ? (
        <EmptyState icon={Bell} text="Keine Benachrichtigungen." />
      ) : !office ? (
        <FeldKartenListe>
          {notifications.map((n, i) => (
            <FeldZeile
              key={n.id}
              titel={n.titel}
              unter={new Date(n.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}
              rechts={!n.gelesen_am ? <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-acc-line" aria-label="Ungelesen" /> : undefined}
              onClick={() => handleClick(n)}
              last={i === notifications.length - 1}
            />
          ))}
        </FeldKartenListe>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <button
              key={n.id}
              onClick={() => handleClick(n)}
              className={`card-interactive btn-touch flex w-full items-start justify-between rounded-lg p-3 text-left shadow-xs dark:shadow-none dark:ring-1 ${
                n.gelesen_am ? "bg-card" : "bg-tintbg "
              }`}
            >
              <div>
                <div className="text-fliess font-medium text-label">{n.titel}</div>
                <div className="text-meta text-label2">
                  {new Date(n.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}
                </div>
              </div>
              {!n.gelesen_am && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-tint" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
