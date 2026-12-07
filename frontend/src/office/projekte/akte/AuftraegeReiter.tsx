import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { projektAkteApi, type ProjektAuftrag, type ZuordenbarerAuftrag } from "../../../api/projektAkte";
import { Karte } from "../../../components/apple/Karte";
import { SegmentedControl } from "../../../components/apple/SegmentedControl";
import { Sheet } from "../../../components/apple/Sheet";
import { StatusPille } from "../../../components/apple/StatusPille";
import { EmptyState } from "../../../components/EmptyState";
import { SkeletonList } from "../../../components/Skeleton";
import { useAuth } from "../../../context/AuthContext";
import type { AuftragStatus, Projekt } from "../../../types";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken } from "../../../utils/verknuepfung";
import { AUFTRAG_STATUS_REIHENFOLGE } from "../../auftraege/auftragDarstellung";
import { datumKurz, geld, stundenText } from "./akteDarstellung";

type Ansicht = "liste" | "kanban" | "zeitachse";

function Fortschrittsbalken({ erledigt, gesamt }: { erledigt: number; gesamt: number }) {
  const anteil = gesamt > 0 ? (erledigt / gesamt) * 100 : 0;
  return (
    <span aria-hidden="true" className="block h-[5px] w-[72px] overflow-hidden rounded-[9px] bg-fill2">
      <span className="block h-full rounded-[9px] bg-tint-solid" style={{ width: `${anteil}%` }} />
    </span>
  );
}

function ZuordnenSheet({ projekt, onClose }: { projekt: Projekt; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [gewaehlt, setGewaehlt] = useState<string[]>([]);
  const { data, isLoading } = useQuery({ queryKey: ["projekt-auftraege-zuordenbar", projekt.id], queryFn: () => projektAkteApi.zuordenbareAuftraege(projekt.id) });
  const zuordnen = useMutation({
    meta: { erfolg: "Aufträge zugeordnet" },
    mutationFn: () => projektAkteApi.auftraegeZuordnen(projekt.id, gewaehlt),
    onSuccess: () => {
      for (const k of ["projekt-auftraege", "projekt-uebersicht", "projekt-budget", "projekte"]) void queryClient.invalidateQueries({ queryKey: [k] });
      onClose();
    },
  });
  const umschalten = (id: string) => setGewaehlt((g) => (g.includes(id) ? g.filter((x) => x !== id) : [...g, id]));
  const zeile = (a: ZuordenbarerAuftrag) => (
    <li key={a.id}>
      <label className="flex cursor-pointer items-center gap-3 rounded-[10px] px-2 py-2 text-fliess hover:bg-fill">
        <input type="checkbox" className="h-4 w-4" checked={gewaehlt.includes(a.id)} onChange={() => umschalten(a.id)} />
        <span className="w-16 shrink-0 tabular-nums text-label2">{a.auftragsnummer}</span>
        <span className="min-w-0 flex-1 truncate text-label">{a.titel}</span>
        <span className="shrink-0 text-meta text-label2">{a.kunde_name}</span>
      </label>
    </li>
  );
  const gleicherKunde = (data ?? []).filter((a) => a.kunde_id && a.kunde_id === projekt.kunde_id);
  const uebrige = (data ?? []).filter((a) => !(a.kunde_id && a.kunde_id === projekt.kunde_id));
  return (
    <Sheet
      offen
      onClose={onClose}
      titel="Auftrag zuordnen"
      links={<button type="button" onClick={onClose} className="btn-ap-ghost">Abbrechen</button>}
      rechts={
        <button type="button" disabled={gewaehlt.length === 0 || zuordnen.isPending} onClick={() => zuordnen.mutate()} className="btn-ap-primary">
          {gewaehlt.length > 0 ? `${gewaehlt.length} zuordnen` : "Zuordnen"}
        </button>
      }
    >
      <div className="p-4">
        <p className="mb-3 text-sekundaer text-label2">Aufträge ohne Projekt. Die Einsätze der Aufträge ziehen mit ins Projekt.</p>
        {isLoading ? (
          <SkeletonList count={3} />
        ) : (data ?? []).length === 0 ? (
          <p className="text-fliess text-label2">Es gibt keine Aufträge ohne Projekt.</p>
        ) : (
          <>
            {gleicherKunde.length > 0 && (
              <>
                <h3 className="mb-1 text-meta font-semibold text-label3">Gleicher Kunde</h3>
                <ul className="mb-3">{gleicherKunde.map(zeile)}</ul>
              </>
            )}
            {uebrige.length > 0 && (
              <>
                {gleicherKunde.length > 0 && <h3 className="mb-1 text-meta font-semibold text-label3">Weitere</h3>}
                <ul>{uebrige.map(zeile)}</ul>
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

function ListeAnsicht({ auftraege, summen }: { auftraege: ProjektAuftrag[]; summen: NonNullable<ReturnType<typeof useAntwort>["data"]>["summen"] }) {
  const navigate = useNavigate();
  const [offen, setOffen] = useState<Record<string, boolean>>({});
  return (
    <Karte innen={false} className="overflow-x-auto">
      <table className="w-full border-collapse text-fliess">
        <thead>
          <tr className="border-b-[0.5px] border-sep text-left text-meta font-medium text-label2">
            <th scope="col" className="w-8 px-3 py-2"><span className="sr-only">Einsätze</span></th>
            <th scope="col" className="px-2 py-2">Auftrag</th>
            <th scope="col" className="px-2 py-2">Status</th>
            <th scope="col" className="px-2 py-2">Einsätze</th>
            <th scope="col" className="px-2 py-2 text-right">Zeit</th>
            <th scope="col" className="px-2 py-2">Nächster Termin</th>
            <th scope="col" className="px-2 py-2 text-right">Auftragswert</th>
            <th scope="col" className="px-3 py-2 text-right">Abgerechnet</th>
          </tr>
        </thead>
        <tbody>
          {auftraege.map((a) => {
            const auf = !!offen[a.id];
            return (
              <Fragment key={a.id}>
                <tr className="border-b-[0.5px] border-sep hover:bg-fill">
                  <td className="px-3 py-2">
                    <button type="button" aria-expanded={auf} aria-label={`Einsätze von ${a.auftragsnummer ?? a.titel} ${auf ? "einklappen" : "aufklappen"}`} onClick={() => setOffen((o) => ({ ...o, [a.id]: !auf }))} className="rounded-md p-0.5 text-label2 hover:text-label">
                      {auf ? <ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" /> : <ChevronRight size={15} strokeWidth={1.75} aria-hidden="true" />}
                    </button>
                  </td>
                  <td className="px-2 py-2">
                    <button type="button" onClick={() => navigate(`/auftraege/${a.id}`)} className="flex min-w-0 items-baseline gap-2 text-left">
                      <span className="shrink-0 tabular-nums text-label2">{a.auftragsnummer}</span>
                      <span className="truncate font-medium text-label">{a.titel}</span>
                      {a.ist_nachtrag && <span className="shrink-0 rounded-[6px] bg-fill px-1.5 text-meta text-label2">Nachtrag</span>}
                    </button>
                  </td>
                  <td className="px-2 py-2"><StatusPille status={auftragStatusZuToken(a.status)} label={AUFTRAG_STATUS_LABEL[a.status] ?? a.status} /></td>
                  <td className="px-2 py-2">
                    <span className="flex items-center gap-2"><span className="tabular-nums text-label2">{a.einsaetze_erledigt ?? 0} / {a.einsaetze_gesamt ?? a.einsaetze.length}</span><Fortschrittsbalken erledigt={a.einsaetze_erledigt ?? 0} gesamt={a.einsaetze_gesamt ?? a.einsaetze.length} /></span>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-label2">{stundenText(a.zeit_minuten)} Std.</td>
                  <td className="px-2 py-2 tabular-nums text-label2">{a.naechster_termin ? datumKurz(a.naechster_termin.start_at) : "–"}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-label">{geld(a.auftragswert)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-label">{geld(a.abgerechnet)}</td>
                </tr>
                {auf &&
                  a.einsaetze.map((e) => (
                    <tr key={e.id} className="border-b-[0.5px] border-sep bg-fill/50 text-sekundaer">
                      <td />
                      <td className="px-2 py-1.5"><span className="mr-2 tabular-nums text-label2">{e.vorgangsnummer}</span><span className="text-label">{e.titel}</span></td>
                      <td className="px-2 py-1.5 text-label2">{e.status}</td>
                      <td className="px-2 py-1.5 text-label2">{e.zugewiesener_name ?? "–"}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-label2">{stundenText(e.zeit_minuten)} Std.</td>
                      <td className="px-2 py-1.5 tabular-nums text-label2">{e.naechster_termin_start ? datumKurz(e.naechster_termin_start) : "–"}</td>
                      <td colSpan={2} />
                    </tr>
                  ))}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="text-fliess font-semibold text-label">
            <td />
            <td className="px-2 py-2.5">Projekt gesamt</td>
            <td />
            <td className="px-2 py-2.5 tabular-nums">{summen.einsaetze_erledigt} / {summen.einsaetze_gesamt}</td>
            <td className="px-2 py-2.5 text-right tabular-nums">{stundenText(summen.zeit_minuten)} Std.</td>
            <td />
            <td className="px-2 py-2.5 text-right tabular-nums">{geld(summen.auftragswert)}</td>
            <td className="px-3 py-2.5 text-right tabular-nums">{geld(summen.abgerechnet)}</td>
          </tr>
        </tfoot>
      </table>
    </Karte>
  );
}

function KanbanAnsicht({ auftraege }: { auftraege: ProjektAuftrag[] }) {
  const navigate = useNavigate();
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {AUFTRAG_STATUS_REIHENFOLGE.map((status: AuftragStatus) => {
        const karten = auftraege.filter((a) => a.status === status);
        return (
          <section key={status} aria-label={AUFTRAG_STATUS_LABEL[status]} className="min-w-0 rounded-[14px] bg-fill/70 p-2">
            <h3 className="mb-2 flex items-center gap-2 px-1 text-sekundaer font-semibold text-label">
              {AUFTRAG_STATUS_LABEL[status]} <span className="text-meta font-normal text-label3">{karten.length}</span>
            </h3>
            <ul className="space-y-2">
              {karten.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => navigate(`/auftraege/${a.id}`)} className="card-ap card-interactive block w-full p-3 text-left">
                    <span className="text-meta tabular-nums text-label2">{a.auftragsnummer}</span>
                    <span className="mt-0.5 block text-sekundaer font-semibold text-label">{a.titel}</span>
                    <span className="mt-1.5 flex items-center justify-between text-meta text-label2">
                      <span>{a.einsaetze_erledigt ?? 0} / {a.einsaetze_gesamt ?? a.einsaetze.length} Einsätze</span>
                      <span className="tabular-nums">{geld(a.auftragswert)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function ZeitachseAnsicht({ auftraege }: { auftraege: ProjektAuftrag[] }) {
  const navigate = useNavigate();
  // Zeitraum je Auftrag = erster bis letzter Einsatztermin; Aufträge ohne Termin stehen unten ohne Balken.
  const zeilen = useMemo(
    () =>
      auftraege.map((a) => {
        const tage = [...a.einsaetze.map((e) => e.naechster_termin_start), a.naechster_termin?.start_at].filter((t): t is string => !!t).map((t) => Date.parse(t.slice(0, 10)));
        return { a, von: tage.length ? Math.min(...tage) : null, bis: tage.length ? Math.max(...tage) : null };
      }),
    [auftraege],
  );
  const alle = zeilen.flatMap((z) => (z.von != null && z.bis != null ? [z.von, z.bis] : []));
  const min = alle.length ? Math.min(...alle) : 0;
  const max = alle.length ? Math.max(...alle) : 0;
  const spanne = Math.max(max - min, 86_400_000);
  return (
    <Karte>
      {alle.length === 0 ? (
        <p className="text-fliess text-label2">Noch keine Einsatztermine geplant.</p>
      ) : (
        <ul className="space-y-2">
          {zeilen.map(({ a, von, bis }) => (
            <li key={a.id} className="grid grid-cols-[minmax(160px,260px)_1fr] items-center gap-3 text-fliess">
              <button type="button" onClick={() => navigate(`/auftraege/${a.id}`)} className="flex min-w-0 items-baseline gap-2 text-left">
                <span className="shrink-0 tabular-nums text-label2">{a.auftragsnummer}</span>
                <span className="truncate text-label">{a.titel}</span>
              </button>
              <div className="relative h-5 rounded-[6px] bg-fill">
                {von != null && bis != null ? (
                  <div
                    role="img"
                    aria-label={`${a.titel}: ${datumKurz(new Date(von).toISOString())} bis ${datumKurz(new Date(bis).toISOString())}`}
                    className="absolute top-0 h-5 rounded-[6px] bg-tint-solid"
                    style={{ left: `${((von - min) / spanne) * 100}%`, width: `max(6px, ${((bis - von) / spanne) * 100}%)` }}
                  />
                ) : (
                  <span className="px-2 text-meta text-label3">kein Termin</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {alle.length > 0 && (
        <p className="mt-3 flex justify-between text-meta text-label3">
          <span>{datumKurz(new Date(min).toISOString())}</span>
          <span>{datumKurz(new Date(max).toISOString())}</span>
        </p>
      )}
    </Karte>
  );
}

function useAntwort(projektId: string) {
  return useQuery({ queryKey: ["projekt-auftraege", projektId], queryFn: () => projektAkteApi.auftraege(projektId) });
}

export function AuftraegeReiter({ projekt }: { projekt: Projekt }) {
  const navigate = useNavigate();
  const { hatRecht } = useAuth();
  const [ansicht, setAnsicht] = useState<Ansicht>("liste");
  const [zuordnen, setZuordnen] = useState(false);
  const { data, isLoading } = useAntwort(projekt.id);
  const darfBearbeiten = hatRecht("projekte", "bearbeiten");

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          ariaLabel="Ansicht der Aufträge"
          wert={ansicht}
          onChange={setAnsicht}
          optionen={[
            { wert: "liste", label: "Liste" },
            { wert: "kanban", label: "Kanban" },
            { wert: "zeitachse", label: "Zeitachse" },
          ]}
        />
        <div className="flex items-center gap-2">
          {darfBearbeiten && (
            <button type="button" onClick={() => setZuordnen(true)} className="btn-ap">Auftrag zuordnen</button>
          )}
          {hatRecht("vorgaenge", "erstellen") && (
            <button type="button" onClick={() => navigate(`/neu?projekt_id=${projekt.id}`)} className="btn-ap-primary">
              <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
              Auftrag
            </button>
          )}
        </div>
      </div>
      {isLoading || !data ? (
        <SkeletonList count={4} />
      ) : data.auftraege.length === 0 ? (
        <EmptyState icon={Plus} text="Noch keine Aufträge im Projekt. Lege einen neuen an oder ordne bestehende zu." />
      ) : ansicht === "liste" ? (
        <ListeAnsicht auftraege={data.auftraege} summen={data.summen} />
      ) : ansicht === "kanban" ? (
        <KanbanAnsicht auftraege={data.auftraege} />
      ) : (
        <ZeitachseAnsicht auftraege={data.auftraege} />
      )}
      {zuordnen && <ZuordnenSheet projekt={projekt} onClose={() => setZuordnen(false)} />}
    </div>
  );
}
