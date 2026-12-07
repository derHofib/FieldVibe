import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, FileText, Folder, Pencil, Plus, Receipt } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { angeboteApi, auftraegeApi } from "../../api/endpoints";
import { AktionsMenue } from "../../components/AktionsMenue";
import { PulldownMenu } from "../../components/apple/PulldownMenu";
import { ReiterLeiste } from "../../components/apple/ReiterLeiste";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { FehlerZustand } from "../../components/FehlerZustand";
import { DetailSkeleton } from "../../components/Skeleton";
import { LEISTUNGSTYP_LABEL } from "../../config/vorgangDarstellung";
import { useAuth } from "../../context/AuthContext";
import type { AuftragDetail } from "../../types";
import { istModulAktiv } from "../../utils/module";
import { istVorgangErledigt, projektLink } from "../../utils/verknuepfung";
import { RechnungAusAuftragDialog } from "../rechnungen/RechnungAusAuftragDialog";
import { AuftragAbrechnungReiter } from "./AuftragAbrechnungReiter";
import { AuftragArbeitReiter } from "./AuftragArbeitReiter";
import { AuftragStatusZeile } from "./AuftragBausteine";
import { AuftragDetailPanel } from "./AuftragDetailPanel";
import { AuftragDokumenteReiter } from "./AuftragDokumenteReiter";
import { AuftragEinsaetzeReiter } from "./AuftragEinsaetzeReiter";
import { AuftragUebersichtReiter, NaechsterSchrittStreifen, abrechnungsartText } from "./AuftragUebersicht";
import { AuftragVerlauf } from "./AuftragVerlauf";
import {
  type AssistentArt,
  type AuftragReiter,
  type NaechsterSchritt,
  abrechnungZaehler,
  naechsterSchritt,
  reiterAusParam,
} from "./auftragAbrechnung";

const PILLE = "inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-fill px-2.5 text-meta font-medium text-label2";

/** Auftrag-Detail (Seitentyp 3, Konzept 5.0): Kopf mit Hauptaktion "Rechnung erstellen", Streifen "Nächster
 * Schritt", fünf Reiter Übersicht · Arbeit · Abrechnung · Dokumente · Verlauf. `/auftraege/:id/einsaetze/:vorgangId`
 * zeigt im Reiter Arbeit die volle Einsatzansicht. */
export function OfficeAuftragDetailPage() {
  const { id, vorgangId } = useParams<{ id: string; vorgangId?: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { currentUser, hatRecht } = useAuth();
  const [bearbeiten, setBearbeiten] = useState(false);
  const [assistent, setAssistent] = useState<AssistentArt | null>(null);

  const darfAnlegen = hatRecht("vorgaenge", "erstellen");
  const darfBearbeiten = hatRecht("vorgaenge", "bearbeiten");
  const darfAbrechnungSehen = hatRecht("abrechnung", "sehen") && istModulAktiv(currentUser, "abrechnung");
  const darfAbrechnen = darfAbrechnungSehen && hatRecht("abrechnung", "erstellen");

  const { reiter: paramReiter, umleiten } = reiterAusParam(params.get("reiter"));
  const reiter: AuftragReiter = vorgangId ? "arbeit" : paramReiter;
  useEffect(() => {
    if (umleiten && id) navigate(`/auftraege/${id}?reiter=${paramReiter}`, { replace: true });
  }, [umleiten, id, paramReiter, navigate]);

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
  const abrechnung = useQuery({
    queryKey: ["auftraege", id, "abrechnung"],
    queryFn: () => auftraegeApi.abrechnung(id!),
    enabled: !!id && darfAbrechnungSehen,
  });

  const angebotAnlegen = useMutation({
    mutationFn: (a: AuftragDetail) => angeboteApi.create({ kunde_id: a.kunde_id!, vorgang_id: a.erster_einsatz_id ?? a.einsaetze[0]?.id ?? null }),
    onSuccess: (angebot) => navigate(`/angebote/${angebot.id}`),
  });

  if (isLoading) return <DetailSkeleton />;
  if (error || !auftrag) return <FehlerZustand fehler={error} was="Der Auftrag" onErneut={() => void refetch()} />;

  const einsaetze = auftrag.einsaetze ?? [];
  const gesamt = auftrag.einsaetze_gesamt ?? einsaetze.length;
  const erledigt = auftrag.einsaetze_erledigt ?? einsaetze.filter((e) => istVorgangErledigt(e.status)).length;
  const summen = auftrag.summen;
  const hatKunde = !!auftrag.kunde_id;
  const waehle = (r: AuftragReiter) => navigate(r === "uebersicht" ? `/auftraege/${auftrag.id}` : `/auftraege/${auftrag.id}?reiter=${r}`);
  const schritt = naechsterSchritt(auftrag, abrechnung.data);

  const schrittAusfuehren = (s: NaechsterSchritt) => {
    const aktion = s.aktion;
    if (aktion.art === "angebot_anlegen") angebotAnlegen.mutate(auftrag);
    else if (aktion.art === "beleg_oeffnen") navigate(aktion.pfad);
    else if (aktion.art === "dispo") navigate("/dispo");
    else if (aktion.art === "einsatz_anlegen") navigate(`/neu?auftrag_id=${auftrag.id}`);
    else setAssistent("rechnung");
  };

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
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            Aufträge
          </button>
          <span className="text-label3" aria-hidden="true">
            /
          </span>
          <span className="font-medium tabular-nums">{auftrag.auftragsnummer ?? "Auftrag"}</span>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <AuftragStatusZeile auftrag={auftrag} />
              {auftrag.leistungstyp && <span className={PILLE}>{LEISTUNGSTYP_LABEL[auftrag.leistungstyp] ?? auftrag.leistungstyp}</span>}
              {auftrag.abrechnungsart && <span className={PILLE}>{abrechnungsartText(auftrag.abrechnungsart)}</span>}
              {auftrag.projekt_name && auftrag.projekt_id && (
                <VerknuepfungsLink to={projektLink(auftrag.projekt_id)} className="ml-1 text-sekundaer text-label2">
                  <Folder size={13} strokeWidth={1.75} aria-hidden="true" />
                  {auftrag.projekt_name}
                </VerknuepfungsLink>
              )}
            </div>
            <h1 className="ap-heading text-titel-desktop font-semibold text-label">{auftrag.titel}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-fliess text-label2">
              {auftrag.kunde_id && auftrag.kunde_name && <VerknuepfungsLink to={`/kunden/${auftrag.kunde_id}`}>{auftrag.kunde_name}</VerknuepfungsLink>}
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
            {darfAnlegen && (
              <button type="button" onClick={() => navigate(`/neu?auftrag_id=${auftrag.id}`)} className={darfAbrechnen && hatKunde ? "btn-ap" : "btn-ap-primary"}>
                <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                Einsatz
              </button>
            )}
            {darfAbrechnen && hatKunde && (
              <button type="button" onClick={() => setAssistent("rechnung")} className="btn-ap-primary">
                <Receipt size={14} strokeWidth={1.75} aria-hidden="true" />
                Rechnung erstellen
              </button>
            )}
            {darfBearbeiten && (
              <AktionsMenue label="Weitere Aktionen" eintraege={[{ label: "Auftrag bearbeiten", icon: Pencil, onClick: () => setBearbeiten(true) }]} />
            )}
          </div>
        </div>
        {angebotAnlegen.isError && (
          <p role="alert" className="mt-2 text-sekundaer text-st-fehlt">
            Das Angebot konnte nicht angelegt werden.
          </p>
        )}
      </div>

      <div className="mb-4">
        <NaechsterSchrittStreifen schritt={schritt} onAktion={() => schritt && schrittAusfuehren(schritt)} />
      </div>

      <ReiterLeiste
        ariaLabel="Auftrag"
        className="mb-4"
        aktiv={reiter}
        onWaehle={waehle}
        reiter={[
          { wert: "uebersicht", label: "Übersicht" },
          { wert: "arbeit", label: "Arbeit", zaehler: `${erledigt} / ${gesamt}` },
          ...(darfAbrechnungSehen ? [{ wert: "abrechnung" as const, label: "Abrechnung", zaehler: abrechnungZaehler(abrechnung.data) }] : []),
          { wert: "dokumente", label: "Dokumente", zaehler: summen?.dokumente },
          { wert: "verlauf", label: "Verlauf", zaehler: summen?.verlauf },
        ]}
      />

      {reiter === "uebersicht" && (
        <AuftragUebersichtReiter
          auftrag={auftrag}
          dokumente={dokumente}
          darfAnlegen={darfAnlegen}
          onReiter={waehle}
          onBearbeiten={darfBearbeiten ? () => setBearbeiten(true) : undefined}
        />
      )}
      {reiter === "arbeit" &&
        (vorgangId ? (
          <div>
            <button type="button" onClick={() => waehle("arbeit")} className="btn-ap-ghost mb-3 -ml-2">
              <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
              Alle Einsätze
            </button>
            <AuftragEinsaetzeReiter auftrag={auftrag} vorgangId={vorgangId} darfAnlegen={darfAnlegen} darfSortieren={darfBearbeiten} />
          </div>
        ) : (
          <AuftragArbeitReiter auftrag={auftrag} darfAnlegen={darfAnlegen} />
        ))}
      {reiter === "abrechnung" &&
        (darfAbrechnungSehen ? (
          <AuftragAbrechnungReiter
            auftrag={auftrag}
            abrechnung={abrechnung.data}
            fehler={abrechnung.error}
            onErneut={() => void abrechnung.refetch()}
            onAssistent={setAssistent}
          />
        ) : (
          <p className="py-10 text-center text-fliess text-label2">Für die Abrechnung fehlt dir die Berechtigung.</p>
        ))}
      {reiter === "dokumente" && <AuftragDokumenteReiter auftragId={auftrag.id} einsaetze={einsaetze} darfBearbeiten={darfBearbeiten} />}
      {reiter === "verlauf" && <AuftragVerlauf auftragId={auftrag.id} einsaetze={einsaetze} voll />}

      {bearbeiten && <AuftragDetailPanel auftrag={auftrag} onClose={() => setBearbeiten(false)} onGeloescht={() => navigate("/auftraege")} />}
      {assistent && <RechnungAusAuftragDialog auftragId={auftrag.id} vorwahl={assistent} onClose={() => setAssistent(null)} />}
    </div>
  );
}
