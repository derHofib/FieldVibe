import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, FileText, MessageSquare, Plus, Wrench } from "lucide-react";
import { Link } from "react-router-dom";

import { kundenportalApi } from "../../api/endpoints";
import { SymbolKachel } from "../../components/apple/SymbolKachel";
import { Karte } from "../../components/apple/Karte";
import { StatusPille } from "../../components/apple/StatusPille";
import { StatusSchritte } from "../../components/apple/StatusSchritte";
import { vorgangStatusZuToken } from "../../components/apple/status";
import { EmptyState } from "../../components/EmptyState";
import { SkeletonList } from "../../components/Skeleton";
import { STATUS_LABEL } from "../../config/vorgangDarstellung";
import { useKundenAuth } from "../../context/KundenAuthContext";
import type { PortalRechnung, PortalVorgang } from "../../types";
import { RECHNUNG_STATUS_LABEL, istRechnungUeberfaellig } from "../../utils/buchhaltung";
import { openPdfBlob } from "../../utils/pdf";
import { STATUS_ERKLAERUNG, VORGANG_SCHRITTE, VORGANG_SCHRITT_INDEX } from "./status";

const OFFEN = ["in_arbeit", "wartet_kunde", "geplant", "neu"] as const;

/** Der Auftrag, um den es dem Kunden gerade geht: laufende zuerst, dann
 * wartende, geplante, neue -- innerhalb davon der zuletzt bewegte. */
function aktuellerAuftrag(vorgaenge: PortalVorgang[]): PortalVorgang | null {
  for (const status of OFFEN) {
    const treffer = vorgaenge
      .filter((v) => v.status === status)
      .sort((a, b) => b.last_activity_at.localeCompare(a.last_activity_at));
    if (treffer[0]) return treffer[0];
  }
  return null;
}

function offeneRechnung(rechnungen: PortalRechnung[]): PortalRechnung | null {
  const offen = rechnungen.filter(
    (r) => !r.ist_storno && r.status !== "entwurf" && r.status !== "bezahlt" && r.status !== "storniert" && Number(r.offener_betrag) > 0,
  );
  // Ueberfaellige zuerst, sonst die naechste Faelligkeit.
  offen.sort((a, b) => Number(istRechnungUeberfaellig(b)) - Number(istRechnungUeberfaellig(a)) || (a.faellig_am ?? "9").localeCompare(b.faellig_am ?? "9"));
  return offen[0] ?? null;
}

const EUR = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const datum = (iso: string) => new Date(iso).toLocaleDateString("de-DE");

function AuftragKarte({ vorgang }: { vorgang: PortalVorgang }) {
  return (
    <Karte>
      <div className="flex items-center gap-2 pt-1">
        <StatusPille status={vorgangStatusZuToken(vorgang.status)} label={STATUS_LABEL[vorgang.status]} />
        <span className="text-meta text-label3">Auftrag {vorgang.vorgangsnummer}</span>
      </div>
      <h2 className="mt-2 mb-1 text-[20px] leading-[26px] font-semibold tracking-[-0.02em] text-label">{vorgang.titel}</h2>
      <p className="text-fliess text-label2">{STATUS_ERKLAERUNG[vorgang.status]}</p>
      <StatusSchritte
        className="mt-[18px]"
        schritte={VORGANG_SCHRITTE}
        aktuell={VORGANG_SCHRITT_INDEX[vorgang.status]}
        status={vorgangStatusZuToken(vorgang.status)}
        ariaLabel="Fortschritt Ihres Auftrags"
      />
      <div className="mt-[18px] flex flex-wrap items-center gap-2 border-t border-sep pt-4">
        <Link to={`/portal/vorgaenge/${vorgang.id}`} className="btn-ap inline-flex items-center gap-1.5 px-3">
          <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" />
          Verlauf ansehen
        </Link>
        <Link to="/portal/angebote" className="btn-ap inline-flex items-center gap-1.5 px-3">
          <FileText size={15} strokeWidth={1.75} aria-hidden="true" />
          Angebote
        </Link>
        {vorgang.faelligkeit_am && (
          <span className="ml-auto basis-full text-sekundaer sm:basis-auto text-label3">voraussichtlich fertig am {datum(vorgang.faelligkeit_am)}</span>
        )}
      </div>
    </Karte>
  );
}

function RechnungKarte({ rechnung }: { rechnung: PortalRechnung }) {
  const ueberfaellig = istRechnungUeberfaellig(rechnung);
  const pdf = useMutation({ mutationFn: () => kundenportalApi.rechnungPdf(rechnung.id), onSuccess: openPdfBlob });
  return (
    <Karte
      titel="Offene Rechnung"
      aktion={
        <StatusPille
          status={ueberfaellig ? "fehlt" : "neu"}
          label={ueberfaellig ? "Überfällig" : rechnung.faellig_am ? `Fällig ${datum(rechnung.faellig_am)}` : RECHNUNG_STATUS_LABEL[rechnung.status]}
        />
      }
    >
      <div className="text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-label tabular-nums">
        {EUR.format(Number(rechnung.offener_betrag))}
      </div>
      <div className="text-sekundaer text-label2">{rechnung.rechnungsnummer} · Restbetrag</div>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={() => pdf.mutate()} disabled={pdf.isPending} className="btn-ap inline-flex items-center gap-1.5 px-3 disabled:opacity-50">
          <Download size={15} strokeWidth={1.75} aria-hidden="true" />
          {pdf.isPending ? "Lädt…" : "PDF"}
        </button>
        <Link to="/portal/rechnungen" className="btn-ap px-3">Alle Rechnungen</Link>
      </div>
      {pdf.isError && <p role="alert" className="mt-2 text-sekundaer text-st-fehlt">PDF konnte nicht geladen werden.</p>}
    </Karte>
  );
}

export function PortalUebersichtPage() {
  const { currentKunde } = useKundenAuth();
  const vorgaenge = useQuery({ queryKey: ["portal-vorgaenge"], queryFn: kundenportalApi.vorgaenge });
  const rechnungen = useQuery({ queryKey: ["portal-rechnungen"], queryFn: kundenportalApi.rechnungen });
  const anlagen = useQuery({ queryKey: ["portal-anlagen"], queryFn: kundenportalApi.anlagen });

  const auftrag = aktuellerAuftrag(vorgaenge.data ?? []);
  const rechnung = offeneRechnung(rechnungen.data ?? []);
  const aktiveAnlagen = (anlagen.data ?? []).filter((a) => a.aktiv);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[14rem] flex-1">
          <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-label">
            Guten Tag{currentKunde?.name ? `, ${currentKunde.name}` : ""}
          </h1>
          {currentKunde?.kunde_name && <p className="mt-1 text-[15px] text-label2">{currentKunde.kunde_name}</p>}
        </div>
        <Link to="/portal/anfragen" className="btn-ap-primary inline-flex h-10 items-center gap-1.5 px-4">
          <Plus size={16} strokeWidth={2} aria-hidden="true" />
          Neue Anfrage stellen
        </Link>
      </div>

      {vorgaenge.isLoading || rechnungen.isLoading ? (
        <SkeletonList count={3} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          {auftrag ? (
            <AuftragKarte vorgang={auftrag} />
          ) : (
            <Karte titel="Aktueller Auftrag">
              <EmptyState icon={Wrench} text="Zurzeit läuft kein Auftrag." />
            </Karte>
          )}
          {rechnung ? (
            <RechnungKarte rechnung={rechnung} />
          ) : (
            <Karte titel="Offene Rechnung">
              <p className="text-fliess text-label2">Keine offenen Rechnungen.</p>
            </Karte>
          )}
        </div>
      )}

      {aktiveAnlagen.length > 0 && (
        <Karte titel="Ihre Anlagen" innen={false}>
          <ul>
            {aktiveAnlagen.map((a) => (
              <li key={a.id} className="flex h-14 items-center gap-3 border-t border-sep px-5">
                <SymbolKachel icon={Wrench} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-label">{a.bezeichnung}</div>
                  {(a.anlagentyp || a.hersteller) && (
                    <div className="truncate text-sekundaer text-label3">{[a.anlagentyp, a.hersteller].filter(Boolean).join(" · ")}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Karte>
      )}
    </div>
  );
}
