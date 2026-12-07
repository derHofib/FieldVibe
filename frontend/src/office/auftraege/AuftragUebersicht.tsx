import { ArrowRight, Box, CalendarClock, CheckCheck, ChevronRight, Clock, Euro, FolderOpen, Pencil, Plus } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { Karte } from "../../components/apple/Karte";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { LEISTUNGSTYP_LABEL, prioritaetLabel } from "../../config/vorgangDarstellung";
import { ABRECHNUNGSART_LABEL } from "../../pages/feld/vorgang/konstanten";
import { VorgangDetailPage } from "../../pages/feld/VorgangDetailPage";
import type { AuftragDetail, AuftragDokument } from "../../types";
import { formatDatum } from "../../utils/format";
import { istVorgangErledigt, projektLink } from "../../utils/verknuepfung";
import { EinsaetzeKarte } from "./AuftragBausteine";
import { AuftragOrtKarte } from "./AuftragOrtKarte";
import { AuftragZuletzt } from "./AuftragVerlauf";
import type { AuftragReiter, NaechsterSchritt } from "./auftragAbrechnung";
import { euroKurz } from "./auftragAbrechnung";
import { abgerechnetAnteil, formatMinuten, formatTermin } from "./auftragDarstellung";

export function Balken({ anteil, klasse = "bg-chart" }: { anteil: number; klasse?: string }) {
  return (
    <div aria-hidden="true" className="mt-2 h-[5px] overflow-hidden rounded-[9px] bg-fill2">
      <div className={`h-full rounded-[9px] ${klasse}`} style={{ width: `${Math.max(0, Math.min(100, anteil))}%` }} />
    </div>
  );
}

export const abrechnungsartText = (art: string | null | undefined): string | null =>
  art ? ((ABRECHNUNGSART_LABEL as Record<string, string>)[art] ?? art.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())) : null;

/** Streifen "Nächster Schritt" unter dem Kopf (Konzept 5.2): ein Satz, eine Aktion. Entfällt, wenn nichts zu tun ist. */
export function NaechsterSchrittStreifen({
  schritt,
  onAktion,
  kompakt = false,
}: {
  schritt: NaechsterSchritt | null;
  onAktion: () => void;
  kompakt?: boolean;
}) {
  if (!schritt) return null;
  return (
    <section
      aria-label="Nächster Schritt"
      className={`flex items-center gap-3 rounded-[var(--radius-ap-md)] border border-acc-line bg-acc-soft ${kompakt ? "px-3 py-2.5" : "px-4 py-3"}`}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-ap-sm)] bg-acc text-acc-on" aria-hidden="true">
        <ArrowRight size={16} strokeWidth={2.25} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-fliess font-semibold text-label">{schritt.titel}</p>
        {schritt.text && <p className="text-sekundaer text-label2">{schritt.text}</p>}
      </div>
      {!kompakt && (
        <button type="button" onClick={onAktion} className="btn-ap shrink-0">
          {schritt.aktionLabel}
        </button>
      )}
    </section>
  );
}

/** Eckdaten des Auftrags: Einsätze, nächster Termin, Zeit und Abgerechnet. Eine Sollzeit gibt es im Backend
 * (noch) nicht, die Zeit-Kachel zeigt daher nur den Ist-Wert. */
export function AuftragEckdaten({ auftrag, kompakt = false }: { auftrag: AuftragDetail; kompakt?: boolean }) {
  const einsaetze = auftrag.einsaetze ?? [];
  const gesamt = auftrag.einsaetze_gesamt ?? einsaetze.length;
  const erledigt = auftrag.einsaetze_erledigt ?? einsaetze.filter((e) => istVorgangErledigt(e.status)).length;
  const summen = auftrag.summen;
  const anteil = abgerechnetAnteil(summen);
  const fortschritt = gesamt > 0 ? Math.round((erledigt / gesamt) * 100) : 0;
  const einsatzKachel = (
    <EckdatenKachel
      icon={CheckCheck}
      label="Einsätze"
      wert={
        <span>
          {erledigt} <span className="text-sekundaer font-normal text-label2">von {gesamt}{kompakt ? "" : " fertig"}</span>
        </span>
      }
      extra={<Balken anteil={fortschritt} klasse="bg-st-erledigt-dot" />}
    />
  );
  const zeitKachel = (
    <EckdatenKachel icon={Clock} label="Zeit" wert={summen ? formatMinuten(summen.zeit_minuten) : "–"} zweiteZeile="Std. erfasst" />
  );
  const abgerechnetKachel = (
    <EckdatenKachel
      icon={Euro}
      label="Abgerechnet"
      wert={
        summen ? (
          <span>
            {euroKurz(summen.abgerechnet_netto)}
            {summen.angebot_netto != null && !kompakt && (
              <span className="text-sekundaer font-normal text-label2"> von {euroKurz(summen.angebot_netto)}</span>
            )}
          </span>
        ) : (
          "–"
        )
      }
      extra={anteil != null ? <Balken anteil={anteil} klasse="bg-st-erledigt-dot" /> : undefined}
      zweiteZeile={summen?.angebot_netto == null ? "kein Angebot" : undefined}
    />
  );
  if (kompakt) {
    return (
      <div className="grid grid-cols-3 gap-2.5">
        {einsatzKachel}
        {zeitKachel}
        {abgerechnetKachel}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
      {einsatzKachel}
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
      {zeitKachel}
      {abgerechnetKachel}
    </div>
  );
}

function Stammdatum({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sekundaer text-label3">{label}</dt>
      <dd className="truncate text-fliess font-medium text-label">{children ?? "–"}</dd>
    </div>
  );
}

/** Karte "Auftrag": Beschreibung und Stammdaten in einem Raster. "Entstanden aus" fehlt, weil das Backend die
 * Herkunft (Anfrage, Mangel, Dauerauftrag, Telefonat) am Auftrag noch nicht ableitet. */
export function AuftragStammdatenKarte({ auftrag, onBearbeiten }: { auftrag: AuftragDetail; onBearbeiten?: () => void }) {
  const verantwortlich = (auftrag.zustaendige ?? []).map((z) => z.name).join(", ");
  return (
    <Karte
      titel="Auftrag"
      aktion={
        onBearbeiten && (
          <button type="button" onClick={onBearbeiten} className="btn-ap-ghost">
            <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
            Bearbeiten
          </button>
        )
      }
    >
      <p className={`whitespace-pre-line text-fliess ${auftrag.beschreibung ? "text-label" : "text-label3"}`}>
        {auftrag.beschreibung || "Keine Beschreibung."}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
        <Stammdatum label="Leistungstyp">{auftrag.leistungstyp ? (LEISTUNGSTYP_LABEL[auftrag.leistungstyp] ?? auftrag.leistungstyp) : null}</Stammdatum>
        <Stammdatum label="Abrechnung">{abrechnungsartText(auftrag.abrechnungsart)}</Stammdatum>
        <Stammdatum label="Priorität">{auftrag.prioritaet != null ? `${auftrag.prioritaet} · ${prioritaetLabel(auftrag.prioritaet)}` : null}</Stammdatum>
        <Stammdatum label="Fertig bis">{auftrag.faelligkeit_am ? formatDatum(auftrag.faelligkeit_am) : null}</Stammdatum>
        <Stammdatum label="Verantwortlich">{verantwortlich || null}</Stammdatum>
        <Stammdatum label="Projekt">
          {auftrag.projekt_id && auftrag.projekt_name ? (
            <VerknuepfungsLink to={projektLink(auftrag.projekt_id)}>{auftrag.projekt_name}</VerknuepfungsLink>
          ) : null}
        </Stammdatum>
        <Stammdatum label="Angelegt">{formatDatum(auftrag.created_at)}</Stammdatum>
      </dl>
    </Karte>
  );
}

function SprungZeile({ icon: Icon, titel, anzahl, info, onClick }: { icon: LucideIcon; titel: string; anzahl: number; info?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="card-ap flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-fill">
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-label2" />
      <span className="text-fliess font-semibold text-label">
        {titel} <span className="font-normal text-label3 tabular-nums">{anzahl}</span>
      </span>
      {info && <span className="ml-auto min-w-0 truncate text-sekundaer text-label2">{info}</span>}
      <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className={`shrink-0 text-label3 ${info ? "" : "ml-auto"}`} />
    </button>
  );
}

/** Reiter "Übersicht" (Konzept 5.0): links Stand, Inhalt, Arbeit, Ablage; rechts Menschen und Ort, darunter das Neueste. */
export function AuftragUebersichtReiter({
  auftrag,
  dokumente,
  darfAnlegen,
  onReiter,
  onBearbeiten,
}: {
  auftrag: AuftragDetail;
  dokumente: AuftragDokument[] | undefined;
  darfAnlegen: boolean;
  onReiter: (r: AuftragReiter) => void;
  onBearbeiten?: () => void;
}) {
  const navigate = useNavigate();
  const einsaetze = auftrag.einsaetze ?? [];
  const einEinsatz = einsaetze.length === 1;
  const summen = auftrag.summen;
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
      <div className="min-w-0 space-y-4">
        <AuftragEckdaten auftrag={auftrag} />
        <AuftragStammdatenKarte auftrag={auftrag} onBearbeiten={onBearbeiten} />
        {einEinsatz ? (
          <>
            {/* Regel aus PR #60: bei einem Einsatz stehen dessen Tätigkeiten und Arbeitsschein direkt hier. */}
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
          <EinsaetzeKarte auftragId={auftrag.id} einsaetze={einsaetze} darfAnlegen={darfAnlegen} />
        )}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SprungZeile icon={Box} titel="Anlagen" anzahl={summen?.anlagen ?? 0} onClick={() => onReiter("arbeit")} />
          <SprungZeile
            icon={FolderOpen}
            titel="Dokumente"
            anzahl={summen?.dokumente ?? dokumente?.length ?? 0}
            info={dokumente?.[0] ? `zuletzt ${dokumente[0].titel}` : undefined}
            onClick={() => onReiter("dokumente")}
          />
        </div>
      </div>
      <div className="min-w-0 space-y-4 xl:sticky xl:top-5">
        <AuftragOrtKarte auftrag={auftrag} />
        <AuftragZuletzt auftragId={auftrag.id} onAlle={() => onReiter("verlauf")} />
      </div>
    </div>
  );
}
