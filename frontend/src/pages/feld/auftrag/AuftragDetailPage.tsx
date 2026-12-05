import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Image as ImageIcon,
  Mail,
  Navigation,
  Paperclip,
  Phone,
  Play,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";

import { ApiError, apiFetchBlob } from "../../../api/client";
import { auftraegeApi, vorgaengeApi } from "../../../api/endpoints";
import { StatusPille } from "../../../components/apple/StatusPille";
import { vorgangStatusZuToken } from "../../../components/apple/status";
import { FehlerZustand } from "../../../components/FehlerZustand";
import { FeldDetailKopf } from "../../../components/feld/FeldDetailKopf";
import { FeldAbschnitt, FeldKartenListe, FeldKachel, FeldZeile } from "../../../components/feld/FeldListe";
import { FeldHauptaktion } from "../../../components/feld/FeldHauptaktion";
import { DetailSkeleton } from "../../../components/Skeleton";
import { fehlerText, useToast } from "../../../components/Toast";
import { STATUS_LABEL } from "../../../config/vorgangDarstellung";
import { useAuth } from "../../../context/AuthContext";
import { queueStatusChange } from "../../../offline/outbox";
import type { AuftragDetail, AuftragDokument, AuftragDokumentArt, EinsatzKurz, VorgangStatus } from "../../../types";
import { downloadBlob } from "../../../utils/download";
import { openPdfBlob } from "../../../utils/pdf";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken } from "../../../utils/verknuepfung";
import { telHref } from "../../../utils/vorOrt";
import { SCHNELL } from "../vorgang/VorgangKopf";
import { adresseAlsZeile } from "../vorgang/konstanten";
import { alsUhr, dokumentHerkunft, einsatzPositionText, flacherEinsatz, meinEinsatz } from "./einsatz";

const ART_ICON: Record<AuftragDokumentArt, LucideIcon> = {
  angebot: FileText,
  rechnung: Receipt,
  abschlag: Receipt,
  formular: ClipboardCheck,
  foto: ImageIcon,
  datei: Paperclip,
  mail: Mail,
  telefonat: Phone,
};

const DOKUMENTE_KURZ = 3;

function terminText(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
}

/** "Dein Einsatz"-Karte (Mockup: dunkel hell / Lime dunkel). Läuft die eigene Zeit, zählt sie hoch. */
function MeinEinsatzKarte({
  einsatz,
  gesamt,
  laeuftSeit,
  onOeffnen,
}: {
  einsatz: EinsatzKurz;
  gesamt: number;
  laeuftSeit: string | null;
  onOeffnen: () => void;
}) {
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    if (!laeuftSeit) return;
    setJetzt(Date.now());
    const t = setInterval(() => setJetzt(Date.now()), 1000);
    return () => clearInterval(t);
  }, [laeuftSeit]);
  const start = laeuftSeit ? new Date(laeuftSeit) : null;
  const position = einsatzPositionText(einsatz.einsatz_position, gesamt);
  const kopf = gesamt > 1 ? `Dein Einsatz · ${einsatz.einsatz_position} von ${gesamt}` : "Dein Einsatz";
  const unter = start
    ? `Läuft seit ${start.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`
    : [STATUS_LABEL[einsatz.status], terminText(einsatz.naechster_termin_start)].filter(Boolean).join(" · ");

  return (
    <button
      type="button"
      onClick={onOeffnen}
      aria-label={`Einsatz öffnen: ${position ?? einsatz.titel}`}
      className="card-feld w-full rounded-[18px] bg-tint-solid px-4 py-3.5 text-left text-tint-on"
    >
      <span className="flex items-center justify-between gap-3 text-sekundaer font-semibold">
        <span>{kopf}</span>
        <span className="opacity-80">{einsatz.vorgangsnummer}</span>
      </span>
      <span className="mt-1 block text-zeile leading-[24px] font-[650] tracking-[-0.015em]">{einsatz.titel}</span>
      <span className="mt-2 flex items-end justify-between gap-3">
        <span className="text-sekundaer opacity-85">{unter}</span>
        {start && (
          <span role="timer" aria-label={`Laufzeit ${alsUhr((jetzt - start.getTime()) / 1000)}`} className="text-[34px] leading-10 font-semibold tracking-[-0.03em]">
            {alsUhr((jetzt - start.getTime()) / 1000).slice(0, 5)}
          </span>
        )}
      </span>
    </button>
  );
}

function DokumentZeile({
  dokument,
  einsaetze,
  last,
  onOeffnen,
}: {
  dokument: AuftragDokument;
  einsaetze: EinsatzKurz[];
  last: boolean;
  onOeffnen: (d: AuftragDokument) => void;
}) {
  const oeffenbar = !!(dokument.link || dokument.vorschau_url || dokument.download_url);
  return (
    <FeldZeile
      kachel={<FeldKachel icon={ART_ICON[dokument.art] ?? Paperclip} groesse={36} />}
      titel={dokument.titel}
      unter={[dokumentHerkunft(dokument, einsaetze), dokument.untertitel].filter(Boolean).join(" · ")}
      onClick={oeffenbar ? () => onOeffnen(dokument) : undefined}
      last={last}
    />
  );
}

/** Auftrag in der Feld-App (Mockup feld-auftrag): Dein Einsatz, Schnellaktionen, Dokumente, alle Einsätze.
 * Ein-Einsatz-Aufträge zeigen direkt den Einsatz. */
export function AuftragDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const toast = useToast();
  const [alleDokumente, setAlleDokumente] = useState(false);

  const { data: auftrag, isLoading, error, refetch } = useQuery<AuftragDetail>({
    queryKey: ["auftrag", id],
    queryFn: () => auftraegeApi.get(id!),
    enabled: !!id,
  });
  const flach = auftrag ? flacherEinsatz(auftrag.einsaetze) : null;
  const { data: dokumente } = useQuery({
    queryKey: ["auftrag-dokumente", id],
    queryFn: () => auftraegeApi.dokumente(id!),
    // Beim flachen Ein-Einsatz-Auftrag leitet die Seite sofort um.
    enabled: !!id && !!auftrag && !flach,
  });

  const mein = auftrag ? meinEinsatz(auftrag.einsaetze, currentUser?.id) : null;

  // Gleiche Regel wie die Vorgang-Detailseite: echte Ablehnung zeigen, bei Netzfehler in die Outbox.
  const statusMutation = useMutation({
    meta: { erfolg: "Status geändert" },
    mutationFn: async ({ vorgangId, status }: { vorgangId: string; status: VorgangStatus }) => {
      try {
        return await vorgaengeApi.update(vorgangId, { status });
      } catch (err) {
        if (err instanceof ApiError) throw err;
        await queueStatusChange(vorgangId, status);
        return null;
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["auftrag", id] });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      void queryClient.invalidateQueries({ queryKey: ["auftraege"] });
    },
    onError: (err) => toast.fehler(fehlerText(err, "Status konnte nicht geändert werden.")),
  });

  if (isLoading) return <DetailSkeleton />;
  if (error || !auftrag) return <FehlerZustand fehler={error} was="Der Auftrag" onErneut={() => void refetch()} />;
  // Ein Einsatz: die Einsatz-Seite ist der Auftrag (kein Zwischenschritt); replace, damit "Zurück" nicht zurückspringt.
  if (flach) return <Navigate to={`/vorgaenge/${flach.id}`} replace />;

  const gesamt = auftrag.einsaetze.length;
  const sortiert = [...auftrag.einsaetze].sort((a, b) => a.einsatz_position - b.einsatz_position);
  const alleDok = [...(dokumente ?? [])].sort((a, b) => b.datum.localeCompare(a.datum));
  const sichtbareDok = alleDokumente ? alleDok : alleDok.slice(0, DOKUMENTE_KURZ);
  const erledigt = auftrag.einsaetze_erledigt ?? auftrag.vorgaenge_erledigt ?? 0;
  const telefon = auftrag.ansprechpartner?.telefon ?? null;
  const routeZiel = adresseAlsZeile(auftrag.standort?.adresse);
  const routeHref = routeZiel ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(routeZiel)}` : null;
  const laeuftSeit = mein && auftrag.laeuft && auftrag.laeuft.vorgang_id === mein.id && auftrag.laeuft.user_id === currentUser?.id ? auftrag.laeuft.start_at : null;

  const hauptaktion =
    mein && (mein.status === "neu" || mein.status === "geplant")
      ? { icon: Play, label: "Einsatz starten", los: () => statusMutation.mutate({ vorgangId: mein.id, status: "in_arbeit" }) }
      : mein && mein.status === "in_arbeit"
        ? { icon: CheckCircle2, label: "Einsatz fertig melden", los: () => statusMutation.mutate({ vorgangId: mein.id, status: "abgeschlossen" }) }
        : mein && mein.status === "wartet_kunde"
          ? { icon: ChevronRight, label: "Einsatz öffnen", los: () => navigate(`/vorgaenge/${mein.id}`) }
          : null;

  async function dokumentOeffnen(d: AuftragDokument) {
    try {
      if (d.art === "foto" && (d.vorschau_url ?? d.download_url)) {
        openPdfBlob(await apiFetchBlob((d.vorschau_url ?? d.download_url)!));
      } else if (d.download_url) {
        downloadBlob(await apiFetchBlob(d.download_url), d.titel);
      } else if (d.link) {
        navigate(d.link);
      } else if (d.vorschau_url) {
        openPdfBlob(await apiFetchBlob(d.vorschau_url));
      }
    } catch (err) {
      toast.fehler(fehlerText(err, "Das Dokument konnte nicht geöffnet werden."));
    }
  }

  return (
    <div className="space-y-4 px-1">
      <FeldDetailKopf
        titel={auftrag.titel}
        ueber={[auftrag.auftragsnummer, auftrag.projekt_name].filter(Boolean).join(" · ") || undefined}
        unter={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {auftrag.kunde_name && <span>{auftrag.kunde_name}</span>}
            <StatusPille groesse="feld" status={auftragStatusZuToken(auftrag.status)} label={AUFTRAG_STATUS_LABEL[auftrag.status]} />
          </span>
        }
      />

      {mein ? (
        <MeinEinsatzKarte einsatz={mein} gesamt={gesamt} laeuftSeit={laeuftSeit} onOeffnen={() => navigate(`/vorgaenge/${mein.id}`)} />
      ) : (
        <p className="rounded-[var(--radius-ap-card)] bg-fill px-4 py-3 text-sekundaer text-label2">
          Du hast in diesem Auftrag keinen offenen Einsatz. Du siehst den Auftrag lesend.
        </p>
      )}

      {mein && (
        <div className="grid auto-cols-fr grid-flow-col gap-2" role="group" aria-label="Schnellaktionen">
          {telefon && (
            <a href={telHref(telefon)} className={SCHNELL}>
              <Phone size={20} strokeWidth={1.75} aria-hidden="true" />
              Anrufen
            </a>
          )}
          {routeHref && (
            <a href={routeHref} target="_blank" rel="noopener noreferrer" className={SCHNELL}>
              <Navigation size={20} strokeWidth={1.75} aria-hidden="true" />
              Route
            </a>
          )}
          <button type="button" onClick={() => navigate(`/vorgaenge/${mein.id}/verlauf`)} className={SCHNELL}>
            <Camera size={20} strokeWidth={1.75} aria-hidden="true" />
            Foto
          </button>
          <button type="button" onClick={() => navigate(`/vorgaenge/${mein.id}#abschnitt-uebersicht`)} className={SCHNELL}>
            <ClipboardCheck size={20} strokeWidth={1.75} aria-hidden="true" />
            Arbeitsschein
          </button>
        </div>
      )}

      {alleDok.length > 0 && (
        <section aria-label="Dokumente">
          <FeldAbschnitt
            titel="Dokumente"
            rechts={
              alleDok.length > DOKUMENTE_KURZ ? (
                <button type="button" onClick={() => setAlleDokumente((v) => !v)} aria-expanded={alleDokumente}>
                  {alleDokumente ? "Weniger" : `Alle ${alleDok.length}`}
                </button>
              ) : undefined
            }
          />
          <FeldKartenListe>
            {sichtbareDok.map((d, i) => (
              <DokumentZeile key={`${d.art}-${d.id}`} dokument={d} einsaetze={auftrag.einsaetze} last={i === sichtbareDok.length - 1} onOeffnen={dokumentOeffnen} />
            ))}
          </FeldKartenListe>
        </section>
      )}

      <section aria-label="Alle Einsätze">
        <FeldAbschnitt titel="Alle Einsätze" rechts={`${erledigt} von ${gesamt} erledigt`} />
        <FeldKartenListe>
          {sortiert.map((e, i) => {
            const eigener = e.id === mein?.id;
            const person = e.zugewiesener_name ?? e.partner_name;
            const unter = e.nur_kurz ? undefined : [person, terminText(e.naechster_termin_start)].filter(Boolean).join(" · ");
            return (
              <div key={e.id} className={eigener ? "bg-acc-soft" : undefined} data-eigener={eigener ? "" : undefined}>
                <FeldZeile
                  kachel={<FeldKachel initialen={String(e.einsatz_position)} groesse={36} />}
                  titel={e.titel}
                  titelZweizeilig
                  unter={unter}
                  rechts={<StatusPille groesse="feld" status={vorgangStatusZuToken(e.status)} label={STATUS_LABEL[e.status]} />}
                  onClick={e.nur_kurz ? undefined : () => navigate(`/vorgaenge/${e.id}`)}
                  last={i === sortiert.length - 1}
                />
              </div>
            );
          })}
        </FeldKartenListe>
      </section>

      {hauptaktion && (
        <FeldHauptaktion icon={hauptaktion.icon} onClick={hauptaktion.los} disabled={statusMutation.isPending} mitNav>
          {hauptaktion.label}
        </FeldHauptaktion>
      )}
    </div>
  );
}
