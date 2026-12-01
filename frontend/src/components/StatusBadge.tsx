import type { IconTone } from "./IconBadge";
import { StatusPille } from "./apple/StatusPille";
import type { StatusKey } from "./apple/status";

// Tonnamen mit Statusbedeutung nutzen die Statusfarben (rose = Fehler/
// Ueberfaellig, emerald = in Ordnung, amber = Warnung/in Arbeit); alle
// uebrigen Toene sind farblos (geplant-grau), weil Farbe nur Status traegt.
const TONE_STATUS: Record<IconTone, StatusKey> = {
  sky: "neu",
  violet: "wartet",
  amber: "arbeit",
  rose: "fehlt",
  emerald: "erledigt",
  indigo: "geplant",
  cyan: "geplant",
  slate: "geplant",
  teal: "geplant",
};

export function StatusBadge({ label, tone }: { label: string; tone: IconTone }) {
  return <StatusPille status={TONE_STATUS[tone]} label={label} />;
}
