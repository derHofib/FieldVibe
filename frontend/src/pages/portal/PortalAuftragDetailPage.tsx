import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarDays, ClipboardCheck, FileText, Image as ImageIcon, Paperclip, Receipt, type LucideIcon } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";

import { kundenApiFetchBlob } from "../../api/kundenClient";
import { kundenportalApi } from "../../api/endpoints";
import { StatusPille } from "../../components/apple/StatusPille";
import { StatusSchritte } from "../../components/apple/StatusSchritte";
import { vorgangStatusZuToken } from "../../components/apple/status";
import { FehlerZustand } from "../../components/FehlerZustand";
import { SkeletonCard } from "../../components/Skeleton";
import { STATUS_LABEL } from "../../config/vorgangDarstellung";
import type { AuftragDokument, AuftragDokumentArt } from "../../types";
import { openPdfBlob } from "../../utils/pdf";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken } from "../../utils/verknuepfung";
import { portalTermin } from "./PortalVorgaengePage";
import { AUFTRAG_SCHRITTE, AUFTRAG_SCHRITT_INDEX, AUFTRAG_STATUS_ERKLAERUNG } from "./status";

const ICON: Partial<Record<AuftragDokumentArt, LucideIcon>> = {
  angebot: FileText,
  rechnung: Receipt,
  abschlag: Receipt,
  formular: ClipboardCheck,
  foto: ImageIcon,
};

const ART_LABEL: Partial<Record<AuftragDokumentArt, string>> = {
  angebot: "Angebot",
  rechnung: "Rechnung",
  abschlag: "Abschlagsrechnung",
  formular: "Protokoll",
  foto: "Foto",
  datei: "Datei",
};

/** Angebote öffnen den bestehenden Angebotsweg (annehmen/ablehnen), Rechnungen ihr Kundenportal-PDF,
 * Protokolle und Dateien ihre freigegebene Datei. */
export function useDokumentOeffnen() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (d: AuftragDokument) => {
      if (d.art === "angebot") {
        navigate(`/portal/angebote/${d.id}`);
        return;
      }
      if (d.art === "rechnung" || d.art === "abschlag") {
        openPdfBlob(await kundenportalApi.rechnungPdf(d.id));
        return;
      }
      const url = d.vorschau_url ?? d.download_url;
      if (url) openPdfBlob(await kundenApiFetchBlob(url));
    },
  });
}

/** Auftrag aus Sicht des Kunden: Status, Termine der Einsätze (nur Titel/Status/Termin) und freigegebene Dokumente. */
export function PortalAuftragDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const oeffnen = useDokumentOeffnen();
  const { data: auftrag, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["portal-auftrag", id],
    queryFn: () => kundenportalApi.auftrag(id!),
    enabled: !!id,
  });

  if (isLoading) return <SkeletonCard />;
  if (!auftrag) return <FehlerZustand fehler={ladeFehler} was="Der Auftrag" zurueck onErneut={() => void neuLaden()} />;

  const dokumente = [...auftrag.dokumente].sort((a, b) => b.datum.localeCompare(a.datum));

  return (
    <div className="space-y-4">
      <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
        ← Zurück
      </button>

      <div className="card-ap p-4">
        <div className="text-meta text-label2">Auftrag Nr. {auftrag.auftragsnummer}</div>
        <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-label">{auftrag.titel}</h1>
        <div className="mt-2">
          <StatusPille status={auftragStatusZuToken(auftrag.status)} label={AUFTRAG_STATUS_LABEL[auftrag.status]} />
        </div>
        <p className="mt-1 text-sekundaer text-label2">{AUFTRAG_STATUS_ERKLAERUNG[auftrag.status]}</p>
        {auftrag.status !== "storniert" && (
          <StatusSchritte
            className="mt-4"
            schritte={AUFTRAG_SCHRITTE}
            aktuell={AUFTRAG_SCHRITT_INDEX[auftrag.status]}
            status={auftragStatusZuToken(auftrag.status)}
            ariaLabel="Fortschritt Ihres Auftrags"
          />
        )}
      </div>

      {auftrag.einsaetze.length > 0 && (
        <section aria-label="Termine" className="card-ap p-4">
          <h2 className="mb-2 text-fliess font-semibold text-label2">Termine</h2>
          <ul className="divide-y divide-sep">
            {auftrag.einsaetze.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex min-w-0 items-start gap-2.5">
                  <CalendarDays size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-label3" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-fliess text-label">{e.titel}</span>
                    <span className="block text-sekundaer text-label2">{e.termin_start ? portalTermin(e.termin_start) : "Termin folgt"}</span>
                  </span>
                </span>
                <StatusPille status={vorgangStatusZuToken(e.status)} label={STATUS_LABEL[e.status]} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Dokumente" className="card-ap p-4">
        <h2 className="mb-2 text-fliess font-semibold text-label2">Dokumente</h2>
        {dokumente.length === 0 ? (
          <p className="text-sekundaer text-label2">Noch keine Dokumente freigegeben.</p>
        ) : (
          <ul className="divide-y divide-sep">
            {dokumente.map((d) => {
              const Icon = ICON[d.art] ?? Paperclip;
              return (
                <li key={`${d.art}-${d.id}`}>
                  <button
                    type="button"
                    onClick={() => oeffnen.mutate(d)}
                    disabled={oeffnen.isPending}
                    className="btn-touch flex w-full items-center gap-3 py-2.5 text-left disabled:opacity-60"
                  >
                    <Icon size={18} strokeWidth={1.75} className="shrink-0 text-label2" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-fliess text-label">{d.titel}</span>
                      <span className="block text-sekundaer text-label2">
                        {[ART_LABEL[d.art], new Date(d.datum).toLocaleDateString("de-DE")].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {oeffnen.isError && <p role="alert" className="mt-2 text-sekundaer text-st-fehlt">Das Dokument konnte nicht geöffnet werden.</p>}
      </section>
    </div>
  );
}
