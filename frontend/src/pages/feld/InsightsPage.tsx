import { useMutation, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { exportApi, insightsApi } from "../../api/endpoints";
import { downloadBlob } from "../../utils/download";
import { formatStundenAlsHHMM } from "../../utils/duration";
import type { VorgangStatus } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { KpiKachel } from "../../components/apple/KpiKachel";
import { FeldDetailKopf } from "../../components/feld/FeldDetailKopf";
import { DetailSkeleton } from "../../components/Skeleton";

const STATUS_LABEL: Record<VorgangStatus, string> = {
  neu: "Neu",
  geplant: "Geplant",
  in_arbeit: "In Arbeit",
  wartet_kunde: "Wartet auf Kunde",
  abgeschlossen: "Abgeschlossen",
  abgerechnet: "Abgerechnet",
  storniert: "Storniert",
};

function Kachel({ label, wert }: { label: string; wert: string }) {
  return <KpiKachel label={label} wert={wert} className="!px-3.5" />;
}

export function InsightsPage() {
  const { data: insights, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["insights"],
    queryFn: insightsApi.get,
  });

  const vorgaengeExportMutation = useMutation({
    mutationFn: exportApi.vorgaengeCsv,
    onSuccess: (blob) => downloadBlob(blob, "Vorgaenge.csv"),
  });
  const zeiterfassungExportMutation = useMutation({
    mutationFn: exportApi.zeiterfassungCsv,
    onSuccess: (blob) => downloadBlob(blob, "Zeiterfassung.csv"),
  });
  const materialExportMutation = useMutation({
    mutationFn: exportApi.materialCsv,
    onSuccess: (blob) => downloadBlob(blob, "Material-Bestand.csv"),
  });
  const eingangsrechnungenExportMutation = useMutation({
    mutationFn: exportApi.eingangsrechnungenCsv,
    onSuccess: (blob) => downloadBlob(blob, "Eingangsrechnungen.csv"),
  });

  if (ladeFehler && !insights) return <FehlerZustand fehler={ladeFehler} was="Die Kennzahlen" zurueck onErneut={() => void neuLaden()} className="py-6" />;
  if (isLoading || !insights) return <DetailSkeleton />;

  const gesamtVorgaenge = Object.values(insights.vorgaenge_nach_status).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-4">
      <FeldDetailKopf titel="Insights" />

      <div className="grid grid-cols-2 gap-3">
        <Kachel label="Offene Rechnungssumme" wert={`${insights.offene_rechnungssumme} EUR`} />
        <Kachel label="Offene Verbindlichkeiten" wert={`${insights.offene_verbindlichkeiten} EUR`} />
        <Kachel
          label="Angebots-Annahmequote"
          wert={
            insights.angebote_annahmequote !== null
              ? `${(insights.angebote_annahmequote * 100).toFixed(0)} %`
              : "—"
          }
        />
        <Kachel label="Angebote versendet" wert={String(insights.angebote_versendet)} />
        <Kachel label="Angebote angenommen" wert={String(insights.angebote_angenommen)} />
      </div>

      <div className="card-ap p-4">
        <h2 className="mb-2 text-fliess font-semibold text-label2">Vorgänge nach Status</h2>
        <div className="space-y-1.5">
          {Object.entries(insights.vorgaenge_nach_status).map(([status, count]) => (
            <div key={status} className="flex items-center gap-2">
              <span className="w-32 shrink-0 text-fliess text-label">
                {STATUS_LABEL[status as VorgangStatus] ?? status}
              </span>
              <div className="h-4 flex-1 overflow-hidden rounded-full bg-fill">
                <div
                  className="h-full rounded-full bg-tint"
                  style={{ width: `${gesamtVorgaenge > 0 ? (count / gesamtVorgaenge) * 100 : 0}%` }}
                />
              </div>
              <span className="w-8 shrink-0 text-right text-fliess font-medium text-label">
                {count}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="card-ap p-4">
        <h2 className="mb-2 text-fliess font-semibold text-label2">
          Techniker-Auslastung (diese Woche)
        </h2>
        {insights.techniker_auslastung.length === 0 ? (
          <p className="text-sekundaer text-label2">Keine Techniker erfasst.</p>
        ) : (
          <div className="space-y-1.5">
            {insights.techniker_auslastung.map((t) => (
              <div key={t.techniker_id} className="flex items-center justify-between text-fliess">
                <span className="text-label">{t.name}</span>
                <span className="font-medium text-label">
                  {formatStundenAlsHHMM(Number(t.stunden_diese_woche))} Std.
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card-ap p-4">
        <h2 className="mb-2 text-fliess font-semibold text-label2">Export</h2>
        <div className="space-y-2">
          <button
            onClick={() => vorgaengeExportMutation.mutate()}
            disabled={vorgaengeExportMutation.isPending}
            className="btn-touch w-full rounded-md bg-fill px-3 py-2 text-sekundaer font-medium text-label disabled:opacity-50 "
          >
            <Download size={15} strokeWidth={2} className="inline mr-1" /> Vorgänge (CSV)
          </button>
          <button
            onClick={() => zeiterfassungExportMutation.mutate()}
            disabled={zeiterfassungExportMutation.isPending}
            className="btn-touch w-full rounded-md bg-fill px-3 py-2 text-sekundaer font-medium text-label disabled:opacity-50 "
          >
            <Download size={15} strokeWidth={2} className="inline mr-1" /> Arbeitszeit (CSV)
          </button>
          <button
            onClick={() => materialExportMutation.mutate()}
            disabled={materialExportMutation.isPending}
            className="btn-touch w-full rounded-md bg-fill px-3 py-2 text-sekundaer font-medium text-label disabled:opacity-50 "
          >
            <Download size={15} strokeWidth={2} className="inline mr-1" /> Material-Bestand (CSV)
          </button>
          <button
            onClick={() => eingangsrechnungenExportMutation.mutate()}
            disabled={eingangsrechnungenExportMutation.isPending}
            className="btn-touch w-full rounded-md bg-fill px-3 py-2 text-sekundaer font-medium text-label disabled:opacity-50 "
          >
            <Download size={15} strokeWidth={2} className="inline mr-1" /> Eingangsrechnungen (CSV)
          </button>
        </div>
      </div>
    </div>
  );
}
