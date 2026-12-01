import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Inbox, Paperclip, Plus } from "lucide-react";
import { useEffect } from "react";

import { mailApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { FeldKartenListe, FeldKachel, FeldZeile, initialenVon } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../components/feld/RundKnopf";
import { SkeletonList } from "../../components/Skeleton";
import { PostfachEinrichten } from "../../office/postfach/PostfachEinrichten";

function relativesDatum(iso: string | null): string {
  if (!iso) return "";
  const datum = new Date(iso);
  const heute = new Date();
  if (datum.toDateString() === heute.toDateString()) {
    return datum.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  }
  return datum.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
}

/** Schlanke Mobil-Ansicht: Liste + Lesen + Antworten, bewusst ohne
 * Ordner-Verwaltung -- zeigt immer den ersten (nach Sortierung: den
 * Posteingang-) Ordner des aktiven Kontos. Wer mehr braucht (Gesendet,
 * Papierkorb, mehrere Postfaecher gleichzeitig im Blick), wechselt auf
 * office.<domain>. Kontoeinrichtung nutzt dieselbe Komponente wie dort --
 * kein zweites Formular fuer dieselben zehn Felder. */
export function PostfachPage() {
  const { data: accounts, isLoading: kontenLaden, error: kontenFehler, refetch: kontenNeu } = useQuery({
    queryKey: ["mail-accounts"],
    queryFn: () => mailApi.accounts.list(),
  });
  const aktivesKonto = accounts?.[0];

  const { data: ordner, isLoading: ordnerLaden, error: ordnerFehler, refetch: ordnerNeu } = useQuery({
    queryKey: ["mail-folders", aktivesKonto?.id],
    queryFn: () => mailApi.folders(aktivesKonto!.id),
    enabled: !!aktivesKonto,
  });
  const posteingang = ordner?.[0];

  const {
    data: seiten,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading: nachrichtenLaden,
    error: nachrichtenFehler,
    refetch: nachrichtenNeu,
  } = useInfiniteQuery({
    queryKey: ["mail-messages", posteingang?.id],
    queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
      mailApi.messages(posteingang!.id, pageParam ? { cursor: pageParam } : {}),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (letzte) => letzte.next_cursor ?? undefined,
    enabled: !!posteingang,
  });
  const nachrichten = seiten?.pages.flatMap((s) => s.items) ?? [];

  // Beim Betreten der Seite reichlich vorladen, aber nicht endlos --
  // gleiches Prinzip wie bei den Office-Kanban-/Raster-Ansichten.
  const hasNextPageRef = { current: hasNextPage };
  hasNextPageRef.current = hasNextPage;
  useEffect(() => {
    if (!posteingang) return;
    let abgebrochen = false;
    (async () => {
      let seitenGeladen = 0;
      while (!abgebrochen && hasNextPageRef.current && seitenGeladen < 3) {
        await fetchNextPage();
        seitenGeladen++;
      }
    })();
    return () => {
      abgebrochen = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posteingang?.id]);

  if (kontenLaden) {
    return <SkeletonList count={4} />;
  }

  if (kontenFehler && !accounts) {
    return <FehlerZustand fehler={kontenFehler} was="Das Postfach" onErneut={() => void kontenNeu()} />;
  }

  if (!accounts || accounts.length === 0) {
    return (
      <div className="space-y-4">
        <FeldSeitenkopf titel="Postfach" />
        <PostfachEinrichten layout="feld" onFertig={() => window.location.reload()} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <FeldSeitenkopf
        titel={posteingang?.anzeigename ?? "Postfach"}
        aktionen={<RundKnopf icon={Plus} label="Neue Nachricht" to="/postfach/neu" primaer />}
      />

      {ordnerLaden || nachrichtenLaden ? (
        <SkeletonList count={5} />
      ) : ordnerFehler && !ordner ? (
        <FehlerZustand fehler={ordnerFehler} was="Die Ordner" onErneut={() => void ordnerNeu()} />
      ) : nachrichtenFehler && !seiten ? (
        <FehlerZustand fehler={nachrichtenFehler} was="Die Nachrichten" onErneut={() => void nachrichtenNeu()} />
      ) : nachrichten.length === 0 ? (
        <EmptyState icon={Inbox} text="Keine Nachrichten im Posteingang. Neue E-Mails erscheinen hier automatisch." />
      ) : (
        <div className="space-y-3">
          <FeldKartenListe>
            {nachrichten.map((n, i) => (
              <FeldZeile
                key={n.id}
                kachel={<FeldKachel initialen={initialenVon(n.von_name || n.von_adresse || "?")} />}
                titel={<span className={n.gelesen ? "font-medium" : ""}>{n.von_name || n.von_adresse || "Unbekannt"}</span>}
                unter={
                  <span className={n.gelesen ? undefined : "font-semibold text-label"}>
                    {n.betreff || "(kein Betreff)"}
                    {n.ausschnitt ? ` – ${n.ausschnitt}` : ""}
                  </span>
                }
                rechts={
                  <span className="flex shrink-0 flex-col items-end gap-1 text-meta text-label3">
                    <span className="flex items-center gap-1.5">
                      {!n.gelesen && <span className="h-2.5 w-2.5 rounded-full bg-acc-line" aria-label="Ungelesen" />}
                      {relativesDatum(n.datum)}
                    </span>
                    {n.hat_anhang && <Paperclip size={14} strokeWidth={1.75} aria-label="Anhang" />}
                  </span>
                }
                to={`/postfach/${n.id}`}
                last={i === nachrichten.length - 1}
              />
            ))}
          </FeldKartenListe>
          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="btn-touch w-full py-2 text-center text-sekundaer font-medium text-label2"
            >
              {isFetchingNextPage ? "Lädt…" : "Weitere laden"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
