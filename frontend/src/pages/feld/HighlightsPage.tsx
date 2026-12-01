import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { highlightsApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { Skeleton } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import { istOfficeHost } from "../../office/hostname";
import { SeitenKopf } from "../../office/OfficeUi";
import { FehlerZustand } from "../../components/FehlerZustand";

export function HighlightsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser, hatRecht } = useAuth();

  const { data: highlights, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["highlights"],
    queryFn: highlightsApi.list,
  });

  const removeMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (id: string) => highlightsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["highlights"] }),
  });

  const office = istOfficeHost();

  return (
    <div className="space-y-4">
      {office ? (
        <SeitenKopf
          titel="Highlights"
          anzahl={isLoading || ladeFehler ? undefined : (highlights ?? []).length}
          untertitel="Markierte Fotos aus abgeschlossenen und laufenden Vorgängen – eine kleine Werkschau."
        />
      ) : (
        <>
          <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
            ← Zurück
          </button>
          <h1 className="flex items-center gap-1.5 text-titel-mobil font-bold text-label">
            <Star size={19} strokeWidth={2} className="text-st-arbeit" /> Highlights
          </h1>
          <p className="text-sekundaer text-label2">
            Markierte Fotos aus abgeschlossenen und laufenden Vorgängen – eine kleine Werkschau.
          </p>
        </>
      )}

      {isLoading ? (
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-lg" />
          ))}
        </div>
      ) : ladeFehler && !highlights ? (
        <FehlerZustand fehler={ladeFehler} was="Die Highlights" onErneut={() => void neuLaden()} />
      ) : (highlights ?? []).length === 0 ? (
        <EmptyState
          icon={Star}
          text={
            <>
              Noch keine Highlights. Im Vorgangs-Chat lässt sich jedes Foto mit{" "}
              <Star size={12} strokeWidth={2} className="inline text-st-arbeit" /> markieren.
            </>
          }
        />
      ) : (
        <div className={office ? "grid grid-cols-3 gap-3 xl:grid-cols-4" : "grid grid-cols-2 gap-2"}>
          {highlights!.map((h) => (
            <div
              key={h.id}
              className={`group relative overflow-hidden ${office ? "card-ap" : "card-interactive rounded-lg bg-card shadow-xs dark:shadow-none dark:ring-1 "}`}
            >
              <button
                onClick={() => navigate(`/vorgaenge/${h.vorgang_id}`)}
                className="btn-touch block w-full text-left"
              >
                {h.foto_url && (
                  <img
                    src={h.foto_thumbnail_url ?? h.foto_url}
                    alt={h.titel ?? h.vorgang_titel}
                    className="aspect-square w-full object-cover"
                  />
                )}
                <div className="p-2">
                  <div className="line-clamp-1 text-sekundaer font-medium text-label">
                    {h.titel ?? h.vorgang_titel}
                  </div>
                  <div className="text-meta text-label2">{h.vorgangsnummer}</div>
                </div>
              </button>
              {/* Spiegelt app/api/routes/highlights.py:delete_highlight -- nur
                  mandant_admin (explizit, nicht "jede nicht-custom-Rolle")
                  oder ein custom-Account mit vorgaenge:loeschen darf fremde
                  Highlights entfernen, alle anderen nur ihr eigenes. */}
              {(currentUser?.role === "mandant_admin" ||
                (currentUser?.role === "custom" && hatRecht("vorgaenge", "loeschen")) ||
                h.erstellt_von === currentUser?.id) && (
                <button
                  onClick={() => removeMutation.mutate(h.id)}
                  disabled={removeMutation.isPending}
                  title="Highlight entfernen"
                  className="btn-touch absolute right-1 top-1 rounded-full bg-black/50 px-2 py-0.5 text-meta text-white disabled:opacity-50"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
