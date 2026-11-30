import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

/** Winziger Verlaufsgraph in Diagrammfarbe (--chart), min/max-skaliert wie
 * `spark()` im Mockup. Rein dekorativ, der Wert steht daneben als Text. */
export function Sparklinie({ werte, breite = 96, hoehe = 30 }: { werte: number[]; breite?: number; hoehe?: number }) {
  if (werte.length < 2) return null;
  const max = Math.max(...werte);
  const min = Math.min(...werte);
  const d = werte
    .map((v, i) => {
      const x = (i * breite) / (werte.length - 1);
      const y = hoehe - 3 - ((v - min) / (max - min || 1)) * (hoehe - 6);
      return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={breite} height={hoehe} fill="none" aria-hidden="true" className="shrink-0">
      <path d={d} stroke="var(--chart)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Kennzahl-Kachel (Mockup `kpi()`): Label, großer Wert, Trend-Pille mit
 * Erläuterung und optional eine Sparkline. Der Trend ist grün, wenn die
 * Veränderung gut ist, sonst rot -- `gut` ist nicht an die Richtung gekoppelt
 * (sinkende Überfälligkeit ist gut). */
export function KpiKachel({
  label,
  wert,
  trend,
  trendText,
  sparkline,
  aktion,
  className = "",
}: {
  label: string;
  wert: ReactNode;
  trend?: { text: string; richtung: "auf" | "ab"; gut?: boolean };
  /** Erläuterung neben dem Trend, z. B. "ggü. Vormonat". */
  trendText?: string;
  sparkline?: number[];
  /** Rechts neben dem Label, z. B. ein Mehr-Menü. */
  aktion?: ReactNode;
  className?: string;
}) {
  const gut = trend ? (trend.gut ?? trend.richtung === "auf") : true;
  const Pfeil = trend?.richtung === "ab" ? ArrowDownRight : ArrowUpRight;
  return (
    <div className={`card-ap px-[18px] py-4 ${className}`}>
      <div className="flex items-center justify-between text-sekundaer font-medium text-label2">
        <span className="truncate">{label}</span>
        {aktion}
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="mt-2 text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-label tabular-nums">{wert}</div>
          {(trend || trendText) && (
            <div className="mt-1.5 flex items-center gap-1.5">
              {trend && (
                <span
                  className={`inline-flex items-center gap-[3px] rounded-[6px] px-1.5 py-px text-meta font-semibold ${
                    gut ? "bg-st-erledigt-bg text-st-erledigt" : "bg-st-fehlt-bg text-st-fehlt"
                  }`}
                >
                  <Pfeil size={12} strokeWidth={2.5} aria-hidden="true" />
                  {trend.text}
                </span>
              )}
              {trendText && <span className="text-meta text-label3">{trendText}</span>}
            </div>
          )}
        </div>
        {sparkline && <Sparklinie werte={sparkline} />}
      </div>
    </div>
  );
}
