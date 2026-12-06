import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, Layers, Plus, Settings2, X } from "lucide-react";
import { useMemo, useState } from "react";

import { projektAkteApi, type BoardEtikett, type KanbanBoardKurz } from "../../../api/projektAkte";
import { FilterChip } from "../../../components/apple/FilterChip";
import { Monogramm } from "../../../components/apple/Monogramm";
import { Select } from "../../../components/apple/Select";
import { SkeletonList } from "../../../components/Skeleton";
import { useAuth } from "../../../context/AuthContext";
import { istUeberfaellig } from "../../../config/vorgangDarstellung";
import type { Projekt, ProjektAufgabe } from "../../../types";
import { ProjektAufgabeDetailPanel } from "../ProjektAufgabeDetailPanel";
import { datumKurz, ETIKETT_PILLE_KLASSE } from "./akteDarstellung";

const SPALTE_ID = (id: string) => `spalte:${id}`;

function sortiert(karten: ProjektAufgabe[]): ProjektAufgabe[] {
  return [...karten].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.created_at.localeCompare(b.created_at));
}

function KartenInhalt({
  karte,
  etiketten,
  auftragsnummer,
  onOeffnen,
}: {
  karte: ProjektAufgabe;
  etiketten: BoardEtikett[];
  auftragsnummer: string | null;
  onOeffnen?: () => void;
}) {
  const ueberfaellig = !karte.erledigt_am && istUeberfaellig(karte.faelligkeit_am);
  const gesamt = karte.checkliste.length;
  const erledigt = karte.checkliste.filter((p) => p.erledigt).length;
  const labels = (karte.etiketten ?? []).map((id) => etiketten.find((e) => e.id === id)).filter((e): e is BoardEtikett => !!e);
  const inhalt = (
    <>
      {labels.length > 0 && (
        <span className="mb-1.5 flex flex-wrap gap-1">
          {labels.map((e) => (
            <span key={e.id} className={`rounded-[6px] px-1.5 py-0.5 text-meta font-medium ${ETIKETT_PILLE_KLASSE[e.farbe]}`}>{e.name}</span>
          ))}
        </span>
      )}
      <span className={`block text-sekundaer font-semibold ${karte.erledigt_am ? "text-label3 line-through" : "text-label"}`}>{karte.titel}</span>
      <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        {karte.zugewiesener_name && <Monogramm name={karte.zugewiesener_name} groesse={22} ringKlasse="ring-card" />}
        {auftragsnummer && (
          <span className="inline-flex items-center gap-1 rounded-[6px] bg-fill px-1.5 text-meta tabular-nums text-label2">
            <Layers size={11} strokeWidth={1.75} aria-hidden="true" />
            {auftragsnummer}
          </span>
        )}
        {gesamt > 0 && (
          <span className="inline-flex items-center gap-1 text-meta text-label2">
            <CheckSquare size={11} strokeWidth={2} aria-hidden="true" />
            {erledigt}/{gesamt}
          </span>
        )}
        {karte.faelligkeit_am && (
          <span className={`ml-auto text-meta tabular-nums ${ueberfaellig ? "font-semibold text-st-fehlt" : "text-label2"}`}>
            {ueberfaellig ? "überfällig " : ""}
            {datumKurz(karte.faelligkeit_am)}
          </span>
        )}
      </span>
    </>
  );
  return onOeffnen ? (
    <button type="button" onClick={onOeffnen} className="block w-full text-left">{inhalt}</button>
  ) : (
    <div>{inhalt}</div>
  );
}

function SortierbareKarte({ karte, ...rest }: { karte: ProjektAufgabe; etiketten: BoardEtikett[]; auftragsnummer: string | null; onOeffnen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: karte.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="card-ap card-interactive cursor-grab p-3 touch-none"
      {...attributes}
      {...listeners}
    >
      <KartenInhalt karte={karte} {...rest} />
    </li>
  );
}

function Spalte({
  spalte,
  karten,
  gesamtAnzahl,
  etiketten,
  nummern,
  onNeu,
  onOeffnen,
}: {
  spalte: { id: string; name: string };
  karten: ProjektAufgabe[];
  gesamtAnzahl: number;
  etiketten: BoardEtikett[];
  nummern: Map<string, string | null>;
  onNeu: () => void;
  onOeffnen: (k: ProjektAufgabe) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: SPALTE_ID(spalte.id) });
  return (
    <section
      aria-label={spalte.name}
      className={`flex min-w-[260px] flex-1 shrink-0 basis-[260px] flex-col rounded-[14px] p-2 ${isOver ? "bg-fill2" : "bg-fill/70"}`}
    >
      <div className="mb-2 flex items-center gap-2 px-1.5 pt-1">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-st-geplant-dot" />
        <h3 className="min-w-0 truncate text-sekundaer font-semibold text-label">{spalte.name}</h3>
        <span className="text-meta text-label3 tabular-nums">{karten.length === gesamtAnzahl ? gesamtAnzahl : `${karten.length}/${gesamtAnzahl}`}</span>
        <button type="button" onClick={onNeu} aria-label={`Karte in „${spalte.name}“ anlegen`} className="ml-auto rounded-md p-1 text-label3 hover:text-label">
          <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <SortableContext items={karten.map((k) => k.id)} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="min-h-[80px] flex-1 space-y-2">
          {karten.map((k) => (
            <SortierbareKarte key={k.id} karte={k} etiketten={etiketten} auftragsnummer={k.auftrag_id ? (nummern.get(k.auftrag_id) ?? null) : null} onOeffnen={() => onOeffnen(k)} />
          ))}
        </ul>
      </SortableContext>
    </section>
  );
}

export function KanbanBoard({
  projekt,
  board,
  onVerwalten,
  darfBearbeiten,
}: {
  projekt: Projekt;
  board: KanbanBoardKurz;
  onVerwalten: () => void;
  darfBearbeiten: boolean;
}) {
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const [nurMeine, setNurMeine] = useState(false);
  const [nurUeberfaellig, setNurUeberfaellig] = useState(false);
  const [auftragFilter, setAuftragFilter] = useState("");
  const [etikettFilter, setEtikettFilter] = useState("");
  const [aktiv, setAktiv] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ aufgabe: ProjektAufgabe | null; spalteId?: string } | null>(null);
  const [neueSpalte, setNeueSpalte] = useState<string | null>(null);

  const kartenKey = ["projekt-karten", projekt.id, board.id];
  const { data: spalten } = useQuery({ queryKey: ["projekt-spalten", projekt.id, board.id], queryFn: () => projektAkteApi.spalten(projekt.id, board.id) });
  const { data: karten } = useQuery({ queryKey: kartenKey, queryFn: () => projektAkteApi.karten(projekt.id, board.id) });
  const { data: auftraege } = useQuery({ queryKey: ["projekt-auftraege", projekt.id], queryFn: () => projektAkteApi.auftraege(projekt.id) });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const nummern = useMemo(() => new Map((auftraege?.auftraege ?? []).map((a) => [a.id, a.auftragsnummer])), [auftraege]);
  const spaltenListe = useMemo(() => [...(spalten ?? [])].sort((a, b) => a.reihenfolge - b.reihenfolge), [spalten]);
  const nachSpalte = useMemo(() => {
    const m = new Map<string, ProjektAufgabe[]>();
    for (const k of karten ?? []) {
      if (!k.spalte_id || k.eltern_aufgabe_id) continue;
      m.set(k.spalte_id, [...(m.get(k.spalte_id) ?? []), k]);
    }
    for (const [id, liste] of m) m.set(id, sortiert(liste));
    return m;
  }, [karten]);
  const ueberfaelligAnzahl = (karten ?? []).filter((k) => !k.erledigt_am && istUeberfaellig(k.faelligkeit_am)).length;

  const sichtbar = (k: ProjektAufgabe) =>
    (!nurMeine || k.zugewiesen_an === currentUser?.id) &&
    (!nurUeberfaellig || (!k.erledigt_am && istUeberfaellig(k.faelligkeit_am))) &&
    (!auftragFilter || k.auftrag_id === auftragFilter) &&
    (!etikettFilter || (k.etiketten ?? []).includes(etikettFilter));

  const verschieben = useMutation({
    mutationFn: (p: { id: string; spalteId: string; position: number }) => projektAkteApi.kartenVerschieben(p.id, p.spalteId, p.position),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: kartenKey });
      void queryClient.invalidateQueries({ queryKey: ["projekt-boards", projekt.id] });
    },
  });

  const spalteAnlegen = useMutation({
    mutationFn: (name: string) => projektAkteApi.spalteAnlegen(projekt.id, board.id, name),
    onSuccess: () => {
      setNeueSpalte(null);
      void queryClient.invalidateQueries({ queryKey: ["projekt-spalten", projekt.id, board.id] });
    },
  });

  const dragEnde = (e: DragEndEvent) => {
    setAktiv(null);
    const { active, over } = e;
    if (!over || !karten) return;
    const karte = karten.find((k) => k.id === active.id);
    if (!karte || !karte.spalte_id) return;
    const overId = String(over.id);
    const overKarte = karten.find((k) => k.id === overId);
    const ziel = overKarte ? overKarte.spalte_id : overId.startsWith("spalte:") ? overId.slice(7) : null;
    if (!ziel) return;
    const zielListe = nachSpalte.get(ziel) ?? [];
    const ohne = zielListe.filter((k) => k.id !== karte.id);
    let index: number;
    if (!overKarte || overKarte.id === karte.id) index = ohne.length;
    else if (ziel === karte.spalte_id) index = zielListe.findIndex((k) => k.id === overKarte.id);
    else index = ohne.findIndex((k) => k.id === overKarte.id);
    if (ziel === karte.spalte_id && index === zielListe.findIndex((k) => k.id === karte.id)) return;
    const neu = [...ohne.slice(0, index), karte, ...ohne.slice(index)];
    // Optimistisch: erst anzeigen, der Server sortiert die Spalte anschließend verbindlich neu.
    queryClient.setQueryData<ProjektAufgabe[]>(kartenKey, (alt) =>
      (alt ?? []).map((k) => {
        const i = neu.findIndex((n) => n.id === k.id);
        if (i >= 0) return { ...k, spalte_id: ziel, position: i };
        return k;
      }),
    );
    verschieben.mutate({ id: karte.id, spalteId: ziel, position: index });
  };

  if (!spalten || !karten) return <SkeletonList count={3} />;

  const aktiveKarte = aktiv ? karten.find((k) => k.id === aktiv) : null;
  const gesamtAnzahl = karten.filter((k) => k.spalte_id && !k.eltern_aufgabe_id).length;

  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="ap-heading text-karte font-semibold text-label">{board.name}</h2>
        <span className="text-sekundaer text-label3">Kanban · {gesamtAnzahl} Karten</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <FilterChip label="Meine" aktiv={nurMeine} onClick={() => setNurMeine((v) => !v)} />
          <FilterChip label="Überfällig" anzahl={ueberfaelligAnzahl} status={ueberfaelligAnzahl > 0 ? "fehlt" : undefined} aktiv={nurUeberfaellig} onClick={() => setNurUeberfaellig((v) => !v)} />
          <label className="sr-only" htmlFor="kanban-auftrag-filter">Nach Auftrag filtern</label>
          <Select id="kanban-auftrag-filter" groesse="kompakt" className="w-48" value={auftragFilter} onChange={(e) => setAuftragFilter(e.target.value)}>
            <option value="">Auftrag: alle</option>
            {(auftraege?.auftraege ?? []).map((a) => (
              <option key={a.id} value={a.id}>{a.auftragsnummer} · {a.titel}</option>
            ))}
          </Select>
          {board.etiketten.length > 0 && (
            <>
              <label className="sr-only" htmlFor="kanban-etikett-filter">Nach Etikett filtern</label>
              <Select id="kanban-etikett-filter" groesse="kompakt" className="w-40" value={etikettFilter} onChange={(e) => setEtikettFilter(e.target.value)}>
                <option value="">Etikett: alle</option>
                {board.etiketten.map((et) => (
                  <option key={et.id} value={et.id}>{et.name}</option>
                ))}
              </Select>
            </>
          )}
          {darfBearbeiten && (
            <>
              <button type="button" onClick={onVerwalten} aria-label="Board und Etiketten verwalten" className="btn-ap-toolbar">
                <Settings2 size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button type="button" disabled={spaltenListe.length === 0} onClick={() => setPanel({ aufgabe: null, spalteId: spaltenListe[0]?.id })} className="btn-ap-primary">
                <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                Karte
              </button>
            </>
          )}
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={(e: DragStartEvent) => setAktiv(String(e.active.id))}
        onDragCancel={() => setAktiv(null)}
        onDragEnd={dragEnde}
      >
        <div className="flex gap-3 overflow-x-auto pb-2">
          {spaltenListe.map((s) => (
            <Spalte
              key={s.id}
              spalte={s}
              karten={(nachSpalte.get(s.id) ?? []).filter(sichtbar)}
              gesamtAnzahl={(nachSpalte.get(s.id) ?? []).length}
              etiketten={board.etiketten}
              nummern={nummern}
              onNeu={() => setPanel({ aufgabe: null, spalteId: s.id })}
              onOeffnen={(k) => setPanel({ aufgabe: k })}
            />
          ))}
          {darfBearbeiten && (
            <div className="w-60 shrink-0">
              {neueSpalte === null ? (
                <button type="button" onClick={() => setNeueSpalte("")} className="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-meta font-medium text-label3 hover:bg-fill">
                  <Plus size={13} strokeWidth={2} aria-hidden="true" />
                  Spalte hinzufügen
                </button>
              ) : (
                <div className="card-ap flex items-center gap-1.5 p-1.5">
                  <input
                    autoFocus
                    aria-label="Name der neuen Spalte"
                    value={neueSpalte}
                    disabled={spalteAnlegen.isPending}
                    onChange={(e) => setNeueSpalte(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && neueSpalte.trim() && spalteAnlegen.mutate(neueSpalte.trim())}
                    placeholder="Name der Spalte"
                    className="w-full border-none bg-transparent px-1 py-1 text-zeile text-label outline-none"
                  />
                  <button type="button" aria-label="Spalte anlegen" onClick={() => neueSpalte.trim() && spalteAnlegen.mutate(neueSpalte.trim())} className="shrink-0 rounded-md p-1 text-label3 hover:text-label">
                    <Plus size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="Abbrechen" onClick={() => setNeueSpalte(null)} className="shrink-0 rounded-md p-1 text-label3 hover:text-st-fehlt">
                    <X size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        <DragOverlay>
          {aktiveKarte ? (
            <div className="card-ap w-[284px] cursor-grabbing p-3 shadow-float">
              <KartenInhalt karte={aktiveKarte} etiketten={board.etiketten} auftragsnummer={aktiveKarte.auftrag_id ? (nummern.get(aktiveKarte.auftrag_id) ?? null) : null} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {panel && (
        <ProjektAufgabeDetailPanel
          projektId={projekt.id}
          boardId={board.id}
          boardEtiketten={board.etiketten}
          spalten={spaltenListe}
          aufgabe={panel.aufgabe}
          vorbelegteSpalteId={panel.spalteId}
          onClose={() => {
            setPanel(null);
            void queryClient.invalidateQueries({ queryKey: kartenKey });
            void queryClient.invalidateQueries({ queryKey: ["projekt-boards", projekt.id] });
            void queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projekt.id] });
          }}
        />
      )}
    </div>
  );
}
