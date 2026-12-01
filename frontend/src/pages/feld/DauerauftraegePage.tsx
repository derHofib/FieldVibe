import { useQuery } from "@tanstack/react-query";
import { Plus, Repeat } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { dauerauftraegeApi, kundenApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { SkeletonList } from "../../components/Skeleton";
import { StatusPille } from "../../components/apple/StatusPille";
import { istOfficeHost } from "../../office/hostname";
import { SeitenKopf } from "../../office/OfficeUi";
import { SortierbareTabelle, type Spalte } from "../../office/SortierbareTabelle";
import type { Dauerauftrag } from "../../types";

export function DauerauftraegePage() {
  const navigate = useNavigate();
  const { data: dauerauftraege, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["dauerauftraege"],
    queryFn: () => dauerauftraegeApi.list(),
  });
  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list() });
  const kundeNameById = new Map((kunden ?? []).map((k) => [k.id, k.name]));

  if (istOfficeHost()) {
    const spalten: Spalte<Dauerauftrag>[] = [
      {
        key: "titel",
        label: "Titel",
        haupt: true,
        sortWert: (d) => d.titel,
        render: (d) => (
          <>
            {d.titel}
            {d.anzahl_ziele > 1 && <span className="ml-2 text-meta font-normal text-label3">{d.anzahl_ziele} Anlagen</span>}
          </>
        ),
      },
      { key: "kunde", label: "Kunde", sortWert: (d) => kundeNameById.get(d.kunde_id) ?? "", render: (d) => kundeNameById.get(d.kunde_id) ?? "–" },
      { key: "intervall", label: "Intervall", sortWert: (d) => d.intervall_tage, render: (d) => `alle ${d.intervall_tage} Tage` },
      {
        key: "faellig",
        label: "Nächste Fälligkeit",
        sortWert: (d) => d.naechste_faelligkeit_am ?? "",
        render: (d) => (d.naechste_faelligkeit_am ? new Date(d.naechste_faelligkeit_am).toLocaleDateString("de-DE") : "–"),
      },
      {
        key: "status",
        label: "Status",
        render: (d) => <StatusPille status={d.aktiv ? "erledigt" : "geplant"} label={d.aktiv ? "Aktiv" : "Pausiert"} />,
      },
    ];
    return (
      <div>
        <SeitenKopf
          titel="Dauer-Aufträge"
          anzahl={dauerauftraege?.length}
          untertitel="Wiederkehrende Aufträge im Überblick – die daraus erzeugten Vorgänge erscheinen zusätzlich ganz normal bei den Vorgängen."
        >
          <button type="button" onClick={() => navigate("/dauerauftraege/neu")} className="btn-ap-primary px-3 text-sekundaer">
            <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Neuer Dauer-Auftrag
          </button>
        </SeitenKopf>
        {isLoading ? (
          <SkeletonList count={4} />
        ) : ladeFehler && !dauerauftraege ? (
          <FehlerZustand fehler={ladeFehler} was="Die Daueraufträge" onErneut={() => void neuLaden()} />
        ) : !dauerauftraege || dauerauftraege.length === 0 ? (
          <EmptyState icon={Repeat} text="Noch keine Dauer-Aufträge angelegt. Ein Dauer-Auftrag erzeugt wiederkehrende Vorgänge automatisch." />
        ) : (
          <SortierbareTabelle
            zeilen={dauerauftraege}
            spalten={spalten}
            zeilenKey={(d) => d.id}
            onWaehlen={(d) => navigate(`/dauerauftraege/${d.id}`)}
            startSortierung={{ key: "faellig" }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-titel-mobil font-bold text-label">Dauer-Aufträge</h1>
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

      <button
        onClick={() => navigate("/dauerauftraege/neu")}
        className={`${NEU_BUTTON_KLASSE} w-full`}
      >
        + Neuer Dauer-Auftrag
      </button>
    </div>
  );
}
