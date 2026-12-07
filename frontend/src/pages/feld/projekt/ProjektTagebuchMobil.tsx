import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BookOpen, ChevronDown, CloudOff, Image as ImageIcon } from "lucide-react";
import { useState } from "react";

import { projektAkteApi, type BautagebuchKurz } from "../../../api/projektAkte";
import { EmptyState } from "../../../components/EmptyState";
import { FehlerZustand } from "../../../components/FehlerZustand";
import { FeldAbschnitt, FeldKachel, FeldKartenListe, FeldZeile } from "../../../components/feld/FeldListe";
import { SkeletonList } from "../../../components/Skeleton";
import type { OutboxItem } from "../../../offline/db";
import { discardOutboxItem, getProjektOutboxItems } from "../../../offline/outbox";
import { formatIsoTag } from "../../../utils/format";
import { TagebuchAktionen } from "./TagebuchAktionen";

const LETZTE_EINTRAEGE = 10;

function outboxText(item: OutboxItem): string {
  if (item.kind === "bautagebuch_foto") return `Foto ${item.fotoName ?? ""}`.trim();
  if (item.kind === "bautagebuch_notiz") return `Notiz: ${item.bautagebuchNotiz?.text ?? ""}`;
  return `Behinderung: ${item.behinderung?.ursache ?? ""}`;
}

/** Noch nicht gesendete Einträge dieses Projekts (Outbox); abgelehnte lassen sich verwerfen. */
function NochNichtGesendet({ projektId }: { projektId: string }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["projekt-tagebuch-outbox", projektId],
    queryFn: () => getProjektOutboxItems(projektId),
    networkMode: "always",
  });
  const verwerfen = useMutation({
    mutationFn: discardOutboxItem,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["projekt-tagebuch-outbox", projektId] }),
  });
  // Die Outbox meldet sich über ["outbox"]; die Projektliste folgt ihr, sobald etwas gesendet wurde.
  const items = data ?? [];
  if (items.length === 0) return null;
  return (
    <>
      <FeldAbschnitt titel="Noch nicht gesendet" rechts={items.length} />
      <FeldKartenListe>
        {items.map((item, i) => (
          <div key={item.client_uuid} className="relative flex items-center gap-3 px-4 py-3">
            <CloudOff size={18} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-fliess text-label">{outboxText(item)}</span>
              <span className={`block text-sekundaer ${item.failed ? "text-st-fehlt" : "text-label3"}`}>
                {item.failed ? (item.errorMessage ?? "Vom Server abgelehnt") : "Wird gesendet, sobald du Netz hast"}
              </span>
            </span>
            {item.failed && (
              <button type="button" onClick={() => verwerfen.mutate(item.client_uuid)} className="btn-touch text-sekundaer font-medium text-label2">
                Verwerfen
              </button>
            )}
            {i < items.length - 1 && <span aria-hidden="true" className="absolute right-0 bottom-0 left-4 h-px bg-sep" />}
          </div>
        ))}
      </FeldKartenListe>
    </>
  );
}

function EintragDetail({ projektId, eintragId }: { projektId: string; eintragId: string }) {
  const { data: e, isLoading, error, refetch } = useQuery({
    queryKey: ["projekt-bautagebuch", projektId, eintragId],
    queryFn: () => projektAkteApi.bautagebuchEintrag(projektId, eintragId),
  });
  if (isLoading) return <SkeletonList count={2} />;
  if (error || !e) return <FehlerZustand fehler={error} was="Den Eintrag" onErneut={() => void refetch()} />;
  const fotos = e.foto_refs.filter((f) => f.url);
  return (
    <div className="space-y-3 px-4 pb-4 text-fliess">
      {e.wetter && (
        <p className="text-label2">
          Wetter: {e.wetter.temperatur !== null && e.wetter.temperatur !== undefined ? `${e.wetter.temperatur} °C` : "–"}
          {e.wetter.lage ? `, ${e.wetter.lage}` : ""}
        </p>
      )}
      {(e.beginn || e.ende) && <p className="text-label2">Arbeitszeit: {(e.beginn ?? "–").slice(0, 5)} – {(e.ende ?? "–").slice(0, 5)}</p>}
      {(e.behinderungen ?? []).map((b) => (
        <div key={b.id} className="rounded-[12px] bg-st-fehlt-bg px-3 py-2 text-st-fehlt">
          <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={15} strokeWidth={1.75} aria-hidden="true" />Behinderung{b.ende ? "" : " (offen)"}</p>
          <p className="text-label">{b.ursache}</p>
          {b.folgen && <p className="text-label">Folgen: {b.folgen}</p>}
        </div>
      ))}
      {e.personal.length > 0 && (
        <div>
          <h4 className="mb-1 text-sekundaer font-semibold text-label3">Personal</h4>
          <p className="text-label">{e.personal.map((p) => p.name).join(", ")}</p>
        </div>
      )}
      {e.leistungen.length > 0 && (
        <div>
          <h4 className="mb-1 text-sekundaer font-semibold text-label3">Leistungen</h4>
          <ul className="space-y-1.5">
            {e.leistungen.map((l, i) => (
              <li key={i} className="text-label">{l.text}{l.person && <span className="text-label3"> · {l.person}</span>}</li>
            ))}
          </ul>
        </div>
      )}
      {e.anordnungen && (
        <div>
          <h4 className="mb-1 text-sekundaer font-semibold text-label3">Anordnungen und Besuche</h4>
          <p className="whitespace-pre-line text-label">{e.anordnungen}</p>
        </div>
      )}
      {fotos.length > 0 && (
        <ul className="grid grid-cols-3 gap-1.5">
          {fotos.map((f) => (
            <li key={`${f.quelle}-${f.id}`} className="aspect-[4/3] overflow-hidden rounded-[10px] bg-fill">
              <a href={f.url!} target="_blank" rel="noopener noreferrer" className="block h-full w-full">
                <img src={f.vorschau_url ?? f.url!} alt="Foto vom Bautag" loading="lazy" className="h-full w-full object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {e.nachtraege.length > 0 && (
        <div>
          <h4 className="mb-1 text-sekundaer font-semibold text-label3">Nachträge</h4>
          {e.nachtraege.map((n, i) => (
            <p key={i} className="text-label">{n.text} <span className="text-label3">· {n.von}</span></p>
          ))}
        </div>
      )}
    </div>
  );
}

function EintragZeile({ projektId, eintrag, last }: { projektId: string; eintrag: BautagebuchKurz; last: boolean }) {
  const [offen, setOffen] = useState(false);
  const unter = [eintrag.status === "abgeschlossen" ? "abgeschlossen" : "Entwurf", `${eintrag.personen_anzahl} ${eintrag.personen_anzahl === 1 ? "Person" : "Personen"}`, eintrag.wetter?.lage].filter(Boolean).join(" · ");
  return (
    <div>
      <FeldZeile
        onClick={() => setOffen((v) => !v)}
        pfeil={false}
        last={last && !offen}
        kachel={<FeldKachel icon={eintrag.hat_behinderung ? AlertTriangle : BookOpen} />}
        titel={`Nr. ${eintrag.nummer} · ${formatIsoTag(eintrag.datum)}`}
        unter={unter}
        rechts={<ChevronDown size={18} strokeWidth={1.75} className={`shrink-0 text-label3 transition-transform ${offen ? "rotate-180" : ""}`} aria-hidden="true" />}
      />
      {offen && <EintragDetail projektId={projektId} eintragId={eintrag.id} />}
    </div>
  );
}

/** Tagebuch-Reiter: Foto/Notiz/Behinderung für heute und Leseansicht der letzten Einträge. */
export function ProjektTagebuchMobil({ projektId }: { projektId: string }) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["projekt-bautagebuch", projektId],
    queryFn: () => projektAkteApi.bautagebuch(projektId),
  });
  const letzte = (data ?? []).slice(0, LETZTE_EINTRAEGE);

  return (
    <div>
      <FeldAbschnitt titel="Bautagebuch heute" />
      <TagebuchAktionen projektId={projektId} />
      <NochNichtGesendet projektId={projektId} />
      <FeldAbschnitt titel="Letzte Einträge" />
      {isLoading ? (
        <SkeletonList count={3} />
      ) : error && !data ? (
        <FehlerZustand fehler={error} was="Das Bautagebuch" onErneut={() => void refetch()} />
      ) : letzte.length === 0 ? (
        <EmptyState icon={ImageIcon} text="Noch keine Einträge. Foto, Notiz oder Behinderung legen den Eintrag von heute an." />
      ) : (
        <FeldKartenListe>
          {letzte.map((e, i) => (
            <EintragZeile key={e.id} projektId={projektId} eintrag={e} last={i === letzte.length - 1} />
          ))}
        </FeldKartenListe>
      )}
    </div>
  );
}
