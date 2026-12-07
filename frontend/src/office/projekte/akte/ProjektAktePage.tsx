import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Upload, NotebookPen } from "lucide-react";
import { useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";

import { projekteApi } from "../../../api/endpoints";
import { projektAkteApi, type ProjektPhase } from "../../../api/projektAkte";
import { AktionsMenue } from "../../../components/AktionsMenue";
import { Monogramm } from "../../../components/apple/Monogramm";
import { ReiterLeiste } from "../../../components/apple/ReiterLeiste";
import { StatusPille } from "../../../components/apple/StatusPille";
import { VerknuepfungsLink } from "../../../components/apple/VerknuepfungsLink";
import { FehlerZustand } from "../../../components/FehlerZustand";
import { DetailSkeleton } from "../../../components/Skeleton";
import { useToast } from "../../../components/Toast";
import { useAuth } from "../../../context/AuthContext";
import { PROJEKT_PHASEN } from "../../../api/projektAkte";
import { AuftraegeReiter } from "./AuftraegeReiter";
import { BautagebuchReiter } from "./BautagebuchReiter";
import { BoardsReiter } from "./BoardsReiter";
import { BudgetReiter } from "./BudgetReiter";
import { DateienReiter } from "./DateienReiter";
import { PHASE_TOKEN, REITER_WERTE, zeitraumText, type AkteReiter } from "./akteDarstellung";
import { PhasenSchritte } from "./PhasenSchritte";
import { ProjektBearbeitenPanel } from "./ProjektBearbeitenPanel";
import { UebersichtReiter } from "./UebersichtReiter";
import { PlanReiter } from "./PlanReiter";

const NUMMER = /^P-\d+$/i;

/** Projektakte (Seitentyp 3 wie die Auftragsakte): Kopf mit Phase, Aktionen, Phasen-Schritten und sieben Reitern.
 * `/projekte/:nummerOderId` und `/projekte/:nummerOderId/:reiter`; die Nummer (P-0012) steht in der URL, die UUID
 * wird für alte Links ebenfalls akzeptiert. */
export function ProjektAktePage() {
  const { nummerOderId = "", reiter: reiterParam } = useParams<{ nummerOderId: string; reiter?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { hatRecht } = useAuth();
  const [bearbeiten, setBearbeiten] = useState(false);
  const dateiInput = useRef<HTMLInputElement>(null);

  const darfBearbeiten = hatRecht("projekte", "bearbeiten");
  const darfAuftragAnlegen = hatRecht("vorgaenge", "erstellen");
  const darfBudget = hatRecht("projekte", "budget_sehen");

  const { data: projekt, error, isLoading, refetch } = useQuery({
    queryKey: ["projekt-akte", nummerOderId],
    queryFn: () => (NUMMER.test(nummerOderId) ? projektAkteApi.byNummer(nummerOderId.toUpperCase()) : projekteApi.get(nummerOderId)),
    enabled: !!nummerOderId,
  });
  const projektId = projekt?.id;

  const { data: uebersicht } = useQuery({
    queryKey: ["projekt-uebersicht", projektId],
    queryFn: () => projektAkteApi.uebersicht(projektId!),
    enabled: !!projektId,
  });
  const { data: tagebuch } = useQuery({
    queryKey: ["projekt-bautagebuch", projektId],
    queryFn: () => projektAkteApi.bautagebuch(projektId!),
    enabled: !!projektId,
  });
  const { data: dateien } = useQuery({
    queryKey: ["projekt-dateien", projektId, "zaehler"],
    queryFn: () => projektAkteApi.dateien(projektId!, { nur_aktuell: true }),
    enabled: !!projektId,
    staleTime: 60_000,
  });

  const phaseSetzen = useMutation({
    mutationFn: (phase: ProjektPhase) => projekteApi.update(projektId!, { phase }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projekt-akte"] });
      void queryClient.invalidateQueries({ queryKey: ["projekte"] });
    },
  });
  const hochladen = useMutation({
    mutationFn: (datei: File) => projektAkteApi.dateiHochladen(projektId!, { datei, ordner: "" }),
    onSuccess: () => {
      toast.erfolg("Datei hochgeladen");
      void queryClient.invalidateQueries({ queryKey: ["projekt-dateien", projektId] });
      navigate(`/projekte/${nummerOderId}/dateien`);
    },
  });

  // Der Reiter hieß bis Etappe C "Zeitplan"; Lesezeichen und Benachrichtigungen verlinken ihn noch so.
  if (reiterParam === "zeitplan") return <Navigate to={`/projekte/${nummerOderId}/plan`} replace />;
  if (isLoading) return <DetailSkeleton />;
  if (error || !projekt) return <FehlerZustand fehler={error} was="Das Projekt" onErneut={() => void refetch()} />;

  const sichtbareReiter = REITER_WERTE.filter((r) => r !== "budget" || darfBudget);
  const reiter: AkteReiter = sichtbareReiter.find((r) => r === reiterParam) ?? "uebersicht";
  const waehle = (r: AkteReiter) => navigate(r === "uebersicht" ? `/projekte/${nummerOderId}` : `/projekte/${nummerOderId}/${r}`);

  const phase: ProjektPhase = projekt.phase ?? "umsetzung";
  const phasenLabel = PROJEKT_PHASEN.find((p) => p.wert === phase)?.label ?? phase;
  const zeitraum = zeitraumText(projekt.start_am, projekt.ende_am);
  const dateienAnzahl = dateien?.dateien.length;

  return (
    <div>
      <div className="mb-4">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 text-sekundaer text-label2">
          <button type="button" onClick={() => navigate("/projekte")} className="inline-flex items-center gap-1.5 hover:text-label">
            ← Projekte
          </button>
          <span className="text-label3" aria-hidden="true">/</span>
          <span className="font-medium tabular-nums">{projekt.projektnummer ?? "Projekt"}</span>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <StatusPille status={PHASE_TOKEN[phase]} label={phasenLabel} />
              {projekt.projektart && (
                <span className="inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-fill px-2.5 text-meta font-medium text-label2">
                  {projekt.projektart}
                </span>
              )}
              {projekt.projektleiter_name && (
                <span className="inline-flex items-center gap-1.5 text-sekundaer text-label2">
                  <Monogramm name={projekt.projektleiter_name} groesse={22} />
                  Projektleitung {projekt.projektleiter_name}
                </span>
              )}
              {projekt.archiviert && <StatusPille status="geplant" label="Archiviert" />}
            </div>
            <h1 className="ap-heading text-titel-desktop font-semibold text-label">{projekt.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-fliess text-label2">
              {projekt.kunde_id && projekt.kunde_name && <VerknuepfungsLink to={`/kunden/${projekt.kunde_id}`}>{projekt.kunde_name}</VerknuepfungsLink>}
              {projekt.standort_bezeichnung && <span>· {projekt.standort_bezeichnung}</span>}
              {zeitraum && <span>· {zeitraum}</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => waehle("bautagebuch")} className="btn-ap">
              <NotebookPen size={14} strokeWidth={1.75} aria-hidden="true" />
              Tagebuch
            </button>
            {darfBearbeiten && (
              <>
                <input
                  ref={dateiInput}
                  type="file"
                  className="hidden"
                  aria-label="Datei zum Projekt hochladen"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) hochladen.mutate(f);
                    e.target.value = "";
                  }}
                />
                <button type="button" disabled={hochladen.isPending} onClick={() => dateiInput.current?.click()} className="btn-ap">
                  <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
                  Datei
                </button>
              </>
            )}
            {darfAuftragAnlegen && (
              <button type="button" onClick={() => navigate(`/neu?projekt_id=${projekt.id}`)} className="btn-ap-primary">
                <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                Auftrag
              </button>
            )}
            {darfBearbeiten && (
              <AktionsMenue
                label="Weitere Aktionen"
                eintraege={[{ label: "Projekt bearbeiten", icon: Pencil, onClick: () => setBearbeiten(true) }]}
              />
            )}
          </div>
        </div>
      </div>

      <PhasenSchritte
        phase={phase}
        darfSetzen={darfBearbeiten && !phaseSetzen.isPending}
        onWaehle={(p) => phaseSetzen.mutate(p)}
        className="mb-4"
      />

      <ReiterLeiste
        ariaLabel="Projekt"
        className="mb-4"
        aktiv={reiter}
        onWaehle={waehle}
        reiter={[
          { wert: "uebersicht", label: "Übersicht" },
          { wert: "plan", label: "Plan" },
          { wert: "auftraege", label: "Aufträge", zaehler: uebersicht?.auftraege.gesamt },
          { wert: "boards", label: "Boards", zaehler: uebersicht?.aufgaben.boards },
          { wert: "dateien", label: "Dateien", zaehler: dateienAnzahl },
          ...(darfBudget ? [{ wert: "budget" as const, label: "Budget" }] : []),
          { wert: "bautagebuch", label: "Bautagebuch", zaehler: tagebuch?.length },
        ]}
      />

      <div role="tabpanel" aria-label={reiter}>
        {reiter === "uebersicht" && <UebersichtReiter projekt={projekt} onReiter={waehle} />}
        {reiter === "auftraege" && <AuftraegeReiter projekt={projekt} />}
        {reiter === "boards" && <BoardsReiter projekt={projekt} />}
        {reiter === "plan" && <PlanReiter projekt={projekt} />}
        {reiter === "dateien" && <DateienReiter projekt={projekt} />}
        {reiter === "budget" && darfBudget && <BudgetReiter projekt={projekt} />}
        {reiter === "bautagebuch" && <BautagebuchReiter projekt={projekt} />}
      </div>

      {bearbeiten && <ProjektBearbeitenPanel projekt={projekt} onClose={() => setBearbeiten(false)} />}
    </div>
  );
}
