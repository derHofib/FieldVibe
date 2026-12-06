import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useContext } from "react";

import { projektAkteApi, projektDateiOeffnen } from "../../../api/projektAkte";
import { SearchableSelect } from "../../../components/SearchableSelect";
import { BoardProjektKontext } from "../boardKontext";
import type { BoardNode, ProjektDateiDaten } from "../types";

/** Datei der Projektablage als Karte; Klick öffnet die Vorschau über eine frische presigned URL. */
export function ProjektDateiNode({ id, data, selected }: NodeProps<BoardNode>) {
  const { updateNodeData } = useReactFlow();
  const projektId = useContext(BoardProjektKontext);
  const { datei_id } = data as ProjektDateiDaten;

  const { data: antwort } = useQuery({
    queryKey: ["projekt-dateien", projektId, "wahl"],
    queryFn: () => projektAkteApi.dateien(projektId!, { nur_aktuell: true }),
    enabled: !!projektId,
  });
  // Eine einmal platzierte Datei kann inzwischen ein aelterer Planstand sein, darum fuer die Anzeige alle Staende laden.
  const { data: alle, isLoading: alleLaden } = useQuery({
    queryKey: ["projekt-dateien", projektId, "alle-staende"],
    queryFn: () => projektAkteApi.dateien(projektId!, { nur_aktuell: false }),
    enabled: !!projektId && !!datei_id,
  });
  const datei = alle?.dateien.find((d) => d.id === datei_id);
  const veraltet = !!datei && !!antwort && !antwort.dateien.some((d) => d.id === datei_id);

  if (!datei_id) {
    return (
      <div className={`w-[220px] rounded-[14px] border-2 border-dashed border-sepstrong bg-fill/60 p-3 ${selected ? "ring-2 ring-tint" : ""}`}>
        <p className="mb-2 flex items-center gap-1.5 text-meta font-semibold text-label2">
          <FileText size={12} strokeWidth={2} aria-hidden="true" /> Projektdatei einfügen
        </p>
        <SearchableSelect
          value=""
          onChange={(v) => updateNodeData(id, { datei_id: v })}
          placeholder="Datei suchen…"
          options={(antwort?.dateien ?? []).map((d) => ({ value: d.id, label: d.dateiname, sublabel: d.ordner || undefined }))}
        />
      </div>
    );
  }

  return (
    <div
      onClick={() => projektId && void projektDateiOeffnen(projektId, datei_id)}
      className={`relative w-[220px] cursor-pointer overflow-hidden card-ap rounded-[14px] ${selected ? "ring-2 ring-tint" : ""}`}
    >
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-none !bg-sepstrong" />
      <div className="flex items-start gap-2.5 p-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-fill text-label2">
          <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sekundaer font-semibold text-label">{datei?.dateiname ?? (alleLaden ? "Lädt…" : "Datei nicht mehr vorhanden")}</p>
          {datei && (
            <p className="text-meta text-label2">
              {[datei.ordner, datei.stand && `Stand ${datei.stand}`, veraltet && "älterer Stand"].filter(Boolean).join(" · ") || "Projektablage"}
            </p>
          )}
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-none !bg-sepstrong" />
    </div>
  );
}
