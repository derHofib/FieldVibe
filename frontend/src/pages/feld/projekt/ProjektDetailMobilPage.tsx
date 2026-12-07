import { useQuery } from "@tanstack/react-query";
import { CalendarRange, ChevronLeft, Layers, MoreHorizontal } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";

import { projekteApi } from "../../../api/endpoints";
import { ApiError } from "../../../api/client";
import { PROJEKT_PHASEN, projektAkteApi } from "../../../api/projektAkte";
import { AktionsMenue } from "../../../components/AktionsMenue";
import { FilterChip } from "../../../components/apple/FilterChip";
import { StatusPille } from "../../../components/apple/StatusPille";
import { FehlerZustand } from "../../../components/FehlerZustand";
import { FeldSeitenkopf } from "../../../components/feld/FeldSeitenkopf";
import { DetailSkeleton } from "../../../components/Skeleton";
import { useAuth } from "../../../context/AuthContext";
import { PHASE_TOKEN } from "../../../office/projekte/akte/akteDarstellung";
import { ProjektAufgabenMobil, useEigeneKarten } from "./ProjektAufgabenMobil";
import { ProjektPlaeneMobil } from "./ProjektPlaeneMobil";
import { ProjektTagebuchMobil } from "./ProjektTagebuchMobil";
import { ProjektUebersichtMobil } from "./ProjektUebersichtMobil";
import { reiterAusSegment, type FeldReiter } from "./projektLogik";
import { usePlaene } from "./usePlaene";

const NUMMER = /^P-\d+$/i;
const SEGMENT: Record<FeldReiter, string> = { uebersicht: "", plaene: "/plaene", aufgaben: "/aufgaben", tagebuch: "/tagebuch" };

/** Projektseite der Feld-App (`/projekte/:nummerOderId[/:reiter]`): Kopf mit Phase, Nummer, Kunde und Projektleitung,
 * darunter die Chips Übersicht · Pläne · Aufgaben · Tagebuch. Auch ohne projekte.sehen lesbar, sofern der Nutzer im Projekt
 * mitarbeitet -- das Backend liefert dann nur Feld-Daten, sonst 404. */
export function ProjektDetailMobilPage() {
  const { nummerOderId = "", reiter: reiterParam } = useParams<{ nummerOderId: string; reiter?: string }>();
  const navigate = useNavigate();
  const { hatRecht } = useAuth();
  const darfZeitplan = hatRecht("projekte", "sehen") || hatRecht("projekte", "zeitplan_sehen");

  const { data: projekt, error, isLoading, refetch } = useQuery({
    queryKey: ["projekt-akte", nummerOderId],
    queryFn: () => (NUMMER.test(nummerOderId) ? projektAkteApi.byNummer(nummerOderId.toUpperCase()) : projekteApi.get(nummerOderId)),
    enabled: !!nummerOderId,
    retry: (n, e) => !(e instanceof ApiError && (e.status === 403 || e.status === 404)) && n < 2,
  });
  const plaene = usePlaene(projekt?.id);
  const karten = useEigeneKarten(projekt?.id);

  if (isLoading) return <DetailSkeleton />;
  if (error || !projekt) return <FehlerZustand fehler={error} was="Das Projekt" onErneut={() => void refetch()} />;

  const reiter = reiterAusSegment(reiterParam);
  const waehle = (r: FeldReiter) => navigate(`/projekte/${nummerOderId}${SEGMENT[r]}`, { replace: true });
  const phase = projekt.phase ?? "umsetzung";
  const phasenLabel = PROJEKT_PHASEN.find((p) => p.wert === phase)?.label ?? phase;
  const offeneKarten = (karten.data ?? []).filter((k) => !k.erledigt_am).length;
  const unter = [projekt.kunde_name, projekt.projektleiter_name ? `PL ${projekt.projektleiter_name}` : null].filter(Boolean).join(" · ");

  return (
    <div className="space-y-3 px-1">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => navigate("/projekte")} className="btn-touch inline-flex items-center gap-1 text-fliess text-label2">
          <ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" /> Projekte
        </button>
        <AktionsMenue
          label="Weitere Aktionen"
          touch
          ausloeser={() => (
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-card text-label shadow-card">
              <MoreHorizontal size={20} strokeWidth={1.75} aria-hidden="true" />
            </span>
          )}
          eintraege={[
            ...(darfZeitplan ? [{ label: "Zeitplan", icon: CalendarRange, onClick: () => navigate(`/projekte/${projekt.id}/zeitplan`) }] : []),
            { label: "Einsätze im Feed", icon: Layers, onClick: () => navigate(`/feed?projekt_id=${projekt.id}`) },
          ]}
        />
      </div>

      <FeldSeitenkopf
        ueber={
          <span className="flex items-center gap-2">
            <StatusPille groesse="feld" status={PHASE_TOKEN[phase]} label={phasenLabel} />
            <span className="tabular-nums text-label3">{projekt.projektnummer}</span>
          </span>
        }
        titel={projekt.name}
      />
      {unter && <p className="text-fliess text-label2">{unter}</p>}

      <div role="group" aria-label="Projektbereiche" className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <FilterChip groesse="feld" label="Übersicht" aktiv={reiter === "uebersicht"} onClick={() => waehle("uebersicht")} />
        <FilterChip groesse="feld" label="Pläne" anzahl={plaene.dateien.length} aktiv={reiter === "plaene"} onClick={() => waehle("plaene")} />
        <FilterChip groesse="feld" label="Aufgaben" anzahl={offeneKarten} aktiv={reiter === "aufgaben"} onClick={() => waehle("aufgaben")} />
        <FilterChip groesse="feld" label="Tagebuch" aktiv={reiter === "tagebuch"} onClick={() => waehle("tagebuch")} />
      </div>

      {reiter === "uebersicht" && <ProjektUebersichtMobil projektId={projekt.id} plaene={plaene} onReiter={waehle} />}
      {reiter === "plaene" && <ProjektPlaeneMobil projektId={projekt.id} plaene={plaene} />}
      {reiter === "aufgaben" && <ProjektAufgabenMobil projektId={projekt.id} />}
      {reiter === "tagebuch" && <ProjektTagebuchMobil projektId={projekt.id} />}
    </div>
  );
}
