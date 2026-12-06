import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { useQuery } from "@tanstack/react-query";
import { Layers } from "lucide-react";
import { useContext } from "react";
import { useNavigate } from "react-router-dom";

import { auftraegeApi } from "../../../api/endpoints";
import { projektAkteApi } from "../../../api/projektAkte";
import { StatusPille } from "../../../components/apple/StatusPille";
import { SearchableSelect } from "../../../components/SearchableSelect";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken } from "../../../utils/verknuepfung";
import { BoardProjektKontext } from "../boardKontext";
import type { AuftragKarteDaten, BoardNode } from "../types";

/** Live verlinkter Auftrag des Projekts: Nummer, Titel und Status kommen aus der API, Klick öffnet die Akte. */
export function AuftragKarteNode({ id, data, selected }: NodeProps<BoardNode>) {
  const navigate = useNavigate();
  const { updateNodeData } = useReactFlow();
  const projektId = useContext(BoardProjektKontext);
  const { auftrag_id } = data as AuftragKarteDaten;

  const { data: auftrag } = useQuery({ queryKey: ["auftraege", auftrag_id], queryFn: () => auftraegeApi.get(auftrag_id), enabled: !!auftrag_id });
  const { data: liste } = useQuery({
    queryKey: ["projekt-auftraege", projektId],
    queryFn: () => projektAkteApi.auftraege(projektId!),
    enabled: !auftrag_id && !!projektId,
  });

  if (!auftrag_id) {
    return (
      <div className={`w-[220px] rounded-[14px] border-2 border-dashed border-sepstrong bg-fill/60 p-3 ${selected ? "ring-2 ring-tint" : ""}`}>
        <p className="mb-2 flex items-center gap-1.5 text-meta font-semibold text-label2">
          <Layers size={12} strokeWidth={2} aria-hidden="true" /> Auftrag einfügen
        </p>
        <SearchableSelect
          value=""
          onChange={(v) => updateNodeData(id, { auftrag_id: v })}
          placeholder="Auftrag suchen…"
          options={(liste?.auftraege ?? []).map((a) => ({ value: a.id, label: `${a.auftragsnummer ?? ""} · ${a.titel}` }))}
        />
      </div>
    );
  }

  return (
    <div
      onClick={() => navigate(`/auftraege/${auftrag_id}`)}
      className={`relative w-[220px] cursor-pointer overflow-hidden card-ap rounded-[14px] ${selected ? "ring-2 ring-tint" : ""}`}
    >
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-none !bg-sepstrong" />
      <div className="p-3">
        {auftrag ? (
          <>
            <p className="text-meta font-semibold tabular-nums text-label2">{auftrag.auftragsnummer}</p>
            <p className="mt-0.5 truncate text-sekundaer font-semibold text-label">{auftrag.titel}</p>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <StatusPille status={auftragStatusZuToken(auftrag.status)} label={AUFTRAG_STATUS_LABEL[auftrag.status] ?? auftrag.status} />
              <span className="text-meta tabular-nums text-label2">{auftrag.einsaetze_erledigt ?? 0}/{auftrag.einsaetze_gesamt ?? 0}</span>
            </div>
          </>
        ) : (
          <p className="text-sekundaer text-label2">Lädt…</p>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-none !bg-sepstrong" />
    </div>
  );
}
