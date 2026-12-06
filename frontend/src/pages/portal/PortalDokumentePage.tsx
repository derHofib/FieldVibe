import { useMutation, useQuery } from "@tanstack/react-query";
import { FileText, Folder, Image as ImageIcon } from "lucide-react";
import { useMemo } from "react";

import { kundenportalApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { SkeletonList } from "../../components/Skeleton";
import type { PortalProjektDatei } from "../../types";

function groesseText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("de-DE")} KB`;
}

/** Kundensicht auf die für das Portal freigegebenen Projektunterlagen (nur aktueller Stand), je Projekt gruppiert. */
export function PortalDokumentePage() {
  const { data: dateien, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["portal-projektdateien"],
    queryFn: kundenportalApi.projektdateien,
  });
  const oeffnen = useMutation({
    mutationFn: async (d: PortalProjektDatei) => {
      const { url } = await kundenportalApi.projektdateiUrl(d.id);
      window.open(url, "_blank", "noopener");
    },
  });

  const projekte = useMemo(() => {
    const je = new Map<string, { name: string; nummer: string; dateien: PortalProjektDatei[] }>();
    for (const d of dateien ?? []) {
      const eintrag = je.get(d.projekt_id) ?? { name: d.projekt_name, nummer: d.projektnummer, dateien: [] };
      eintrag.dateien.push(d);
      je.set(d.projekt_id, eintrag);
    }
    return [...je.entries()];
  }, [dateien]);

  return (
    <div className="space-y-3">
      <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-label">Ihre Dokumente</h1>
      {isLoading ? (
        <SkeletonList count={3} />
      ) : ladeFehler && !dateien ? (
        <FehlerZustand fehler={ladeFehler} was="Die Dokumente" onErneut={() => void neuLaden()} />
      ) : projekte.length === 0 ? (
        <EmptyState icon={Folder} text="Noch keine Projektunterlagen freigegeben." />
      ) : (
        <section aria-label="Projektunterlagen" className="space-y-3">
          <h2 className="text-fliess font-semibold text-label2">Projektunterlagen</h2>
          {projekte.map(([id, p]) => (
            <div key={id} className="card-ap p-4">
              <h3 className="mb-1 text-fliess font-semibold text-label">
                {p.name} <span className="font-normal text-label2">· {p.nummer}</span>
              </h3>
              <ul className="divide-y divide-sep">
                {p.dateien.map((d) => {
                  const Icon = d.mime?.startsWith("image/") ? ImageIcon : FileText;
                  return (
                    <li key={d.id}>
                      <button
                        type="button"
                        onClick={() => oeffnen.mutate(d)}
                        disabled={oeffnen.isPending}
                        className="btn-touch flex w-full items-center gap-3 py-2.5 text-left disabled:opacity-60"
                      >
                        <Icon size={18} strokeWidth={1.75} className="shrink-0 text-label2" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-fliess text-label">{d.dateiname}</span>
                          <span className="block text-sekundaer text-label2">
                            {[d.ordner || null, d.stand ? `Stand ${d.stand}` : null, groesseText(d.groesse), new Date(d.created_at).toLocaleDateString("de-DE")]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {oeffnen.isError && <p role="alert" className="text-sekundaer text-st-fehlt">Die Datei konnte nicht geöffnet werden.</p>}
        </section>
      )}
    </div>
  );
}
