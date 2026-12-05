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
import { StatusPille } from "../../components/apple/StatusPille";
import { istOfficeHost } from "../../office/hostname";
import { SortierbareTabelle, type Spalte } from "../../office/SortierbareTabelle";
import { SeitenKopf } from "../../office/OfficeUi";
import type { Dauerauftrag } from "../../types";
import { formatDatum } from "../../utils/format";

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
      { key: "titel", label: "Titel", haupt: true, render: (d) => d.titel, sortWert: (d) => d.titel },
      { key: "kunde", label: "Kunde", render: (d) => kundeNameById.get(d.kunde_id) ?? "–", sortWert: (d) => kundeNameById.get(d.kunde_id) ?? "" },
      { key: "ziele", label: "Anlagen", align: "rechts", render: (d) => d.anzahl_ziele, sortWert: (d) => d.anzahl_ziele },
      { key: "intervall", label: "Intervall", render: (d) => `alle ${d.intervall_tage} Tage`, sortWert: (d) => d.intervall_tage },
      {
        key: "faellig",
        label: "Nächste Fälligkeit",
        render: (d) => (d.naechste_faelligkeit_am ? new Date(d.naechste_faelligkeit_am).toLocaleDateString("de-DE") : "–"),
        sortWert: (d) => d.naechste_faelligkeit_am ?? "",
      },
      {
        key: "status",
        label: "Status",
        render: (d) => (d.aktiv ? <StatusPille status="erledigt" label="Aktiv" /> : <StatusPille status="geplant" label="Pausiert" />),
        sortWert: (d) => (d.aktiv ? 0 : 1),
      },
    ];
    return (
      <div>
        <SeitenKopf
          titel="Daueraufträge"
          anzahl={dauerauftraege?.length}
          untertitel="Wiederkehrende Aufträge im Überblick. Die daraus erzeugten Aufträge erscheinen zusätzlich ganz normal in der Auftragsliste."
        >
          <button type="button" onClick={() => navigate("/dauerauftraege/neu")} className="btn-ap-primary">
            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
            Neuer Dauerauftrag
          </button>
        </SeitenKopf>
        {isLoading ? (
          <SkeletonList count={4} />
        ) : ladeFehler && !dauerauftraege ? (
          <FehlerZustand fehler={ladeFehler} was="Die Daueraufträge" onErneut={() => void neuLaden()} />
        ) : !dauerauftraege || dauerauftraege.length === 0 ? (
          <EmptyState
            icon={Repeat}
            text="Noch keine Dauer-Aufträge angelegt. Ein Dauer-Auftrag erzeugt wiederkehrende Aufträge automatisch."
          />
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
      <FeldSeitenkopf
        titel="Dauer-Aufträge"
        aktionen={<RundKnopf icon={Plus} label="Neuer Dauer-Auftrag" to="/dauerauftraege/neu" primaer />}
      />
      <p className="text-sekundaer text-label2">
        Wiederkehrende Aufträge im Überblick – die daraus erzeugten Aufträge erscheinen zusätzlich
        ganz normal im Feed.
      </p>

      {isLoading ? (
        <SkeletonList count={4} />
      ) : ladeFehler && !dauerauftraege ? (
        <FehlerZustand fehler={ladeFehler} was="Die Daueraufträge" onErneut={() => void neuLaden()} />
      ) : !dauerauftraege || dauerauftraege.length === 0 ? (
        <EmptyState
          icon={Repeat}
          text="Noch keine Dauer-Aufträge angelegt. Ein Dauer-Auftrag erzeugt wiederkehrende Aufträge automatisch."
          action={
            <button type="button" onClick={() => navigate("/dauerauftraege/neu")} className={NEU_BUTTON_KLASSE}>
              + Neuer Dauer-Auftrag
            </button>
          }
        />
      ) : (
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
      )}
    </div>
  );
}
