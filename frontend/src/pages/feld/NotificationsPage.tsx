import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { notificationsApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { SkeletonList } from "../../components/Skeleton";
import { istOfficeHost } from "../../office/hostname";
import { SeitenKopf } from "../../office/OfficeUi";
import { Karte } from "../../components/apple/Karte";
import type { NotificationEntry } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";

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
      <button
        onClick={() => markAllReadMutation.mutate()}
        className={office ? "btn-ap px-3 py-1.5 text-sekundaer font-semibold" : "btn-touch text-sekundaer font-medium text-tint "}
      >
        Alle als gelesen markieren
      </button>
    ) : null;

  const inhalt = isLoading ? (
    <SkeletonList count={4} />
  ) : ladeFehler && !notifications ? (
    <FehlerZustand fehler={ladeFehler} was="Die Benachrichtigungen" onErneut={() => void neuLaden()} />
  ) : !notifications || notifications.length === 0 ? (
    <EmptyState icon={Bell} text="Keine Benachrichtigungen." />
  ) : office ? (
    <Karte innen={false}>
      <ul className="divide-y divide-sep">
        {notifications.map((n) => (
          <li key={n.id}>
            <button
              onClick={() => handleClick(n)}
              className={`flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-fill ${
                n.gelesen_am ? "" : "bg-acc-soft"
              }`}
            >
              <div>
                <div className={`text-fliess text-label ${n.gelesen_am ? "font-medium" : "font-semibold"}`}>{n.titel}</div>
                <div className="text-meta text-label3">
                  {new Date(n.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}
                </div>
              </div>
              {!n.gelesen_am && (
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-st-neu-dot" role="img" aria-label="Ungelesen" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </Karte>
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
  );

  if (office) {
    return (
      <div>
        <SeitenKopf titel="Meldungen" anzahl={isLoading || ladeFehler ? undefined : notifications?.length}>
          {alleGelesenKnopf}
        </SeitenKopf>
        {inhalt}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-titel-mobil font-bold text-label">Benachrichtigungen</h1>
        {alleGelesenKnopf}
      </div>
      {inhalt}
    </div>
  );
}
