import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Columns3, Plus, Presentation, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { projektAkteApi, BOARD_VORLAGEN, type BoardEtikett, type BoardVorlage, type KanbanBoardKurz } from "../../../api/projektAkte";
import { Select } from "../../../components/apple/Select";
import { Sheet } from "../../../components/apple/Sheet";
import { useBestaetigung } from "../../../components/ConfirmDialog";
import { EmptyState } from "../../../components/EmptyState";
import { SkeletonList } from "../../../components/Skeleton";
import { fehlerText, useToast } from "../../../components/Toast";
import { useAuth } from "../../../context/AuthContext";
import type { Projekt } from "../../../types";
import { BoardEditor } from "../../boards/BoardEditor";
import { ETIKETT_FARBEN } from "./akteDarstellung";
import { KanbanBoard } from "./KanbanBoard";

type Art = "kanban" | "frei" | "bauplanung" | "prozess";

function BoardAnlegenSheet({ projektId, onClose, onAngelegt }: { projektId: string; onClose: () => void; onAngelegt: (id: string) => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [art, setArt] = useState<Art>("kanban");
  const [vorlage, setVorlage] = useState<BoardVorlage>("gewerke");
  const anlegen = useMutation({
    mutationFn: async () => {
      if (art === "kanban") return projektAkteApi.boardAnlegen(projektId, { name: name.trim(), vorlage });
      return projektAkteApi.whiteboardAnlegen(projektId, { name: name.trim(), board_typ: art });
    },
    onSuccess: (b) => {
      void queryClient.invalidateQueries({ queryKey: ["projekt-boards", projektId] });
      void queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projektId] });
      onAngelegt(b.id);
      onClose();
    },
  });
  return (
    <Sheet
      offen
      onClose={onClose}
      titel="Board anlegen"
      links={<button type="button" onClick={onClose} className="btn-ap-ghost">Abbrechen</button>}
      rechts={<button type="button" disabled={!name.trim() || anlegen.isPending} onClick={() => anlegen.mutate()} className="btn-ap-primary">Anlegen</button>}
    >
      <div className="space-y-3 p-4">
        <div>
          <label htmlFor={`${uid}-name`} className="mb-1.5 block text-meta font-bold text-label3">Name</label>
          <input id={`${uid}-name`} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Gewerke-Koordination" className="field-ap" />
        </div>
        <div>
          <label htmlFor={`${uid}-art`} className="mb-1.5 block text-meta font-bold text-label3">Art</label>
          <Select id={`${uid}-art`} value={art} onChange={(e) => setArt(e.target.value as Art)}>
            <option value="kanban">Kanban</option>
            <option value="frei">Whiteboard (frei)</option>
            <option value="bauplanung">Whiteboard Bauplanung (Grundriss)</option>
            <option value="prozess">Whiteboard Prozess</option>
          </Select>
        </div>
        {art === "kanban" && (
          <fieldset>
            <legend className="mb-1.5 text-meta font-bold text-label3">Vorlage</legend>
            <div className="space-y-1.5">
              {BOARD_VORLAGEN.map((v) => (
                <label key={v.wert} className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] px-3 py-2 ${vorlage === v.wert ? "bg-acc-soft" : "bg-fill"}`}>
                  <input type="radio" name={`${uid}-vorlage`} className="mt-1" checked={vorlage === v.wert} onChange={() => setVorlage(v.wert)} />
                  <span>
                    <span className="block text-fliess font-medium text-label">{v.label}</span>
                    <span className="block text-sekundaer text-label2">{v.beschreibung}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>
    </Sheet>
  );
}

function BoardVerwaltenSheet({ projektId, board, onClose, onGeloescht }: { projektId: string; board: KanbanBoardKurz; onClose: () => void; onGeloescht: () => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const bestaetigen = useBestaetigung();
  const toast = useToast();
  const [name, setName] = useState(board.name);
  const [etiketten, setEtiketten] = useState<BoardEtikett[]>(board.etiketten);
  const aendern = (i: number, teil: Partial<BoardEtikett>) => setEtiketten((es) => es.map((e, j) => (j === i ? { ...e, ...teil } : e)));
  const speichern = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () => projektAkteApi.boardAendern(projektId, board.id, { name: name.trim(), etiketten: etiketten.filter((e) => e.name.trim()).map((e) => ({ ...e, name: e.name.trim() })) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projekt-boards", projektId] });
      onClose();
    },
  });
  const loeschen = useMutation({
    mutationFn: () => projektAkteApi.boardLoeschen(projektId, board.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projekt-boards", projektId] });
      void queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projektId] });
      onGeloescht();
      onClose();
    },
    // 409: offene Karten -- die Meldung des Servers erklärt es.
    onError: (err) => toast.fehler(fehlerText(err, "Das Board konnte nicht gelöscht werden.")),
  });
  return (
    <Sheet
      offen
      onClose={onClose}
      titel="Board verwalten"
      links={<button type="button" onClick={onClose} className="btn-ap-ghost">Abbrechen</button>}
      rechts={<button type="button" disabled={!name.trim() || speichern.isPending} onClick={() => speichern.mutate()} className="btn-ap-primary">Speichern</button>}
    >
      <div className="space-y-4 p-4">
        <div>
          <label htmlFor={`${uid}-name`} className="mb-1.5 block text-meta font-bold text-label3">Name</label>
          <input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} className="field-ap" />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-meta font-bold text-label3">Etiketten</legend>
          <ul className="space-y-1.5">
            {etiketten.map((e, i) => (
              <li key={e.id} className="flex items-center gap-2">
                <input aria-label={`Name von Etikett ${i + 1}`} value={e.name} onChange={(ev) => aendern(i, { name: ev.target.value })} className="field-ap flex-1" />
                <Select aria-label={`Farbe von Etikett ${e.name || i + 1}`} groesse="kompakt" className="w-28" value={e.farbe} onChange={(ev) => aendern(i, { farbe: ev.target.value as BoardEtikett["farbe"] })}>
                  {ETIKETT_FARBEN.map((f) => (
                    <option key={f.wert} value={f.wert}>{f.label}</option>
                  ))}
                </Select>
                <button type="button" aria-label={`Etikett ${e.name || i + 1} entfernen`} onClick={() => setEtiketten((es) => es.filter((_, j) => j !== i))} className="rounded-md p-1 text-label3 hover:text-st-fehlt">
                  <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setEtiketten((es) => [...es, { id: `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: "", farbe: "neu" }])}
            className="mt-2 inline-flex items-center gap-1.5 text-sekundaer font-medium text-label2 hover:text-label"
          >
            <Plus size={13} strokeWidth={2} aria-hidden="true" /> Etikett hinzufügen
          </button>
        </fieldset>
        <button
          type="button"
          disabled={loeschen.isPending}
          onClick={async () => {
            if (await bestaetigen({ titel: `Board „${board.name}“ löschen?`, bestaetigenLabel: "Löschen" })) loeschen.mutate();
          }}
          className="text-sekundaer font-medium text-label2 hover:text-st-fehlt"
        >
          Board löschen
        </button>
      </div>
    </Sheet>
  );
}

/** Reiter "Boards": links die Liste (Kanban, Whiteboards), rechts das gewählte Board. Die Auswahl steht als `?board=`
 * in der URL, damit Links auf ein Board funktionieren. */
export function BoardsReiter({ projekt }: { projekt: Projekt }) {
  const { hatRecht } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [anlegen, setAnlegen] = useState(false);
  const [verwalten, setVerwalten] = useState(false);
  const darfBearbeiten = hatRecht("projekte", "bearbeiten");
  const { data, isLoading } = useQuery({ queryKey: ["projekt-boards", projekt.id], queryFn: () => projektAkteApi.boards(projekt.id) });

  if (isLoading || !data) return <SkeletonList count={3} />;

  const gewaehlt = params.get("board") ?? data.kanban[0]?.id ?? data.whiteboards[0]?.id ?? null;
  const kanban = data.kanban.find((b) => b.id === gewaehlt) ?? null;
  const whiteboard = data.whiteboards.find((b) => b.id === gewaehlt) ?? null;
  const waehle = (id: string | null) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (id) n.set("board", id);
      else n.delete("board");
      return n;
    }, { replace: true });

  const eintrag = (id: string, name: string, icon: typeof Columns3, rechts?: number) => {
    const Icon = icon;
    const aktiv = id === gewaehlt;
    return (
      <li key={id}>
        <button
          type="button"
          aria-current={aktiv ? "true" : undefined}
          onClick={() => waehle(id)}
          className={`flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-fliess 2xl:w-full ${aktiv ? "bg-acc-soft font-medium text-label" : "text-label2 hover:bg-fill"}`}
        >
          <Icon size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
          {rechts !== undefined && <span className="text-sekundaer tabular-nums text-label3">{rechts}</span>}
        </button>
      </li>
    );
  };

  // Boardliste erst ab 2xl als Spalte links: darunter läuft sie als Zeile über dem Board, damit die Kanban-Spalten die volle Breite bekommen.
  return (
    <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-[240px_minmax(0,1fr)]">
      <nav aria-label="Boards des Projekts" className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 2xl:block">
        <h2 className="px-2.5 text-meta font-semibold text-label3 2xl:mb-1">Kanban</h2>
        <ul className="flex flex-wrap gap-1 2xl:mb-4 2xl:block 2xl:space-y-0.5">{data.kanban.map((b) => eintrag(b.id, b.name, Columns3, b.karten_anzahl))}</ul>
        <h2 className="px-2.5 text-meta font-semibold text-label3 2xl:mb-1">Whiteboards</h2>
        <ul className="flex flex-wrap gap-1 2xl:mb-4 2xl:block 2xl:space-y-0.5">{data.whiteboards.map((b) => eintrag(b.id, b.name, Presentation))}</ul>
        {darfBearbeiten && (
          <button type="button" onClick={() => setAnlegen(true)} className="flex items-center gap-2.5 2xl:w-full rounded-[10px] px-2.5 py-2 text-fliess text-label2 hover:bg-fill">
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Board anlegen
          </button>
        )}
        <p className="basis-full px-2.5 text-sekundaer text-label3 2xl:mt-3">Vorlagen: Gewerke, Mängel/Abnahme, Einkauf, Offene Punkte, leeres Kanban; Whiteboard frei, Bauplanung (Grundriss), Prozess.</p>
      </nav>

      <div className="min-w-0">
        {kanban ? (
          <KanbanBoard key={kanban.id} projekt={projekt} board={kanban} darfBearbeiten={darfBearbeiten} onVerwalten={() => setVerwalten(true)} />
        ) : whiteboard ? (
          <BoardEditor
            boardId={whiteboard.id}
            projektId={projekt.id}
            eingebettet
            onGeloescht={() => {
              waehle(null);
              void queryClient.invalidateQueries({ queryKey: ["projekt-boards", projekt.id] });
            }}
          />
        ) : (
          <EmptyState icon={Columns3} text="Noch kein Board. Lege ein Kanban oder ein Whiteboard an, am besten mit einer Vorlage." />
        )}
      </div>

      {anlegen && <BoardAnlegenSheet projektId={projekt.id} onClose={() => setAnlegen(false)} onAngelegt={(id) => waehle(id)} />}
      {verwalten && kanban && <BoardVerwaltenSheet projektId={projekt.id} board={kanban} onClose={() => setVerwalten(false)} onGeloescht={() => waehle(null)} />}
    </div>
  );
}
