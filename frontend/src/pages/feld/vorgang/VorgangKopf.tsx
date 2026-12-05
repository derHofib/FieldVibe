import { Camera, ExternalLink, FolderTree, GitBranch, Link2, MessageSquare, MoreHorizontal, Navigation, Pencil, Phone, Plug, Trash2, UserCheck, Clock } from "lucide-react";
import { useState, type ReactNode } from "react";

import { LaeuftPille } from "../../../components/apple/LaeuftPille";
import { PulldownMenu, type PulldownItem } from "../../../components/apple/PulldownMenu";
import { VerknuepfungsLink } from "../../../components/apple/VerknuepfungsLink";
import { ClaudeMarke } from "../../../components/formModul/ClaudeMarke";
import { VorgangStatusPille } from "../../../components/VorgangStatusPille";
import type { CurrentUser, Kunde, Vorgang, VorgangStatus } from "../../../types";
import { heuteIso } from "../../../utils/format";
import { ABRECHNUNGSART_LABEL, LEISTUNGSTYP_LABEL, VORGANG_STATUS_GESCHLOSSEN } from "./konstanten";
import { EinsatzAuftragZeile } from "./EinsatzAuftragZeile";
import { VorgangStatusAktionen } from "./VorgangStatusAktionen";
import { VorgangStatusKarte } from "./VorgangStatusKarte";
import { ZuordnungPanel } from "./ZuordnungPanel";

function tageUeberfaellig(faelligkeitAm: string): number {
  return Math.round((new Date().setHours(0, 0, 0, 0) - new Date(faelligkeitAm).setHours(0, 0, 0, 0)) / (1000 * 60 * 60 * 24));
}

/** Schnellaktion der Feld-App: quadratische Kachel mit Symbol und Beschriftung. */
export const SCHNELL = "flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-[var(--radius-ap-card)] bg-card text-sekundaer font-medium text-label2 shadow-card active:bg-fill";

export function VorgangKopf({
  vorgang,
  kunde,
  layout,
  breit = false,
  primaerAktionKlebt,
  kannDisponieren,
  kannLoeschen,
  pfadLinksAktiv = false,
  currentUser,
  navigate,
  onZurueck,
  onGanzeSeite,
  onLinkKopieren,
  onUebernehmen,
  uebernehmenPending,
  statusPending,
  onStatusWaehle,
  rechnung,
  onZeitErfassen,
  onTelefonat,
  onFolgeVorgang,
  onZuordnungAendern,
  onLoeschen,
  loeschenPending,
  laeuft = false,
  gestartetAm,
  schnell,
  children,
}: {
  vorgang: Vorgang;
  kunde: Kunde | undefined;
  layout: "kompakt" | "dicht";
  /** Ganze Seite im Office (Pfad "Vorgänge / V-…" oben, Folge-Vorgang im Titelbereich). */
  breit?: boolean;
  /** Feld-App: die klebende Leiste ist die Hauptaktion, die Aktionsleiste hier wird sekundär. */
  primaerAktionKlebt: boolean;
  kannDisponieren: boolean;
  kannLoeschen: boolean;
  /** Pfad Projekt › Auftrag klickbar (Office mit Recht projekte/sehen), sonst grauer Text. */
  pfadLinksAktiv?: boolean;
  currentUser: CurrentUser | undefined;
  navigate: (to: string) => void;
  onZurueck: () => void;
  onGanzeSeite?: () => void;
  onLinkKopieren: () => void;
  onUebernehmen: () => void;
  uebernehmenPending: boolean;
  statusPending: boolean;
  onStatusWaehle: (status: VorgangStatus) => void;
  /** Gesetzt, wenn die Seite "Rechnung erstellen" anbietet (abgeschlossen + Recht). */
  rechnung: { onClick: () => void; pending: boolean } | null;
  /** Gesetzt, wenn Zeit erfassbar ist (nicht bei gesperrten Status). */
  onZeitErfassen: (() => void) | null;
  /** Öffnet das Telefonat-Sheet; ohne Wert (z. B. fehlendes Recht) entfällt der Button. */
  onTelefonat?: (() => void) | null;
  onFolgeVorgang: () => void;
  onZuordnungAendern: () => void;
  onLoeschen: () => void;
  loeschenPending: boolean;
  /** Läuft-Pille: auf diesem Vorgang läuft gerade die eigene Zeiterfassung. */
  laeuft?: boolean;
  /** Erster Zeiteintrag (ISO) für "gestartet …" in der Statuskarte. */
  gestartetAm?: string;
  /** Feld-App: Ziele der Schnellaktionen; fehlende Ziele blenden die Kachel aus. */
  schnell?: { telefon?: string | null; routeHref?: string | null; onFoto?: () => void; onNotiz?: () => void; onAnlage?: () => void };
  children?: ReactNode;
}) {
  const dicht = layout === "dicht";
  const geschlossen = VORGANG_STATUS_GESCHLOSSEN.includes(vorgang.status);
  const istMir = !!currentUser && vorgang.zugewiesener_user_id === currentUser.id;
  const darfMirZuweisen = !!currentUser?.darf_vorgaenge_selbst_uebernehmen && !istMir;
  const [zuordnungOffen, setZuordnungOffen] = useState(false);
  // Eigenständig geführt = Zuordnung eingefroren, der Server lehnt Änderungen mit 409 ab.
  const zuordnungAenderbar = kannDisponieren && !vorgang.verknuepfung_eigenstaendig;

  const menue: PulldownItem[] = [
    ...(onGanzeSeite ? [{ label: "In ganzer Seite öffnen", icon: ExternalLink, onSelect: onGanzeSeite }] : []),
    { label: "Link kopieren", icon: Link2, onSelect: onLinkKopieren },
    { label: "Weiteren Einsatz anlegen", icon: GitBranch, onSelect: onFolgeVorgang },
    { label: "Kunde / Anlage ändern", icon: Pencil, onSelect: onZuordnungAendern },
    ...(zuordnungAenderbar ? [{ label: "Zuordnung ändern", icon: FolderTree, onSelect: () => setZuordnungOffen(true) }] : []),
    ...(kannLoeschen ? (["trenner", { label: "Einsatz löschen", icon: Trash2, destruktiv: true, onSelect: onLoeschen }] as PulldownItem[]) : []),
  ];

  const ueberfaellig = !!vorgang.faelligkeit_am && vorgang.faelligkeit_am.slice(0, 10) < heuteIso() && !geschlossen;

  const extraKnoepfe = [
    !primaerAktionKlebt && (vorgang.status === "neu" || vorgang.status === "geplant") && darfMirZuweisen && (
      <button key="uebernehmen" type="button" onClick={onUebernehmen} disabled={uebernehmenPending} className="min-h-11 md:min-h-8 btn-ap text-sekundaer whitespace-nowrap px-3">
        <UserCheck size={14} strokeWidth={2} aria-hidden="true" /> Übernehmen
      </button>
    ),
    !primaerAktionKlebt && vorgang.status === "in_arbeit" && onZeitErfassen && (
      <button key="zeit" type="button" onClick={onZeitErfassen} className="min-h-11 md:min-h-8 btn-ap text-sekundaer whitespace-nowrap px-3">
        <Clock size={14} strokeWidth={2} aria-hidden="true" /> Zeit erfassen
      </button>
    ),
    onTelefonat && (
      <button key="telefonat" type="button" onClick={onTelefonat} className="min-h-11 md:min-h-8 btn-ap text-sekundaer whitespace-nowrap px-3">
        <Phone size={14} strokeWidth={2} aria-hidden="true" /> Telefonat
      </button>
    ),
  ].filter(Boolean);

  const aktionsleiste = (spalte: boolean) => (
    <VorgangStatusAktionen
      status={vorgang.status}
      darfAendern={kannDisponieren}
      pending={statusPending}
      primaer={!primaerAktionKlebt}
      spalte={spalte}
      onWaehle={onStatusWaehle}
      ersatzSchritt={rechnung ? { label: "Rechnung erstellen", onClick: rechnung.onClick, disabled: rechnung.pending } : undefined}
    >
      {!spalte && extraKnoepfe}
    </VorgangStatusAktionen>
  );

  const menueKnopf = (
    <PulldownMenu
      ariaLabel="Weitere Aktionen"
      ausrichtung="rechts"
      items={menue}
      trigger={({ offen, toggeln, triggerRef }) => (
        <button
          ref={triggerRef}
          type="button"
          onClick={toggeln}
          aria-haspopup="menu"
          aria-expanded={offen}
          aria-label="Weitere Aktionen"
          disabled={loeschenPending}
          className="btn-touch flex items-center justify-center text-label2 hover:text-label disabled:opacity-50"
        >
          <MoreHorizontal size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    />
  );

  const meta = (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-fliess">
      {kunde && <VerknuepfungsLink to={`/kunden/${kunde.id}`}>{kunde.name}</VerknuepfungsLink>}
      {[LEISTUNGSTYP_LABEL[vorgang.leistungstyp], dicht ? ABRECHNUNGSART_LABEL[vorgang.abrechnungsart] : undefined]
        .filter(Boolean)
        .map((teil) => (
          <span key={teil} className="contents">
            <span className="text-label3">·</span>
            <span className="text-label2">{teil}</span>
          </span>
        ))}
    </div>
  );

  return (
    <>
      {dicht ? (
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sekundaer text-label2">
            {breit && (
              <>
                <button type="button" onClick={onZurueck} className="inline-flex items-center gap-1.5 hover:text-label">
                  ← Einsätze
                </button>
                <span className="text-label3" aria-hidden="true">/</span>
              </>
            )}
            <span className="font-medium tabular-nums text-label2">{vorgang.vorgangsnummer}</span>
            {vorgang.erstellt_via === "ki" && <ClaudeMarke label="per KI" klein />}
            {!breit && (vorgang.projekt_name || vorgang.auftrag_titel) && (
              <>
                <span className="text-label3" aria-hidden="true">·</span>
                <EinsatzAuftragZeile vorgang={vorgang} layout={layout} linksAktiv={pfadLinksAktiv} navigate={navigate} className="mb-0!" />
              </>
            )}
          </div>
          <div className="relative flex shrink-0 items-center gap-1.5">
            {zuordnungOffen && <ZuordnungPanel vorgang={vorgang} onSchliessen={() => setZuordnungOffen(false)} />}
            {onGanzeSeite && (
              <button type="button" onClick={onGanzeSeite} aria-label="Ganze Seite" title="Ganze Seite" className="btn-ap px-3 text-sekundaer">
                <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden @lg:inline">Ganze Seite</span>
              </button>
            )}
            {menueKnopf}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <button onClick={onZurueck} className="text-sekundaer text-label2">
            ← Zurück
          </button>
          <div className="relative flex items-center gap-1">
            {zuordnungOffen && <ZuordnungPanel vorgang={vorgang} onSchliessen={() => setZuordnungOffen(false)} />}
            {menueKnopf}
          </div>
        </div>
      )}

      <div>
        {dicht && breit && <EinsatzAuftragZeile vorgang={vorgang} layout={layout} linksAktiv={pfadLinksAktiv} navigate={navigate} />}
        {!dicht && (
          <>
            <EinsatzAuftragZeile vorgang={vorgang} layout={layout} linksAktiv={pfadLinksAktiv} navigate={navigate} />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sekundaer text-label2">{vorgang.vorgangsnummer}</span>
              <VorgangStatusPille status={vorgang.status} />
              {laeuft && <LaeuftPille />}
              {ueberfaellig && vorgang.faelligkeit_am && (
                <span className="inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-st-fehlt-bg px-2 text-meta font-[550] whitespace-nowrap text-st-fehlt">
                  Überfällig seit {tageUeberfaellig(vorgang.faelligkeit_am)} {tageUeberfaellig(vorgang.faelligkeit_am) === 1 ? "Tag" : "Tagen"}
                </span>
              )}
              {vorgang.erstellt_via === "ki" && <ClaudeMarke label="per KI" klein />}
            </div>
          </>
        )}
        <div className={`flex flex-wrap items-end justify-between gap-x-4 gap-y-2 ${dicht ? "mt-2" : "mt-1"}`}>
          <div className="min-w-0">
            <h1 className={`font-heading ${dicht ? "text-titel-desktop font-semibold" : "text-titel-mobil font-bold"} text-label`}>{vorgang.titel}</h1>
            {meta}
          </div>
          {dicht && breit && (
            <button type="button" onClick={onFolgeVorgang} className="btn-ap px-3 text-sekundaer">
              <GitBranch size={14} strokeWidth={1.75} aria-hidden="true" /> Weiterer Einsatz
            </button>
          )}
        </div>
      </div>

      {!dicht && schnell && (
        <div className="grid auto-cols-fr grid-flow-col gap-2" role="group" aria-label="Schnellaktionen">
          {schnell.telefon && (
            <a href={schnell.telefon} className={SCHNELL}>
              <Phone size={20} strokeWidth={1.75} aria-hidden="true" />
              Anrufen
            </a>
          )}
          {schnell.routeHref && (
            <a href={schnell.routeHref} target="_blank" rel="noopener noreferrer" className={SCHNELL}>
              <Navigation size={20} strokeWidth={1.75} aria-hidden="true" />
              Route
            </a>
          )}
          {schnell.onFoto && (
            <button type="button" onClick={schnell.onFoto} className={SCHNELL}>
              <Camera size={20} strokeWidth={1.75} aria-hidden="true" />
              Foto
            </button>
          )}
          {schnell.onAnlage && (
            <button type="button" onClick={schnell.onAnlage} className={SCHNELL}>
              <Plug size={20} strokeWidth={1.75} aria-hidden="true" />
              Anlage
            </button>
          )}
          {schnell.onNotiz && (
            <button type="button" onClick={schnell.onNotiz} className={SCHNELL}>
              <MessageSquare size={20} strokeWidth={1.75} aria-hidden="true" />
              Notiz
            </button>
          )}
        </div>
      )}

      {dicht ? (
        <VorgangStatusKarte
          status={vorgang.status}
          laeuft={laeuft}
          gestartetAm={gestartetAm}
          aktionen={aktionsleiste(true)}
          extras={
            extraKnoepfe.length > 0 ? extraKnoepfe : undefined
          }
        />
      ) : (
        aktionsleiste(false)
      )}

      {children}
    </>
  );
}
