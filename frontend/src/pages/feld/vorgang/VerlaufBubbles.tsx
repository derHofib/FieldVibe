import { AlertTriangle, Camera, Clock, FileText, Mail, Paperclip, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Plug, Star, Timer } from "lucide-react";
import { EVENT_LABEL } from "./konstanten";
import { anlageAngelegtPayload } from "./anlagenVerlauf";
import { IconBadge } from "../../../components/IconBadge";
import { MentionText } from "../../../components/MentionText";
import { StatusBadge } from "../../../components/StatusBadge";
import { StatusPille } from "../../../components/apple/StatusPille";
import type { OutboxItem } from "../../../offline/db";
import type { EmailLog, TelefonatErgebnis, TelefonatRichtung, VorgangEvent } from "../../../types";
import { TELEFONAT_ERGEBNIS_LABEL, TELEFONAT_RICHTUNG_LABEL, formatDauer } from "../../../utils/telefonat";

// Unauffaellige, transparente Pill zur Unterscheidung der Eintragsart im
// gemeinsamen Verlauf (Kommentar/E-Mail laufen dort jetzt durcheinander) --
// bewusst zurueckhaltend statt eines vollflaechigen Badges, siehe
// Design-Vorschlag "Feed und Detail neu gedacht".
function VerlaufTypTag({ children }: { children: string }) {
  return (
    <span className="border rounded-[var(--radius-ap-pill)] border-sep px-1.5 py-0.5 text-meta font-medium text-label2">
      {children}
    </span>
  );
}

// Vom KI-Assistenten (MCP) angelegte Eintraege; das Backend setzt payload.via nur aus dem signierten Token.
export function istKiEvent(event: Pick<VorgangEvent, "payload">): boolean {
  return event.payload?.via === "claude";
}

function ViaClaude() {
  return <VerlaufTypTag>via Claude</VerlaufTypTag>;
}

function formatZeitpunkt(iso: string): string {
  return new Date(iso).toLocaleString("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Zeitstempel aller Verlaufseinträge einheitlich (mit Sekunden). */
function formatEintragZeit(iso: string): string {
  return new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin" });
}

function formatRueckruf(iso: string): string {
  return new Date(iso).toLocaleString("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const CHIP_KLEIN = "inline-flex items-center gap-1 rounded-[var(--radius-ap-pill)] bg-fill px-2 py-0.5 text-meta font-semibold text-label";

const RICHTUNG_ICON = { ausgehend: PhoneOutgoing, eingehend: PhoneIncoming } as const;

/** Verlaufskarte eines Telefonats (event_type "telefonat"); Daten kommen aus event.payload + body.
 * Klickbar nur, wenn der Aufrufer onBearbeiten übergibt (Erfasser bzw. Admin). */
export function TelefonatBubble({
  event,
  autorName,
  onBearbeiten,
}: {
  event: VorgangEvent;
  autorName?: string | null;
  onBearbeiten?: () => void;
}) {
  const p = event.payload as {
    richtung?: TelefonatRichtung;
    ergebnis?: TelefonatErgebnis;
    beginn?: string;
    dauer_sekunden?: number | null;
    partner_name?: string;
    partner_nummer?: string | null;
    rueckruf_am?: string | null;
    rueckruf_erledigt_am?: string | null;
    zeit_gebucht?: boolean;
    erfasst_von_name?: string;
  };
  const richtung: TelefonatRichtung = p.richtung ?? "ausgehend";
  const ergebnis: TelefonatErgebnis = p.ergebnis ?? "erreicht";
  const nichtErreicht = ergebnis !== "erreicht";
  const RichtungIcon = RICHTUNG_ICON[richtung];
  const dauer = formatDauer(p.dauer_sekunden);
  const erfasser = autorName ?? p.erfasst_von_name;
  const rueckrufErledigt = !!p.rueckruf_erledigt_am;

  return (
    <div
      className={`mb-3 card-ap p-3 ${onBearbeiten ? "cursor-pointer hover:bg-fill" : ""}`}
      data-testid="telefonat-bubble"
      {...(onBearbeiten
        ? {
            role: "button",
            tabIndex: 0,
            "aria-label": `Telefonat mit ${p.partner_name ?? "Gesprächspartner"} bearbeiten`,
            onClick: onBearbeiten,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onBearbeiten();
              }
            },
          }
        : {})}
    >
      <div className="flex items-start gap-3">
        <IconBadge icon={nichtErreicht ? PhoneMissed : Phone} tone="teal" active={!nichtErreicht} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-fliess font-semibold text-label">
                <span title={TELEFONAT_RICHTUNG_LABEL[richtung]} aria-label={TELEFONAT_RICHTUNG_LABEL[richtung]} role="img" className="shrink-0 text-label2">
                  <RichtungIcon size={14} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="truncate">{p.partner_name ?? "Telefonat"}</span>
                {p.partner_nummer && <span className="font-normal text-label2">· {p.partner_nummer}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-sekundaer text-label2">
                <span>
                  {formatZeitpunkt(p.beginn ?? event.created_at)}
                  {erfasser && ` · erfasst von ${erfasser}`}
                </span>
                {istKiEvent(event) && <ViaClaude />}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {dauer && !nichtErreicht && (
                <span className={CHIP_KLEIN}>
                  <Clock size={11} strokeWidth={2} aria-hidden="true" /> {dauer}
                </span>
              )}
              <StatusBadge label={TELEFONAT_ERGEBNIS_LABEL[ergebnis]} tone={nichtErreicht ? "slate" : "emerald"} />
              {p.zeit_gebucht && (
                <span className={CHIP_KLEIN}>
                  <Timer size={11} strokeWidth={2} aria-hidden="true" /> Zeit gebucht
                </span>
              )}
            </div>
          </div>
          {event.body && (
            <p className="mt-1.5 whitespace-pre-wrap break-words text-fliess text-label">{event.body}</p>
          )}
          {p.rueckruf_am && (
            <div className="mt-2">
              <StatusPille
                status={rueckrufErledigt ? "erledigt" : "wartet"}
                label={rueckrufErledigt ? "Rückruf erledigt" : `Rückruf ${formatRueckruf(p.rueckruf_am)}`}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Verlaufseintrag "Anlage(n) angelegt"; ein Sammel-Event (buendleAnlageEvents) nennt die Anzahl. */
function AnlageAngelegtBubble({ event, autorName }: { event: VorgangEvent; autorName?: string | null }) {
  const { anzahl, bezeichnungen, anlagentypen } = anlageAngelegtPayload(event);
  const was = anzahl === 1 ? "eine Anlage" : `${anzahl} Anlagen`;
  const detail = [bezeichnungen.join(", "), anlagentypen.length > 0 ? `(${anlagentypen.join(", ")})` : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="mb-3 flex items-start gap-2.5">
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fill text-label2"
      >
        <Plug size={14} strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-fliess text-label">
          {autorName ? (
            <>
              <span className="font-medium">{autorName}</span> hat {was} angelegt
            </>
          ) : (
            <>{anzahl === 1 ? "Eine Anlage" : `${anzahl} Anlagen`} angelegt</>
          )}
          <span className="text-sekundaer text-label2"> · {formatEintragZeit(event.created_at)}</span>
          {istKiEvent(event) && <span className="ml-1.5 inline-block align-middle"><ViaClaude /></span>}
        </p>
        {detail && <p className="mt-1 rounded-[var(--radius-ap-md)] bg-fill px-3 py-2 text-fliess text-label">{detail}</p>}
      </div>
    </div>
  );
}

export function EventBubble({
  event,
  onHighlight,
  autorName,
  onTelefonatBearbeiten,
}: {
  event: VorgangEvent;
  onHighlight: (eventId: number) => void;
  /** Name des Erfassers, falls dem Aufrufer bekannt (Telefonat-Karte). */
  autorName?: string | null;
  /** Gesetzt nur, wenn der Nutzer das Telefonat bearbeiten darf (Erfasser/Admin). */
  onTelefonatBearbeiten?: (event: VorgangEvent) => void;
}) {
  if (event.event_type === "telefonat") {
    return (
      <TelefonatBubble
        event={event}
        autorName={autorName}
        onBearbeiten={onTelefonatBearbeiten ? () => onTelefonatBearbeiten(event) : undefined}
      />
    );
  }
  if (event.event_type === "anlage_angelegt") {
    return <AnlageAngelegtBubble event={event} autorName={autorName} />;
  }
  if (event.is_system || event.event_type === "status_change") {
    const label =
      event.event_type === "status_change"
        ? `Status: ${(event.payload as { von?: string }).von ?? "?"} → ${(event.payload as { nach?: string }).nach ?? "?"}`
        : event.body ?? EVENT_LABEL[event.event_type] ?? event.event_type;
    return (
      <div className="my-2 text-center text-meta text-label2">
        {label} · {formatEintragZeit(event.created_at)}
        {istKiEvent(event) && <span className="ml-1.5 inline-block align-middle"><ViaClaude /></span>}
      </div>
    );
  }

  return (
    <div className="mb-3 card-ap p-3">
      <div className="mb-1 flex items-center justify-between gap-2 text-sekundaer text-label2">
        <div className="flex items-center gap-1.5">
          <span>{formatEintragZeit(event.created_at)}</span>
          {event.event_type === "kommentar" && <VerlaufTypTag>Kommentar</VerlaufTypTag>}
          {istKiEvent(event) && <ViaClaude />}
        </div>
        <div className="flex items-center gap-1.5">
          {event.partner_sichtbar && event.author_user_id !== null && (
            <span className="border rounded-[var(--radius-ap-md)] border-tint px-2 py-0.5 text-tint-text">Partner sieht das</span>
          )}
          {event.kundensichtbar && (
            <span className="border rounded-[var(--radius-ap-md)] border-tint px-2 py-0.5 text-tint-text">
              Kundensichtbar
            </span>
          )}
        </div>
      </div>
      {event.event_type === "foto" && event.foto_url && (
        <>
          <a href={event.foto_url} target="_blank" rel="noreferrer">
            <img
              src={event.foto_thumbnail_url ?? event.foto_url}
              alt="Foto"
              className="mb-2 max-h-64 rounded-md object-cover"
            />
          </a>
          <button
            onClick={() => onHighlight(event.id)}
            className="btn-touch mb-2 flex items-center gap-1 text-sekundaer font-medium text-st-arbeit"
          >
            <Star size={13} strokeWidth={2} /> Als Highlight markieren
          </button>
        </>
      )}
      {event.event_type === "unterschrift" && event.unterschrift_url && (
        <div className="mb-2">
          <img
            src={event.unterschrift_url}
            alt="Unterschrift"
            className="max-h-32 border rounded-[var(--radius-ap-md)] border-sep bg-white"
          />
          {typeof event.payload.unterzeichner_name === "string" && (
            <p className="mt-1 text-sekundaer text-label2">
              Unterschrieben von: {event.payload.unterzeichner_name}
            </p>
          )}
        </div>
      )}
      {event.event_type === "dokument" && event.dokument_url && (
        <a
          href={event.dokument_url}
          target="_blank"
          rel="noreferrer"
          className="btn-touch mb-2 flex items-center gap-2 border rounded-[var(--radius-ap-md)] border-sep px-3 py-2 text-sekundaer text-label hover:bg-fill"
        >
          <Paperclip size={15} strokeWidth={2} />
          {event.dokument_dateiname ?? "Dokument"}
        </a>
      )}
      {event.body && (
        <p className="whitespace-pre-wrap break-words text-fliess text-label">
          <MentionText text={event.body} />
        </p>
      )}
    </div>
  );
}

// E-Mails werden nicht mehr in einer separaten Box gefuehrt, sondern im
// gemeinsamen Verlauf mit den Kommentaren gemischt (siehe Design-Vorschlag
// "Feed und Detail neu gedacht") -- gleiche Bubble-Optik wie EventBubble,
// nur mit Betreff/Empfaenger statt Freitext-Body.
export function EmailBubble({ email }: { email: EmailLog }) {
  return (
    <div className="mb-3 card-ap p-3">
      <div className="mb-1 flex items-center justify-between gap-2 text-sekundaer text-label2">
        <div className="flex items-center gap-1.5">
          <span>{new Date(email.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}</span>
          <VerlaufTypTag>E-Mail</VerlaufTypTag>
        </div>
        {email.status === "fehler" && (
          <span className="border rounded-[var(--radius-ap-md)] border-st-fehlt px-2 py-0.5 text-st-fehlt">
            Fehler
          </span>
        )}
      </div>
      <div className="mb-1 flex items-start gap-1.5 text-fliess text-label">
        <Mail size={14} strokeWidth={2} className="mt-0.5 shrink-0 text-label2" />
        <div>
          <span className="font-medium">{email.betreff || "(ohne Betreff)"}</span>
          <span className="text-label2"> · an {email.empfaenger}</span>
        </div>
      </div>
      {email.status === "fehler" && email.fehlermeldung && (
        <p className="text-sekundaer text-st-fehlt">{email.fehlermeldung}</p>
      )}
    </div>
  );
}

export function OutboxBubble({ item, onDiscard }: { item: OutboxItem; onDiscard: (clientUuid: string) => void }) {
  return (
    <div
      className={`mb-3 rounded-[var(--radius-ap-md)] p-3 ${
        item.failed
          ? "border border-st-fehlt bg-st-fehlt-bg"
          : "bg-fill"
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-1 text-sekundaer">
        {item.failed ? (
          <span className="flex items-center gap-1 text-st-fehlt">
            <AlertTriangle size={13} strokeWidth={2} />{" "}
            {item.fehlerLokal
              ? `Nicht sendbar: ${item.errorMessage ?? ""}`
              : `Vom Server abgelehnt${item.errorMessage ? `: ${item.errorMessage}` : ""}`}
          </span>
        ) : (
          <span className="flex items-center gap-1 text-label2">
            <Clock size={13} strokeWidth={2} />
            <span>Nicht synchronisiert</span>
          </span>
        )}
        {item.failed && (
          <button
            onClick={() => onDiscard(item.client_uuid)}
            className="btn-touch text-st-fehlt underline"
          >
            Verwerfen
          </button>
        )}
      </div>
      {item.kind === "foto" ? (
        <p className="flex items-center gap-1 text-fliess text-label">
          <Camera size={14} strokeWidth={2} /> Foto wartet auf Synchronisierung
        </p>
      ) : item.kind === "dokument" ? (
        <p className="flex items-center gap-1 text-fliess text-label">
          <FileText size={14} strokeWidth={2} /> {item.dokumentName ?? "Dokument"} wartet auf Synchronisierung
        </p>
      ) : item.kind === "telefonat" ? (
        <p className="flex items-center gap-1 text-fliess text-label">
          <Phone size={14} strokeWidth={2} /> Telefonat mit {item.telefonat?.partner_name ?? "Gesprächspartner"} wartet auf Senden
        </p>
      ) : item.kind === "anlage_im_vorgang" ? (
        <p className="text-fliess text-label">Anlage „{item.anlageNeu?.bezeichnung}“ wartet auf Synchronisierung</p>
      ) : item.kind === "status" ? (
        <p className="text-fliess text-label">Statusänderung zu „{item.statusValue}“ wartet auf Synchronisierung</p>
      ) : (
        <p className="whitespace-pre-wrap break-words text-fliess text-label">{item.body}</p>
      )}
    </div>
  );
}
