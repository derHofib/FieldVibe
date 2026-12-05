import type { StatusKey } from "../../components/apple/status";
import { vorgangStatusZuToken } from "../../components/apple/status";
import type { AngebotStatus, AuftragStatus, VorgangStatus } from "../../types";

// Gemeinsame Quelle fuer PortalAngebotePage (Liste) und
// PortalAngebotDetailPage (Detail) -- vorher zwei identische Kopien, die bei
// einem neuen Status auseinandergelaufen waeren (siehe DESIGN.md-Regel zu
// STATUS_LABEL/STATUS_BADGE fuer Vorgaenge, hier analog fuer Angebote).
export const ANGEBOT_STATUS_LABEL: Record<AngebotStatus, string> = {
  entwurf: "Entwurf",
  versendet: "Versendet",
  angenommen: "Angenommen",
  abgelehnt: "Abgelehnt",
  widerrufen: "Widerrufen",
};

export const ANGEBOT_STATUS_BADGE: Record<AngebotStatus, string> = {
  entwurf: "rounded-[var(--radius-ap-pill)] bg-st-geplant-bg text-st-geplant",
  versendet: "rounded-[var(--radius-ap-pill)] bg-st-neu-bg text-st-neu",
  angenommen: "rounded-[var(--radius-ap-pill)] bg-st-erledigt-bg text-st-erledigt",
  abgelehnt: "rounded-[var(--radius-ap-pill)] bg-st-fehlt-bg text-st-fehlt",
  widerrufen: "rounded-[var(--radius-ap-pill)] bg-st-arbeit-bg text-st-arbeit",
};

// Laienverstaendliche Erklaerung fuer den Kunden -- nur auf der Detailseite
// gezeigt, in der Liste waere es pro Zeile zu unruhig.
export const ANGEBOT_STATUS_ERKLAERUNG: Record<AngebotStatus, string> = {
  entwurf: "Dieses Angebot wird noch vorbereitet.",
  versendet: "Bitte prüfen Sie das Angebot und nehmen Sie es an oder lehnen Sie es ab.",
  angenommen: "Sie haben dieses Angebot angenommen.",
  abgelehnt: "Sie haben dieses Angebot abgelehnt.",
  widerrufen: "Sie haben diesen Vertrag widerrufen.",
};

// Kurze, laienverstaendliche Erklaerung je Status -- die internen Labels
// reichen fuer Techniker, aber ein Kunde ohne Vorwissen weiss bei "Wartet auf
// Kunde" sonst nicht, was von ihm erwartet wird.
export const STATUS_ERKLAERUNG: Record<VorgangStatus, string> = {
  neu: "Ihr Auftrag ist eingegangen und wird eingeplant.",
  geplant: "Für Ihren Auftrag ist bereits ein Termin vorgesehen.",
  in_arbeit: "Der Techniker arbeitet aktuell an diesem Auftrag.",
  wartet_kunde: "Wir warten auf eine Rückmeldung von Ihnen — bitte im Verlauf unten nachsehen.",
  abgeschlossen: "Die Arbeiten sind abgeschlossen.",
  abgerechnet: "Der Auftrag ist abgeschlossen und wurde bereits abgerechnet.",
  storniert: "Dieser Auftrag wurde storniert.",
};

export const VORGANG_SCHRITTE = ["Angefragt", "Geplant", "In Arbeit", "Fertig", "Abgerechnet"];

/** Position im Fortschrittsband; "abgerechnet" = alle Schritte erledigt. */
export const VORGANG_SCHRITT_INDEX: Record<VorgangStatus, number> = {
  neu: 0,
  geplant: 1,
  in_arbeit: 2,
  wartet_kunde: 2,
  abgeschlossen: 3,
  abgerechnet: VORGANG_SCHRITTE.length,
  storniert: -1,
};

const PILLE_KLASSE: Record<StatusKey, string> = {
  neu: "bg-st-neu-bg text-st-neu",
  geplant: "bg-st-geplant-bg text-st-geplant",
  arbeit: "bg-st-arbeit-bg text-st-arbeit",
  fehlt: "bg-st-fehlt-bg text-st-fehlt",
  erledigt: "bg-st-erledigt-bg text-st-erledigt",
  wartet: "bg-st-wartet-bg text-st-wartet",
};
export const VORGANG_STATUS_BADGE: Record<VorgangStatus, string> = Object.fromEntries(
  (Object.keys(VORGANG_SCHRITT_INDEX) as VorgangStatus[]).map((k) => [k, `rounded-[var(--radius-ap-pill)] ${PILLE_KLASSE[vorgangStatusZuToken(k)]}`]),
) as Record<VorgangStatus, string>;

// Auftrag (Akte) aus Sicht des Kunden: grobe Schritte, "Angebot" bis "Abgerechnet".
export const AUFTRAG_SCHRITTE = ["Angebot", "Beauftragt", "In Arbeit", "Fertig", "Abgerechnet"];

export const AUFTRAG_SCHRITT_INDEX: Record<AuftragStatus, number> = {
  angebot: 0,
  offen: 1,
  in_arbeit: 2,
  abgeschlossen: 3,
  abgerechnet: AUFTRAG_SCHRITTE.length,
  storniert: -1,
};

export const AUFTRAG_STATUS_ERKLAERUNG: Record<AuftragStatus, string> = {
  angebot: "Zu Ihrem Auftrag liegt ein Angebot vor.",
  offen: "Ihr Auftrag ist beauftragt, die Einsätze werden eingeplant.",
  in_arbeit: "Wir arbeiten aktuell an Ihrem Auftrag.",
  abgeschlossen: "Die Arbeiten sind abgeschlossen.",
  abgerechnet: "Der Auftrag ist abgeschlossen und wurde abgerechnet.",
  storniert: "Dieser Auftrag wurde storniert.",
};
