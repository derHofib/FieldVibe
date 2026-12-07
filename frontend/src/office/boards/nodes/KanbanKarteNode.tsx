import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { useQuery } from "@tanstack/react-query";
import { KanbanSquare } from "lucide-react";
import { useContext } from "react";
import { useNavigate } from "react-router-dom";

import { projektAufgabenApi } from "../../../api/endpoints";
import { SearchableSelect } from "../../../components/SearchableSelect";
import { BoardProjektKontext } from "../boardKontext";
import type { BoardNode, KanbanKarteDaten } from "../types";

/** Live verlinkte Kanban-Karte des Projekts (Titel, Spalte, Fälligkeit aus der API). */
export function KanbanKarteNode({ id, data, selected }: NodeProps<BoardNode>) {
  const navigate = useNavigate();
  const { updateNodeData } = useReactFlow();
  const projektId = useContext(BoardProjektKontext);
  const { aufgabe_id } = data as KanbanKarteDaten;

  const { data: karte } = useQuery({ queryKey: ["projekt-aufgabe", aufgabe_id], queryFn: () => projektAufgabenApi.get(aufgabe_id), enabled: !!aufgabe_id });
  const { data: liste } = useQuery({
    queryKey: ["projekt-aufgaben", projektId, "alle-offen"],
    queryFn: () => projektAufgabenApi.list({ projekt_id: projektId!, erledigt: "alle" }),
    enabled: !aufgabe_id && !!projektId,
  });

  if (!aufgabe_id) {
    return (
      <div className={`w-[220px] rounded-[14px] border-2 border-dashed border-sepstrong bg-fill/60 p-3 ${selected ? "ring-2 ring-tint" : ""}`}>
        <p className="mb-2 flex items-center gap-1.5 text-meta font-semibold text-label2">
          <KanbanSquare size={12} strokeWidth={2} aria-hidden="true" /> Kanban-Karte einfügen
        </p>
        <SearchableSelect
          value=""
          onChange={(v) => updateNodeData(id, { aufgabe_id: v })}
          placeholder="Karte suchen…"
          options={(liste ?? []).filter((a) => a.spalte_id).map((a) => ({ value: a.id, label: a.titel }))}
        />
      </div>
    );
  }

  return (
    <div
      onClick={() => projektId && navigate(`/projekte/${projektId}/boards`)}
      className={`relative w-[220px] cursor-pointer overflow-hidden card-ap rounded-[14px] ${selected ? "ring-2 ring-tint" : ""}`}
    >
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-none !bg-sepstrong" />
      <div className="p-3">
        {karte ? (
          <>
            <p className={`text-sekundaer font-semibold ${karte.erledigt_am ? "text-label3 line-through" : "text-label"}`}>{karte.titel}</p>
            <p className="mt-1 text-meta text-label2">
              {karte.spalte_name ?? "Karte"}
              {karte.faelligkeit_am && ` · fällig ${new Date(karte.faelligkeit_am).toLocaleDateString("de-DE")}`}
            </p>
          </>
        ) : (
          <p className="text-sekundaer text-label2">Lädt…</p>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-none !bg-sepstrong" />
    </div>
  );
}
