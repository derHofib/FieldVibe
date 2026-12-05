import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarClock, CheckCheck, ChevronDown, Clock, FileText, Folder, Euro, Pencil, Plus, Receipt } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { angeboteApi, auftraegeApi, rechnungenApi } from "../../api/endpoints";
import { AktionsMenue } from "../../components/AktionsMenue";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { Karte } from "../../components/apple/Karte";
import { PulldownMenu } from "../../components/apple/PulldownMenu";
import { ReiterLeiste } from "../../components/apple/ReiterLeiste";
import { StatusSchritte } from "../../components/apple/StatusSchritte";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { FehlerZustand } from "../../components/FehlerZustand";
import { DetailSkeleton } from "../../components/Skeleton";
import { ZeitSummenBlock } from "../../components/ZeitSummenBlock";
import { useAuth } from "../../context/AuthContext";
import { VorgangDetailPage } from "../../pages/feld/VorgangDetailPage";
import { LEISTUNGSTYP_LABEL } from "../../config/vorgangDarstellung";
import type { AuftragDetail } from "../../types";
import { formatEuro } from "../../utils/format";
import { auftragStatusZuToken, istVorgangErledigt, projektLink } from "../../utils/verknuepfung";
import { AuftragAnlagenKarte } from "./AuftragAnlagenKarte";
import { AuftragDetailPanel } from "./AuftragDetailPanel";
import { AuftragDokumenteReiter } from "./AuftragDokumenteReiter";
import { AuftragEinsaetzeReiter } from "./AuftragEinsaetzeReiter";
import { AuftragOrtKarte } from "./AuftragOrtKarte";
import { AuftragPositionenReiter } from "./AuftragPositionenReiter";
import { AuftragVerlauf } from "./AuftragVerlauf";
import { AuftragStatusZeile, DokumenteKarte, EinsaetzeKarte } from "./AuftragBausteine";
import { abgerechnetAnteil, formatMinuten, formatTermin, statusSchritte } from "./auftragDarstellung";

type Reiter = "uebersicht" | "einsaetze" | "dokumente" | "zeit" | "positionen" | "anlagen" | "verlauf";
const REITER_WERTE: Reiter[] = ["uebersicht", "einsaetze", "dokumente", "zeit", "positionen", "anlagen", "verlauf"];

function Balken({ anteil, klasse = "bg-chart" }: { anteil: number; klasse?: string }) {
  return (
    <div aria-hidden="true" className="mt-2 h-[5px] overflow-hidden rounded-[9px] bg-fill2">
      <div className={`h-full rounded-[9px] ${klasse}`} style={{ width: `${anteil}%` }} />
    </div>
  );
}

/** Auftrag-Detail (Seitentyp 3): Kopf mit Status und Aktionen, Reiter, Übersicht mit Verlauf. `/auftraege/:id` und
 * `/auftraege/:id/einsaetze/:vorgangId` (= Reiter "Einsätze" mit gewähltem Einsatz). */
export function OfficeAuftragDetailPage() {
  const { id, vorgangId } = useParams<{ id: string; vorgangId?: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { hatRecht } = useAuth();
  const [bearbeiten, setBearbeiten] = useState(false);

  const darfAnlegen = hatRecht("vorgaenge", "erstellen");
  const darfBearbeiten = hatRecht("vorgaenge", "bearbeiten");
  const darfAbrechnen = hatRecht("abrechnung", "erstellen");

  const { data: auftrag, error, isLoading, refetch } = useQuery({
    queryKey: ["auftraege", id],
    queryFn: () => auftraegeApi.get(id!),
    enabled: !!id,
  });
  const { data: dokumente } = useQuery({
    queryKey: ["auftraege", id, "dokumente", { vorgangId: "" }],
    queryFn: () => auftraegeApi.dokumente(id!),
    enabled: !!id,
  });

  const angebotAnlegen = useMutation({
    mutationFn: (a: AuftragDetail) => angeboteApi.create({ kunde_id: a.kunde_id!, vorgang_id: a.erster_einsatz_id ?? a.einsaetze[0]?.id ?? null }),
    onSuccess: (angebot) => navigate(`/angebote/${angebot.id}`),
  });
  const rechnungAnlegen = useMutation({
    mutationFn: (a: AuftragDetail) => {
      // auftrag_id kennt der Server seit "Auftrag zentral"; der Client-Typ der Anlage noch nicht.
      const body: Parameters<typeof rechnungenApi.create>[0] & { auftrag_id?: string } = {
        kunde_id: a.rechnung_an_kunde_id ?? a.kunde_id!,
        auftrag_id: a.id,
      };
      return rechnungenApi.create(body);
    },
    onSuccess: (rechnung) => navigate(`/rechnungen/${rechnung.id}`),
  });

  if (isLoading) return <DetailSkeleton />;
  if (error || !auftrag) return <FehlerZustand fehler={error} was="Der Auftrag" onErneut={() => void refetch()} />;

  const einsaetze = auftrag.einsaetze ?? [];
  const gesamt = auftrag.einsaetze_gesamt ?? einsaetze.length;
  const erledigt = auftrag.einsaetze_erledigt ?? einsaetze.filter((e) => istVorgangErledigt(e.status)).length;
  const summen = auftrag.summen;
  const reiter: Reiter = vorgangId ? "einsaetze" : (REITER_WERTE.find((r) => r === params.get("reiter")) ?? "uebersicht");
  const waehle = (r: Reiter) => {
    if (r === "uebersicht") navigate(`/auftraege/${auftrag.id}`);
    else navigate(`/auftraege/${auftrag.id}?reiter=${r}`);
  };

  const mitAngebot = summen?.angebot_netto != null || auftrag.status === "angebot" || (dokumente ?? []).some((d) => d.art === "angebot");
  const { schritte, aktuell } = statusSchritte(auftrag.status, mitAngebot);
  const ort = [auftrag.standort?.bezeichnung, auftrag.einheit].filter(Boolean).join(", ");
  const projektName = auftrag.projekt_name;
  const einEinsatz = einsaetze.length === 1;
  const anteil = abgerechnetAnteil(summen);
  const fortschritt = gesamt > 0 ? Math.round((erledigt / gesamt) * 100) : 0;
  const hatKunde = !!auftrag.kunde_id;

  const dokumentMenue = [
    ...(darfAbrechnen && hatKunde
      ? [{ label: "Angebot anlegen", icon: FileText, disabled: angebotAnlegen.isPending, onSelect: () => angebotAnlegen.mutate(auftrag) }]
      : []),
    ...(einsaetze.length > 0
      ? [
          {
            label: "Protokoll ausfüllen",
            onSelect: () => navigate(`/auftraege/${auftrag.id}/einsaetze/${auftrag.erster_einsatz_id ?? einsaetze[0].id}`),
          },
        ]
      : []),
    { label: "Datei hochladen", onSelect: () => waehle("dokumente") },
  ];

  return (
    <div>
      <div className="mb-4">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 text-sekundaer text-label2">
          <button type="button" onClick={() => navigate("/auftraege")} className="inline-flex items-center gap-1.5 hover:text-label">
            ← Aufträge
          </button>
          <span className="text-label3" aria-hidden="true">
            /
          </span>
          <span className="font-medium tabular-nums">{auftrag.auftragsnummer ?? "Auftrag"}</span>
        </div>
        {projektName && auftrag.projekt_id && (
          <VerknuepfungsLink to={projektLink(auftrag.projekt_id)} className="mb-1.5 text-sekundaer text-label2">
            <Folder size={13} strokeWidth={1.75} aria-hidden="true" />
            {projektName}
          </VerknuepfungsLink>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <AuftragStatusZeile auftrag={auftrag} />
              {auftrag.leistungstyp && (
                <span className="inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-fill px-2.5 text-meta font-medium text-label2">
                  {LEISTUNGSTYP_LABEL[auftrag.leistungstyp] ?? auftrag.leistungstyp}
                </span>
              )}
              {auftrag.abrechnungsart && (
                <span className="inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-fill px-2.5 text-meta font-medium text-label2">
                  {auftrag.abrechnungsart.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}
                </span>
              )}
            </div>
            <h1 className="ap-heading text-titel-desktop font-semibold text-label">{auftrag.titel}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-fliess text-label2">
              {auftrag.kunde_id && auftrag.kunde_name && <VerknuepfungsLink to={`/kunden/${auftrag.kunde_id}`}>{auftrag.kunde_name}</VerknuepfungsLink>}
              {ort && <span>· {ort}</span>}
              {auftrag.kunden_referenz && <span>· Ihr Zeichen {auftrag.kunden_referenz}</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PulldownMenu
              ariaLabel="Dokument"
              ausrichtung="rechts"
              items={dokumentMenue}
              trigger={({ toggeln, triggerRef, offen }) => (
                <button ref={triggerRef} type="button" onClick={toggeln} aria-haspopup="menu" aria-expanded={offen} className="btn-ap">
                  <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
                  Dokument
                  <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            />
            {darfAbrechnen && hatKunde && (
              <button type="button" disabled={rechnungAnlegen.isPending} onClick={() => rechnungAnlegen.mutate(auftrag)} className="btn-ap">
                <Receipt size={14} strokeWidth={1.75} aria-hidden="true" />
                Rechnung
              </button>
            )}
            {darfAnlegen && (
              <button type="button" onClick={() => navigate(`/neu?auftrag_id=${auftrag.id}`)} className="btn-ap-primary">
                <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                Einsatz
              </button>
            )}
            {darfBearbeiten && (
              <AktionsMenue label="Weitere Aktionen" eintraege={[{ label: "Auftrag bearbeiten", icon: Pencil, onClick: () => setBearbeiten(true) }]} />
            )}
          </div>
        </div>
        {(angebotAnlegen.isError || rechnungAnlegen.isError) && (
          <p role="alert" className="mt-2 text-sekundaer text-st-fehlt">
            Das Dokument konnte nicht angelegt werden.
          </p>
        )}
      </div>

      <StatusSchritte
        schritte={schritte}
        aktuell={aktuell}
        status={auftragStatusZuToken(auftrag.status)}
        ariaLabel="Auftragsstatus"
        className="mb-4"
      />

      <ReiterLeiste
        ariaLabel="Auftrag"
        className="mb-4"
        aktiv={reiter}
        onWaehle={waehle}
        reiter={[
          { wert: "uebersicht", label: "Übersicht" },
          { wert: "einsaetze", label: "Einsätze", zaehler: `${erledigt}/${gesamt}` },
          { wert: "dokumente", label: "Dokumente", zaehler: summen?.dokumente },
          { wert: "zeit", label: "Zeit", zaehler: summen ? formatMinuten(summen.zeit_minuten) : undefined },
          { wert: "positionen", label: "Positionen" },
          { wert: "anlagen", label: "Anlagen", zaehler: summen?.anlagen },
          { wert: "verlauf", label: "Verlauf", zaehler: summen?.verlauf },
        ]}
      />

      {reiter === "uebersicht" && (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
          <div className="min-w-0 space-y-4">
            {einEinsatz ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-ap-md)] bg-fill px-4 py-2.5 text-fliess text-label2">
                  <span>Dieser Auftrag hat einen Einsatz, er wird hier direkt angezeigt.</span>
                  {darfAnlegen && (
                    <button type="button" onClick={() => navigate(`/neu?auftrag_id=${auftrag.id}`)} className="btn-ap">
                      <Plus size={14} strokeWidth={2} aria-hidden="true" />
                      Weiterer Einsatz
                    </button>
                  )}
                </div>
                <VorgangDetailPage id={einsaetze[0].id} layout="dicht" />
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
                  <EckdatenKachel
                    icon={CheckCheck}
                    label="Einsätze"
                    wert={
                      <span>
                        {erledigt} <span className="text-sekundaer font-normal text-label2">von {gesamt} erledigt</span>
                      </span>
                    }
                    extra={<Balken anteil={fortschritt} klasse="bg-st-erledigt-dot" />}
                  />
                  <EckdatenKachel
                    icon={CalendarClock}
                    label="Nächster Termin"
                    wert={auftrag.naechster_termin ? formatTermin(auftrag.naechster_termin.start_at) : "–"}
                    zweiteZeile={
                      auftrag.naechster_termin
                        ? [auftrag.naechster_termin.einsatz_titel, auftrag.naechster_termin.user_name].filter(Boolean).join(" · ")
                        : "kein Termin geplant"
                    }
                  />
                  <EckdatenKachel
                    icon={Clock}
                    label="Zeit"
                    wert={summen ? formatMinuten(summen.zeit_minuten) : "–"}
                    zweiteZeile="Std. erfasst"
                  />
                  <EckdatenKachel
                    icon={Euro}
                    label="Abgerechnet"
                    wert={summen ? formatEuro(summen.abgerechnet_netto) : "–"}
                    zweiteZeile={summen?.angebot_netto != null ? `von ${formatEuro(summen.angebot_netto)} Angebot` : "kein Angebot"}
                    extra={
                      anteil != null ? (
                        <>
                          <Balken anteil={anteil} klasse="bg-tint-solid" />
                          <div className="mt-1 text-meta text-label3">
                            {formatEuro(summen!.abgerechnet_netto)} von {formatEuro(summen!.angebot_netto!)}
                          </div>
                        </>
                      ) : undefined
                    }
                  />
                </div>
                <EinsaetzeKarte auftragId={auftrag.id} einsaetze={einsaetze} darfAnlegen={darfAnlegen} />
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <DokumenteKarte dokumente={dokumente} gesamt={summen?.dokumente ?? dokumente?.length ?? 0} onAlle={() => waehle("dokumente")} />
                  <AuftragOrtKarte auftrag={auftrag} />
                </div>
              </>
            )}
          </div>
          <div className="min-w-0 xl:sticky xl:top-5">
            <AuftragVerlauf auftragId={auftrag.id} einsaetze={einsaetze} />
          </div>
        </div>
      )}

      {reiter === "einsaetze" && (
        <AuftragEinsaetzeReiter auftrag={auftrag} vorgangId={vorgangId} darfAnlegen={darfAnlegen} darfSortieren={darfBearbeiten} />
      )}
      {reiter === "dokumente" && <AuftragDokumenteReiter auftragId={auftrag.id} einsaetze={einsaetze} darfBearbeiten={darfBearbeiten} />}
      {reiter === "zeit" && (
        <Karte className="max-w-3xl">
          <ZeitSummenBlock filter={{ auftrag_id: auftrag.id }} />
        </Karte>
      )}
      {reiter === "positionen" && <AuftragPositionenReiter auftragId={auftrag.id} einsaetze={einsaetze} summen={summen} />}
      {reiter === "anlagen" && (
        <Karte className="max-w-3xl">
          <AuftragAnlagenKarte auftragId={auftrag.id} />
        </Karte>
      )}
      {reiter === "verlauf" && <AuftragVerlauf auftragId={auftrag.id} einsaetze={einsaetze} voll />}

      {bearbeiten && <AuftragDetailPanel auftrag={auftrag} onClose={() => setBearbeiten(false)} onGeloescht={() => navigate("/auftraege")} />}
    </div>
  );
}
