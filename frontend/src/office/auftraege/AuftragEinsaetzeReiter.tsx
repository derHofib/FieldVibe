import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, GripVertical, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { auftraegeApi } from "../../api/endpoints";
import { AktionsMenue } from "../../components/AktionsMenue";
import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { Monogramm } from "../../components/apple/Monogramm";
import { VorgangStatusPille } from "../../components/VorgangStatusPille";
import { VorgangDetailPage } from "../../pages/feld/VorgangDetailPage";
import type { AuftragDetail, EinsatzKurz } from "../../types";
import { formatDatum } from "../../utils/format";
import { einsatzLink } from "../../utils/verknuepfung";
import { formatMinuten, formatTermin } from "./auftragDarstellung";

/** Reiter "Einsätze": links die Einsätze in Reihenfolge (ziehbar, alternativ per Menü), rechts der gewählte Einsatz
 * als bestehende Vorgang-Detailansicht. */
export function AuftragEinsaetzeReiter({
  auftrag,
  vorgangId,
  darfAnlegen,
  darfSortieren,
}: {
  auftrag: AuftragDetail;
  vorgangId: string | undefined;
  darfAnlegen: boolean;
  darfSortieren: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [reihenfolge, setReihenfolge] = useState<EinsatzKurz[]>(auftrag.einsaetze);
  const [ziehend, setZiehend] = useState<string | null>(null);
  useEffect(() => setReihenfolge(auftrag.einsaetze), [auftrag.einsaetze]);

  const gewaehlt = reihenfolge.find((e) => e.id === vorgangId)?.id ?? reihenfolge[0]?.id;

  const speichern = useMutation({
    mutationFn: (ids: string[]) => auftraegeApi.reihenfolge(auftrag.id, ids),
    onSuccess: (neu) => {
      queryClient.setQueryData(["auftraege", auftrag.id], neu);
      queryClient.invalidateQueries({ queryKey: ["auftraege"] });
    },
    // Bei einem Fehler zeigt die Liste wieder die Reihenfolge des Servers.
    onError: () => setReihenfolge(auftrag.einsaetze),
  });

  const verschiebe = (von: number, nach: number) => {
    if (nach < 0 || nach >= reihenfolge.length || von === nach) return;
    const neu = [...reihenfolge];
    const [e] = neu.splice(von, 1);
    neu.splice(nach, 0, e);
    setReihenfolge(neu);
    speichern.mutate(neu.map((x) => x.id));
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
      <div>
        <ol aria-label="Einsätze des Auftrags" className="space-y-2">
          {reihenfolge.map((e, index) => {
            const aktiv = e.id === gewaehlt;
            return (
              <li
                key={e.id}
                draggable={darfSortieren}
                onDragStart={(ev) => {
                  setZiehend(e.id);
                  ev.dataTransfer.effectAllowed = "move";
                  ev.dataTransfer.setData("text/plain", e.id);
                }}
                onDragOver={(ev) => darfSortieren && ev.preventDefault()}
                onDrop={(ev) => {
                  ev.preventDefault();
                  const von = reihenfolge.findIndex((x) => x.id === ziehend);
                  if (von >= 0) verschiebe(von, index);
                  setZiehend(null);
                }}
                onDragEnd={() => setZiehend(null)}
                className={`card-ap flex items-start gap-2 p-3 ${aktiv ? "bg-acc-soft" : ""} ${ziehend === e.id ? "opacity-50" : ""}`}
                style={aktiv ? { borderColor: "var(--acc-line)" } : undefined}
              >
                {darfSortieren && <GripVertical size={16} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0 cursor-grab text-label3" />}
                <button
                  type="button"
                  aria-current={aktiv ? "true" : undefined}
                  onClick={() => navigate(einsatzLink(auftrag.id, e.id))}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="flex items-center gap-2 text-meta text-label3">
                    <span className="font-semibold tabular-nums text-label2">{e.einsatz_position}</span>
                    <span>{e.vorgangsnummer}</span>
                    {e.zeit_minuten > 0 && <span className="tabular-nums">{formatMinuten(e.zeit_minuten)} h</span>}
                  </span>
                  <span className="mt-0.5 block text-karte font-semibold text-label">{e.titel}</span>
                  <span className="mt-0.5 block truncate text-sekundaer text-label2">
                    {e.naechster_termin_start
                      ? formatTermin(e.naechster_termin_start)
                      : e.faelligkeit_am
                        ? `fällig ${formatDatum(e.faelligkeit_am)}`
                        : "ohne Termin"}
                  </span>
                  <span className="mt-2 flex items-center gap-1.5">
                    <VorgangStatusPille status={e.status} />
                    {e.laeuft && <LaeuftPille />}
                    {e.zugewiesener_name && (
                      <span className="ml-auto">
                        <Monogramm name={e.zugewiesener_name} groesse={24} ringKlasse="ring-card" />
                      </span>
                    )}
                  </span>
                </button>
                {darfSortieren && reihenfolge.length > 1 && (
                  <AktionsMenue
                    label={`Einsatz ${e.vorgangsnummer} verschieben`}
                    eintraege={[
                      { label: "Nach oben", icon: ArrowUp, disabled: index === 0, onClick: () => verschiebe(index, index - 1) },
                      { label: "Nach unten", icon: ArrowDown, disabled: index === reihenfolge.length - 1, onClick: () => verschiebe(index, index + 1) },
                    ]}
                  />
                )}
              </li>
            );
          })}
        </ol>
        {speichern.isError && (
          <p role="alert" className="mt-2 text-sekundaer text-st-fehlt">
            Die Reihenfolge konnte nicht gespeichert werden.
          </p>
        )}
        {darfAnlegen && (
          <button type="button" onClick={() => navigate(`/neu?auftrag_id=${auftrag.id}`)} className="btn-ap mt-3 w-full justify-center">
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
            Einsatz hinzufügen
          </button>
        )}
      </div>

      <div className="min-w-0">
        {gewaehlt ? (
          <VorgangDetailPage id={gewaehlt} layout="dicht" />
        ) : (
          <p className="py-10 text-center text-sekundaer text-label2">Noch kein Einsatz. Mit „Einsatz hinzufügen“ den ersten anlegen.</p>
        )}
      </div>
    </div>
  );
}
