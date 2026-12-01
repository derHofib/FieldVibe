import { useQuery } from "@tanstack/react-query";
import { Plus, Repeat } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { dauerauftraegeApi, kundenApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { FeldKartenListe, FeldKachel, FeldZeile } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../components/feld/RundKnopf";
import { SkeletonList } from "../../components/Skeleton";
import { istOfficeHost } from "../../office/hostname";
import { formatDatum } from "../../utils/format";

export function DauerauftraegePage() {
  const navigate = useNavigate();
  const { data: dauerauftraege, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["dauerauftraege"],
    queryFn: () => dauerauftraegeApi.list(),
  });
  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list() });
  const kundeNameById = new Map((kunden ?? []).map((k) => [k.id, k.name]));

  const office = istOfficeHost();

  return (
    <div className="space-y-4">
      {office ? (
        <h1 className="text-titel-mobil font-bold text-label">Dauer-Aufträge</h1>
      ) : (
        <FeldSeitenkopf
          titel="Dauer-Aufträge"
          aktionen={<RundKnopf icon={Plus} label="Neuer Dauer-Auftrag" to="/dauerauftraege/neu" primaer />}
        />
      )}
      <p className="text-sekundaer text-label2">
        Wiederkehrende Aufträge im Überblick – die daraus erzeugten Vorgänge erscheinen zusätzlich
        ganz normal im Feed.
      </p>

      {isLoading ? (
        <SkeletonList count={4} />
      ) : ladeFehler && !dauerauftraege ? (
        <FehlerZustand fehler={ladeFehler} was="Die Daueraufträge" onErneut={() => void neuLaden()} />
      ) : !dauerauftraege || dauerauftraege.length === 0 ? (
        <EmptyState
          icon={Repeat}
          text="Noch keine Dauer-Aufträge angelegt. Ein Dauer-Auftrag erzeugt wiederkehrende Vorgänge automatisch."
          action={
            <button type="button" onClick={() => navigate("/dauerauftraege/neu")} className={NEU_BUTTON_KLASSE}>
              + Neuer Dauer-Auftrag
            </button>
          }
        />
      ) : !office ? (
        <FeldKartenListe>
          {dauerauftraege.map((d, i) => (
            <FeldZeile
              key={d.id}
              kachel={<FeldKachel icon={Repeat} />}
              titel={d.titel}
              unter={`${kundeNameById.get(d.kunde_id) ?? "–"} · alle ${d.intervall_tage} Tage${
                d.naechste_faelligkeit_am ? ` · nächste Fälligkeit ${formatDatum(d.naechste_faelligkeit_am)}` : ""
              }${d.anzahl_ziele > 1 ? ` · ${d.anzahl_ziele} Anlagen` : ""}`}
              rechts={
                !d.aktiv ? (
                  <span className="rounded-[var(--radius-ap-pill)] border border-sep px-2 py-1 text-meta text-label">pausiert</span>
                ) : undefined
              }
              to={`/dauerauftraege/${d.id}`}
              last={i === dauerauftraege.length - 1}
            />
          ))}
        </FeldKartenListe>
      ) : (
        <div className="space-y-2">
          {dauerauftraege.map((d) => (
            <button
              key={d.id}
              onClick={() => navigate(`/dauerauftraege/${d.id}`)}
              className="btn-touch flex w-full items-center justify-between card-ap p-3 text-left"
            >
              <div>
                <div className="text-fliess font-medium text-label">
                  {d.titel}
                  {d.anzahl_ziele > 1 && (
                    <span className="ml-2 border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta font-normal text-label">
                      {d.anzahl_ziele} Anlagen
                    </span>
                  )}
                </div>
                <div className="text-sekundaer text-label2">
                  {kundeNameById.get(d.kunde_id) ?? "–"} · alle {d.intervall_tage} Tage
                  {d.naechste_faelligkeit_am && ` · nächste Fälligkeit ${d.naechste_faelligkeit_am}`}
                </div>
              </div>
              {!d.aktiv && (
                <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-1 text-sekundaer text-label">
                  pausiert
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {office && (
        <button
          onClick={() => navigate("/dauerauftraege/neu")}
          className={`${NEU_BUTTON_KLASSE} w-full`}
        >
          + Neuer Dauer-Auftrag
        </button>
      )}
    </div>
  );
}
