import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox, Reply } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { mailApi } from "../../api/endpoints";
import { ComposePanel } from "../../office/postfach/ComposePanel";
import { EmptyState } from "../../components/EmptyState";
import { FeldHauptaktion } from "../../components/feld/FeldHauptaktion";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { FehlerZustand } from "../../components/FehlerZustand";
import { DetailSkeleton } from "../../components/Skeleton";

/** Zeigt entweder eine bestehende Nachricht (inkl. "Antworten" -- kein
 * "Allen antworten"/Weiterleiten auf dem Handy, siehe PHASE_10) oder, bei
 * id === "neu", das Compose-Formular fuer eine neue Nachricht. Beides in
 * einer Datei, weil beide Zustaende dieselbe Route "/postfach/:id" mit
 * demselben Zurueck-Verhalten teilen -- eine zweite Route fuer "neu" waere
 * nur ein Alias mit doppeltem Navigations-Code. */
export function PostfachNachrichtPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [antwortenOffen, setAntwortenOffen] = useState(false);

  const { data: accounts, isLoading: kontenLaden, error: kontenFehler, refetch: kontenNeu } = useQuery({
    queryKey: ["mail-accounts"],
    queryFn: () => mailApi.accounts.list(),
    enabled: id === "neu",
  });

  const { data: detail, isLoading: detailLaedt, error: detailFehler, refetch: detailNeu } = useQuery({
    queryKey: ["mail-message", id],
    queryFn: () => mailApi.message(id!),
    enabled: id !== "neu" && !!id,
  });

  const alsGelesenMutation = useMutation({
    mutationFn: (messageId: string) => mailApi.setGelesen(messageId, true),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mail-messages"] }),
  });

  useEffect(() => {
    if (detail && !detail.gelesen) {
      alsGelesenMutation.mutate(detail.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.id]);

  if (id === "neu") {
    if (kontenLaden) return <DetailSkeleton />;
    if (kontenFehler && !accounts) {
      return <FehlerZustand fehler={kontenFehler} was="Das Postfach" zurueck onErneut={() => void kontenNeu()} />;
    }
    if (!accounts?.[0]) {
      return (
        <EmptyState
          icon={Inbox}
          text="Es ist noch kein Postfach eingerichtet. Richte zuerst ein Konto ein, um Nachrichten zu schreiben."
          action={
            <button type="button" className="btn-touch btn-ap-primary px-4" onClick={() => navigate("/postfach")}>
              Zum Postfach
            </button>
          }
        />
      );
    }
    return (
      <div className="-mx-4 h-[calc(100vh-8rem)]">
        <ComposePanel
          modus={{ art: "neu", accountId: accounts[0].id }}
          onGesendet={() => navigate("/postfach")}
          onAbbrechen={() => navigate("/postfach")}
        />
      </div>
    );
  }

  if (detailLaedt) return <DetailSkeleton />;
  if (detailFehler && !detail) {
    return <FehlerZustand fehler={detailFehler} was="Die Nachricht" zurueck onErneut={() => void detailNeu()} />;
  }
  if (!detail) return <DetailSkeleton />;

  return (
    <div className="space-y-4">
      <button onClick={() => navigate("/postfach")} className="text-sekundaer text-label2">
        ← Zurück
      </button>

      <FeldSeitenkopf
        titel={detail.betreff || "(kein Betreff)"}
        ueber={
          <>
            Von <span className="text-label">{detail.von_name || detail.von_adresse}</span>
          </>
        }
      />

      {detail.anhaenge.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {detail.anhaenge.map((a) => (
            <button
              key={a.id}
              onClick={async () => {
                const { url } = await mailApi.attachmentUrl(detail.id, a.id);
                window.open(url, "_blank", "noopener,noreferrer");
              }}
              className="btn-touch btn-ap px-3 text-sekundaer"
            >
              {a.dateiname}
            </button>
          ))}
        </div>
      )}

      <div className="card-ap card-feld p-4">
        <p className="text-fliess whitespace-pre-wrap break-words text-label">{detail.body_text}</p>
      </div>

      {antwortenOffen ? (
        <div className="-mx-4 border-t border-sep pt-3 ">
          <ComposePanel
            modus={{
              art: "antworten",
              messageId: detail.id,
              an: detail.von_adresse ? [detail.von_adresse] : [],
              betreff: detail.betreff,
            }}
            onGesendet={() => navigate("/postfach")}
            onAbbrechen={() => setAntwortenOffen(false)}
          />
        </div>
      ) : (
        <FeldHauptaktion mitNav icon={Reply} onClick={() => setAntwortenOffen(true)}>
          Antworten
        </FeldHauptaktion>
      )}
    </div>
  );
}
