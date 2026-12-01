import type { StatusKey } from "../../components/apple/status";
import type { Termin } from "../../types";

// Terminstatus -> Statusfarbe des Blocks; "bestätigt" ist die zugesagte
// Stufe und bekommt deshalb "neu" (Blau), abgesagt bleibt neutral.
export const TERMIN_STATUS_TOKEN: Record<Termin["status"], StatusKey> = {
  geplant: "geplant",
  bestaetigt: "neu",
  abgeschlossen: "erledigt",
  abgesagt: "geplant",
};

export const TERMIN_KANTE: Record<StatusKey, string> = {
  neu: "bg-st-neu-dot",
  geplant: "bg-st-geplant-dot",
  arbeit: "bg-st-arbeit-dot",
  fehlt: "bg-st-fehlt-dot",
  erledigt: "bg-st-erledigt-dot",
  wartet: "bg-st-wartet-dot",
};

// Gleiches Streifenmuster wie die Urlaubszellen in office/zeit/OfficeAbwesenheitenPage.
export const ABWESENHEIT_STREIFEN =
  "bg-[repeating-linear-gradient(135deg,var(--fill2)_0_4px,transparent_4px_8px)] bg-fill shadow-[inset_0_0_0_1px_var(--sep)]";

export function formatUhrzeit(iso: string): string {
  return new Date(iso).toLocaleTimeString("de-DE", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Das Backend kennt keinen Status "läuft"; abgeleitet aus dem Zeitfenster.
export function terminLaeuft(t: Termin, jetzt = Date.now()): boolean {
  if (t.status === "abgesagt" || t.status === "abgeschlossen") return false;
  return new Date(t.start_at).getTime() <= jetzt && jetzt < new Date(t.ende_at).getTime();
}

export const DRAG_TERMIN = "application/x-termin-id";
