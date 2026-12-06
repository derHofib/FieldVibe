import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, CheckSquare, CircleDot, FolderKanban, KanbanSquare, Link2, LayoutList, List, ListTree, Plus, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { projekteApi, projektAufgabenApi } from "../../api/endpoints";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { FehlerZustand } from "../../components/FehlerZustand";
import { filterAnwenden, sucheAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import type { FilterFeld } from "../../components/filter/typen";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { useAuth } from "../../context/AuthContext";
import { Monogramm } from "../../components/apple/Monogramm";
import { EmptyState } from "../../components/EmptyState";
import { istUeberfaellig, tageSeit } from "../../config/vorgangDarstellung";
import type { Projekt, ProjektAufgabe, ProjektAufgabePrioritaet } from "../../types";
import { AnsichtUmschalter, SeitenKopf } from "../OfficeUi";
import { ProjektAufgabeDetailPanel } from "./ProjektAufgabeDetailPanel";
import { ProjektDetailPanel } from "./ProjektDetailPanel";
import { ProjekteTabelle } from "./ProjekteTabelle";
import { ProjektUebersicht } from "./ProjektUebersicht";
import { Select } from "../../components/apple/Select";
import { SkeletonList } from "../../components/Skeleton";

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

const PRIORITAET_BADGE: Record<ProjektAufgabePrioritaet, string> = {
  niedrig: "bg-fill text-label2",
  mittel: "bg-st-arbeit-bg text-st-arbeit",
  hoch: "bg-st-fehlt-bg text-st-fehlt",
};

const PRIORITAET_LABEL: Record<ProjektAufgabePrioritaet, string> = {
  niedrig: "Niedrig",
  mittel: "Mittel",
  hoch: "Hoch",
};

/** Asana-artiges Kanban fuer freie Projekte -- im Unterschied zu
 * `VorgaengeKanban` (Spalten = fester Vorgangs-Status) sind Spalten hier je
 * Projekt frei benennbar, und Aufgaben koennen optional auf einen Vorgang
 * verweisen (rein referenziell, siehe ProjektAufgabeDetailPanel). Reihenfolge
 * innerhalb einer Spalte ist bewusst nicht manuell sortierbar -- neue Karten
 * haengen sich unten an, wie im bestehenden VorgaengeKanban auch. */
const ANSICHT_UMSCHALTER = [
  { wert: "tabelle" as const, label: "Liste", icon: List },
  { wert: "uebersicht" as const, label: "Übersicht", icon: LayoutList },
  { wert: "kanban" as const, label: "Kanban", icon: KanbanSquare },
];

export function OfficeProjektePage() {
  const uid = useId();
  const queryClient = useQueryClient();
  // "Tabelle" (alle Projekte) ist der neue Standard-Einstieg -- Uebersicht/
  // Kanban bleiben fuer die Detailarbeit an einem einzelnen Projekt.
  const { hatRecht } = useAuth();
  const darfAnlegen = hatRecht("projekte", "erstellen");
  const zustand = useFilterZustand({ felder: FELDER });
  const [ansicht, setAnsicht] = useState<"tabelle" | "uebersicht" | "kanban">("tabelle");
  const [projektId, setProjektId] = useState<string | null>(null);
  const [projektPanel, setProjektPanel] = useState<Projekt | null>(null);
  const [zeigeNeuesProjekt, setZeigeNeuesProjekt] = useState(false);
  const [neuerProjektName, setNeuerProjektName] = useState("");
  const [neueSpalteName, setNeueSpalteName] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ aufgabe: ProjektAufgabe | null; spalteId?: string } | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  const { data: projekte, isLoading: projekteLaden, error: projekteFehler, refetch: projekteNeuLaden } = useQuery({
    queryKey: ["projekte"],
    queryFn: () => projekteApi.list(),
  });

  // Deep-Link aus Benachrichtigungen: ?projekt=<id>&tab=zeitplan oeffnet das
  // Detailpanel direkt im Zeitplan-Tab. Einmal verbrauchen, damit Schliessen wirkt.
  const [suchParams, setSuchParams] = useSearchParams();
  const [startTab, setStartTab] = useState<"zeitplan" | undefined>(undefined);
  useEffect(() => {
    const id = suchParams.get("projekt");
    if (!id || !projekte) return;
    const treffer = projekte.find((p) => p.id === id);
    if (treffer) {
      setStartTab(suchParams.get("tab") === "zeitplan" ? "zeitplan" : undefined);
      setProjektPanel(treffer);
    }
    // Nur die Deep-Link-Parameter entfernen: Filter (`f`/`q`) stehen in derselben URL.
    setSuchParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.delete("projekt");
        n.delete("tab");
        return n;
      },
      { replace: true },
    );
  }, [suchParams, projekte, setSuchParams]);

  const aktivesProjekt = projektId ?? projekte?.[0]?.id ?? null;

  const { data: spalten } = useQuery({
    queryKey: ["projekt-spalten", aktivesProjekt],
    queryFn: () => projekteApi.spalten(aktivesProjekt!),
    enabled: !!aktivesProjekt,
  });

  const { data: aufgaben } = useQuery({
    queryKey: ["projekt-aufgaben", aktivesProjekt],
    queryFn: () => projektAufgabenApi.list({ projekt_id: aktivesProjekt! }),
    enabled: !!aktivesProjekt,
  });

  const projektErstellen = useMutation({
    mutationFn: () => projekteApi.create({ name: neuerProjektName.trim() }),
    onSuccess: (projekt) => {
      setProjektId(projekt.id);
      setZeigeNeuesProjekt(false);
      setNeuerProjektName("");
      queryClient.invalidateQueries({ queryKey: ["projekte"] });
    },
  });
  // Gleiches Doppel-Submit-Risiko wie bei spalteAnlegen oben -- siehe Kommentar dort.
  const projektAnlegenLaeuft = useRef(false);
  const projektAnlegen = () => {
    if (!neuerProjektName.trim() || projektAnlegenLaeuft.current) return;
    projektAnlegenLaeuft.current = true;
    projektErstellen.mutate(undefined, { onSettled: () => (projektAnlegenLaeuft.current = false) });
  };

  const spalteErstellen = useMutation({
    mutationFn: (name: string) => projekteApi.createSpalte(aktivesProjekt!, name),
    onSuccess: () => {
      setNeueSpalteName(null);
      queryClient.invalidateQueries({ queryKey: ["projekt-spalten", aktivesProjekt] });
    },
  });
  // `spalteErstellen.isPending` allein reicht nicht als Doppel-Submit-Schutz:
  // zwei sehr schnelle Klicks koennen beide feuern, bevor React nach dem
  // ersten mutate()-Aufruf neu gerendert hat und `disabled` tatsaechlich
  // greift. Ref ist synchron, unabhaengig vom Render-Zyklus.
  const spalteAnlegenLaeuft = useRef(false);
  const spalteAnlegen = () => {
    const name = neueSpalteName?.trim();
    if (!name || spalteAnlegenLaeuft.current) return;
    spalteAnlegenLaeuft.current = true;
    spalteErstellen.mutate(name, { onSettled: () => (spalteAnlegenLaeuft.current = false) });
  };

  const spalteVerschieben = useMutation({
    mutationFn: ({ id, spalte_id }: { id: string; spalte_id: string }) =>
      projektAufgabenApi.update(id, { spalte_id }),
    onError: (err) => {
      setFehler(err instanceof ApiError ? err.message : "Aufgabe konnte nicht verschoben werden.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["projekt-aufgaben", aktivesProjekt] }),
  });

  // Die Projektliste wird vollständig geladen, daher genügt ein Client-Filter.
  const gefilterteProjekte = useMemo(
    () =>
      sucheAnwenden(
        filterAnwenden(projekte ?? [], zustand.bedingungen, FELDER),
        zustand.sucheVerzoegert,
        (p) => [p.name, p.archiviert ? "archiviert" : "aktiv"].join(" "),
      ),
    [projekte, zustand.bedingungen, zustand.sucheVerzoegert],
  );

  const leerProjekte = (
    <EmptyState
      icon={KanbanSquare}
      text="Noch kein Projekt angelegt. Projekte gliedern Aufgaben und Aufträge eines Vorhabens."
      action={
        darfAnlegen ? (
          <button type="button" onClick={() => setZeigeNeuesProjekt(true)} className="btn-ap px-4 py-2 text-sekundaer">
            Neues Projekt
          </button>
        ) : undefined
      }
    />
  );

  const nachSpalte = useMemo(() => {
    const gruppen = new Map<string, ProjektAufgabe[]>();
    // spalte_id ist im Typ nullable (private Aufgaben/Unteraufgaben), aber
    // diese Liste ist immer mit projekt_id gefiltert -- das Backend liefert
    // dort ausschliesslich eigenstaendige Kanban-Karten mit gesetzter Spalte.
    for (const a of aufgaben ?? []) {
      if (!a.spalte_id) continue;
      const liste = gruppen.get(a.spalte_id) ?? [];
      liste.push(a);
      gruppen.set(a.spalte_id, liste);
    }
    return gruppen;
  }, [aufgaben]);

  const handleDrop = (spalteId: string, aufgabeId: string) => {
    const aufgabe = aufgaben?.find((a) => a.id === aufgabeId);
    if (!aufgabe || aufgabe.spalte_id === spalteId) return;
    spalteVerschieben.mutate({ id: aufgabeId, spalte_id: spalteId });
  };

  if (projekteLaden) {
    return <SkeletonList count={4} />;
  }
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
      <SeitenKopf titel="Projekte" anzahl={ansicht === "tabelle" ? gefilterteProjekte.length : undefined}>
        {(ansicht === "tabelle" || aktivesProjekt) && (
          <AnsichtUmschalter wert={ansicht} optionen={ANSICHT_UMSCHALTER} onWechsel={setAnsicht} />
        )}
        {ansicht !== "tabelle" && projekte && projekte.length > 0 && (
          <Select className="w-auto" groesse="kompakt"
            value={aktivesProjekt ?? ""}
            onChange={(e) => setProjektId(e.target.value)}
          >
            {projekte.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
        {darfAnlegen && (
          <button onClick={() => setZeigeNeuesProjekt(true)} className={NEU_BUTTON_KLASSE}>
            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
            Neues Projekt
          </button>
        )}
      </SeitenKopf>

      {ansicht === "tabelle" && (
        <FilterLeiste felder={FELDER} zustand={zustand} variante="office" suchPlatzhalter="Projekte suchen…" className="mb-4" />
      )}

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
          {projektErstellen.isError && (
            <p role="alert" className="text-sekundaer text-st-fehlt">Das Projekt konnte nicht angelegt werden.</p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setZeigeNeuesProjekt(false)} className="btn-touch btn-ap px-4">
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={!neuerProjektName.trim() || projektErstellen.isPending}
              className={NEU_BUTTON_KLASSE}
            >
              Anlegen
            </button>
          </div>
        </form>
      </AnlegenPanel>

      {fehler && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-lg bg-st-fehlt-bg px-3 py-2 text-fliess text-st-fehlt">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" /> {fehler}
          </span>
          <button onClick={() => setFehler(null)} className="text-sekundaer underline">
            Ausblenden
          </button>
        </div>
      )}

      {ansicht === "tabelle" ? (
        !projekte || projekte.length === 0 ? (
          leerProjekte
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
          <ProjekteTabelle
            projekte={gefilterteProjekte}
            onZeileKlick={setProjektPanel}
            hervorgehoben={zustand.bedingungen.map((b) => b.feld)}
          />
        )
      ) : !aktivesProjekt ? (
        leerProjekte
      ) : ansicht === "uebersicht" ? (
        <ProjektUebersicht projektId={aktivesProjekt} />
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {(spalten ?? []).map((spalte) => {
            const karten = nachSpalte.get(spalte.id) ?? [];
            return (
              <div
                key={spalte.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const aufgabeId = e.dataTransfer.getData("text/plain");
                  if (aufgabeId) handleDrop(spalte.id, aufgabeId);
                }}
                className="w-72 shrink-0 rounded-[14px] bg-fill/70 px-2 py-2.5"
              >
                <div className="mb-2.5 flex items-center gap-2 px-1">
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-st-geplant-dot" />
                  <span className="min-w-0 truncate text-sekundaer font-semibold text-label">{spalte.name}</span>
                  <span className="text-meta text-label3 tabular-nums">{karten.length}</span>
                </div>

                <div className="min-h-[64px] space-y-2">
                  {karten.map((a) => {
                    const ueberfaellig = istUeberfaellig(a.faelligkeit_am);
                    const checklisteGesamt = a.checkliste.length;
                    const checklisteErledigt = a.checkliste.filter((p) => p.erledigt).length;
                    return (
                      <div
                        key={a.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", a.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        className="card-interactive card-ap w-full cursor-grab p-3"
                        // .card-ap setzt den Rahmen ausserhalb jedes @layer,
                        // siehe gleiche Begruendung in VorgaengeKanban.tsx.
                        style={ueberfaellig ? { borderColor: "var(--st-fehlt-dot)" } : undefined}
                      >
                        <button type="button" onClick={() => setPanel({ aufgabe: a })} className="block w-full text-left">
                          <p className="text-sekundaer font-semibold text-label">{a.titel}</p>
                          {a.vorgang_vorgangsnummer && (
                            <p className="mt-1 flex items-center gap-1 truncate text-meta text-label2">
                              <Link2 size={11} strokeWidth={2} aria-hidden="true" />
                              {a.vorgang_vorgangsnummer}
                            </p>
                          )}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className={`rounded-full px-2 py-0.5 text-meta font-semibold ${PRIORITAET_BADGE[a.prioritaet]}`}>
                              {PRIORITAET_LABEL[a.prioritaet]}
                            </span>
                            {ueberfaellig && a.faelligkeit_am && (
                              <span className="rounded-full bg-st-fehlt-bg px-2 py-0.5 text-meta font-semibold text-st-fehlt">
                                {tageSeit(a.faelligkeit_am)} Tage überfällig
                              </span>
                            )}
                            {checklisteGesamt > 0 && (
                              <span className="flex items-center gap-1 text-meta font-medium text-label2">
                                <CheckSquare size={11} strokeWidth={2} aria-hidden="true" />
                                {checklisteErledigt}/{checklisteGesamt}
                              </span>
                            )}
                            {!!a.unteraufgaben_gesamt && (
                              <span className="flex items-center gap-1 text-meta font-medium text-label2">
                                <ListTree size={11} strokeWidth={2} aria-hidden="true" />
                                {a.unteraufgaben_erledigt}/{a.unteraufgaben_gesamt}
                              </span>
                            )}
                          </div>
                          {a.zugewiesener_name && (
                            <div className="mt-1.5 flex items-center justify-end gap-2">
                              <span title={a.zugewiesener_name}>
                                <Monogramm name={a.zugewiesener_name} groesse={20} />
                              </span>
                            </div>
                          )}
                        </button>
                        {/* Tastatur-/Screenreader-Alternative zum Drag&Drop-Spaltenwechsel. */}
                        <label htmlFor={`projekt-spalte-${a.id}`} className="sr-only">
                          Spalte von „{a.titel}“ ändern
                        </label>
                        <Select className="mt-1.5 w-full" groesse="kompakt"
                          id={`projekt-spalte-${a.id}`}
                          value={a.spalte_id ?? ""}
                          onChange={(e) => handleDrop(e.target.value, a.id)}
                        >
                          {(spalten ?? []).map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                    );
                  })}

                  <button
                    onClick={() => setPanel({ aufgabe: null, spalteId: spalte.id })}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-meta font-medium text-label3 hover:bg-fill"
                  >
                    <Plus size={13} strokeWidth={2} aria-hidden="true" />
                    Aufgabe hinzufügen
                  </button>
                </div>
              </div>
            );
          })}

          <div className="w-64 shrink-0">
            {neueSpalteName === null ? (
              <button
                onClick={() => setNeueSpalteName("")}
                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-meta font-medium text-label3 hover:bg-fill"
              >
                <Plus size={13} strokeWidth={2} aria-hidden="true" />
                Spalte hinzufügen
              </button>
            ) : (
              <div className="card-ap flex items-center gap-1.5 p-1.5">
                <input
                  autoFocus
                  value={neueSpalteName}
                  disabled={spalteErstellen.isPending}
                  onChange={(e) => setNeueSpalteName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && spalteAnlegen()}
                  placeholder="Name der Spalte"
                  className="w-full border-none bg-transparent px-1 py-1 text-zeile text-label outline-none disabled:opacity-50"
                />
                <button
                  onClick={spalteAnlegen}
                  disabled={spalteErstellen.isPending}
                  className="shrink-0 rounded-md p-1 text-label3 hover:text-label disabled:opacity-50"
                >
                  <Plus size={14} strokeWidth={2} aria-hidden="true" />
                </button>
                <button
                  onClick={() => setNeueSpalteName(null)}
                  className="shrink-0 rounded-md p-1 text-label3 hover:text-st-fehlt"
                >
                  <X size={14} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {panel && aktivesProjekt && (
        <ProjektAufgabeDetailPanel
          projektId={aktivesProjekt}
          spalten={spalten ?? []}
          aufgabe={panel.aufgabe}
          vorbelegteSpalteId={panel.spalteId}
          onClose={() => setPanel(null)}
        />
      )}

      {projektPanel && (
        <ProjektDetailPanel
          projekt={projektPanel}
          startTab={startTab}
          onClose={() => setProjektPanel(null)}
          onKanbanOeffnen={() => {
            setProjektId(projektPanel.id);
            setAnsicht("kanban");
            setProjektPanel(null);
          }}
        />
      )}
    </div>
  );
}
