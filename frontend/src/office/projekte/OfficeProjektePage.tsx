import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CircleDot, FolderKanban, KanbanSquare, Plus, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { projekteApi } from "../../api/endpoints";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { filterAnwenden, sucheAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import type { FilterFeld } from "../../components/filter/typen";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { SkeletonList } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import type { Projekt } from "../../types";
import { SeitenKopf } from "../OfficeUi";
import { ProjekteTabelle } from "./ProjekteTabelle";

// Schlüssel = Spalten-Id der ProjekteTabelle (Kopf-Hervorhebung); "status" gehört zur Spalte "archiviert".
const FELDER: FilterFeld<Projekt>[] = [
  { key: "name", label: "Name", typ: "text", icon: FolderKanban, wert: (p) => p.name },
  {
    key: "archiviert",
    label: "Status",
    typ: "auswahl",
    icon: CircleDot,
    wert: (p) => (p.archiviert ? "archiviert" : "aktiv"),
    optionen: [
      { wert: "aktiv", label: "Aktiv" },
      { wert: "archiviert", label: "Archiviert" },
    ],
  },
  { key: "created_at", label: "Erstellt am", typ: "datum", icon: CalendarDays, wert: (p) => p.created_at },
];

/** Projektliste. Der Klick auf eine Zeile öffnet die Projektakte (`/projekte/P-0012`); die Kanban-Tafel und das
 * Detailpanel von früher sind dort in den Reitern Boards und Übersicht aufgegangen. */
export function OfficeProjektePage() {
  const uid = useId();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { hatRecht } = useAuth();
  const darfAnlegen = hatRecht("projekte", "erstellen");
  const zustand = useFilterZustand({ felder: FELDER });
  const [zeigeNeuesProjekt, setZeigeNeuesProjekt] = useState(false);
  const [neuerProjektName, setNeuerProjektName] = useState("");

  const { data: projekte, isLoading: projekteLaden, error: projekteFehler, refetch: projekteNeuLaden } = useQuery({
    queryKey: ["projekte"],
    queryFn: () => projekteApi.list(),
  });

  // Alte Deep-Links (?projekt=<id>&tab=zeitplan, z. B. aus Lesezeichen) führen auf die Akte.
  const [suchParams] = useSearchParams();
  useEffect(() => {
    const id = suchParams.get("projekt");
    if (!id) return;
    navigate(suchParams.get("tab") === "zeitplan" ? `/projekte/${id}/zeitplan` : `/projekte/${id}`, { replace: true });
  }, [suchParams, navigate]);

  const akteOeffnen = (p: Projekt) => navigate(`/projekte/${p.projektnummer ?? p.id}`);

  const projektErstellen = useMutation({
    mutationFn: () => projekteApi.create({ name: neuerProjektName.trim() }),
    onSuccess: (projekt) => {
      setZeigeNeuesProjekt(false);
      setNeuerProjektName("");
      void queryClient.invalidateQueries({ queryKey: ["projekte"] });
      akteOeffnen(projekt);
    },
  });
  // Ref statt isPending: zwei schnelle Klicks feuern beide, bevor React neu gerendert hat und `disabled` greift.
  const projektAnlegenLaeuft = useRef(false);
  const projektAnlegen = () => {
    if (!neuerProjektName.trim() || projektAnlegenLaeuft.current) return;
    projektAnlegenLaeuft.current = true;
    projektErstellen.mutate(undefined, { onSettled: () => (projektAnlegenLaeuft.current = false) });
  };

  // Die Projektliste wird vollständig geladen, daher genügt ein Client-Filter.
  const gefilterteProjekte = useMemo(
    () =>
      sucheAnwenden(
        filterAnwenden(projekte ?? [], zustand.bedingungen, FELDER),
        zustand.sucheVerzoegert,
        (p) => [p.name, p.projektnummer, p.projektleiter_name, p.archiviert ? "archiviert" : "aktiv"].filter(Boolean).join(" "),
      ),
    [projekte, zustand.bedingungen, zustand.sucheVerzoegert],
  );

  if (projekteLaden) return <SkeletonList count={4} />;
  if (projekteFehler && !projekte) {
    return (
      <div>
        <SeitenKopf titel="Projekte" />
        <FehlerZustand fehler={projekteFehler} was="Die Projekte" onErneut={() => void projekteNeuLaden()} />
      </div>
    );
  }

  return (
    <div>
      <SeitenKopf titel="Projekte" anzahl={gefilterteProjekte.length}>
        {darfAnlegen && (
          <button onClick={() => setZeigeNeuesProjekt(true)} className={NEU_BUTTON_KLASSE}>
            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
            Neues Projekt
          </button>
        )}
      </SeitenKopf>

      <FilterLeiste felder={FELDER} zustand={zustand} variante="office" suchPlatzhalter="Projekte suchen…" className="mb-4" />

      <AnlegenPanel offen={zeigeNeuesProjekt} titel="Neues Projekt" onClose={() => setZeigeNeuesProjekt(false)}>
        <form
          className="flex flex-col gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            projektAnlegen();
          }}
        >
          <div>
            <label htmlFor={`${uid}-0`} className="mb-1 block text-fliess font-medium text-label">
              Name<span aria-hidden="true" className="text-st-fehlt"> *</span>
            </label>
            <input
              id={`${uid}-0`}
              autoFocus
              value={neuerProjektName}
              onChange={(e) => setNeuerProjektName(e.target.value)}
              placeholder="z. B. Neubau Lagerhalle"
              className="field-ap"
            />
          </div>
          {projektErstellen.isError && <p role="alert" className="text-sekundaer text-st-fehlt">Das Projekt konnte nicht angelegt werden.</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setZeigeNeuesProjekt(false)} className="btn-touch btn-ap px-4">
              Abbrechen
            </button>
            <button type="submit" disabled={!neuerProjektName.trim() || projektErstellen.isPending} className={NEU_BUTTON_KLASSE}>
              Anlegen
            </button>
          </div>
        </form>
      </AnlegenPanel>

      {!projekte || projekte.length === 0 ? (
        <EmptyState
          icon={KanbanSquare}
          text="Noch kein Projekt angelegt. Projekte gliedern Aufträge, Aufgaben, Dateien und Bautagebuch eines Vorhabens."
          action={
            darfAnlegen ? (
              <button type="button" onClick={() => setZeigeNeuesProjekt(true)} className="btn-ap px-4 py-2 text-sekundaer">
                Neues Projekt
              </button>
            ) : undefined
          }
        />
      ) : gefilterteProjekte.length === 0 ? (
        <EmptyState
          icon={Search}
          text={zustand.sucheVerzoegert && zustand.bedingungen.length === 0 ? `Nichts gefunden für „${zustand.sucheVerzoegert}“` : "Keine Treffer für diese Filter"}
          action={
            <button type="button" onClick={zustand.zuruecksetzen} className="btn-ap px-4 py-2 text-sekundaer">
              Filter zurücksetzen
            </button>
          }
        />
      ) : (
        <ProjekteTabelle projekte={gefilterteProjekte} onZeileKlick={akteOeffnen} hervorgehoben={zustand.bedingungen.map((b) => b.feld)} />
      )}
    </div>
  );
}
