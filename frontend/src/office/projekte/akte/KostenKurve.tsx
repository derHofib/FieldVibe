import { useId, useState } from "react";

import type { ProjektBudget } from "../../../api/projektAkte";
import { datumKurz, geld, geldKurz } from "./akteDarstellung";

const B = 640;
const H = 220;
const RAND = { l: 44, r: 12, o: 14, u: 26 };

/** Kumulierte Kosten Plan (gestrichelt, grau) gegen Ist (durchgezogen, Aktionsfarbe). Eine Achse, zwei Reihen:
 * Identität steht in Legende und Strichart, nicht nur in der Farbe; die Tabelle darunter ist die Textalternative. */
export function KostenKurve({ verlauf }: { verlauf: ProjektBudget["verlauf"] }) {
  const uid = useId();
  const [hover, setHover] = useState<number | null>(null);
  const punkte = verlauf.map((v) => ({ datum: v.datum, plan: Number(v.plan_kumuliert), ist: Number(v.ist_kumuliert) }));
  if (punkte.length < 2) return <p className="text-fliess text-label2">Noch zu wenig Daten für den Verlauf.</p>;

  const heute = new Date().toISOString().slice(0, 10);
  const maxWert = Math.max(1, ...punkte.flatMap((p) => [p.plan, p.ist]));
  const schritt = Math.pow(10, Math.floor(Math.log10(maxWert)));
  const oben = Math.ceil(maxWert / schritt) * schritt;
  const x = (i: number) => RAND.l + (i / (punkte.length - 1)) * (B - RAND.l - RAND.r);
  const y = (w: number) => H - RAND.u - (w / oben) * (H - RAND.u - RAND.o);
  const istPunkte = punkte.map((p, i) => ({ ...p, i })).filter((p) => p.datum <= heute);
  const pfad = (liste: { i: number; w: number }[]) => liste.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.w).toFixed(1)}`).join(" ");
  const heuteIndex = punkte.findIndex((p) => p.datum > heute);
  const hoverPunkt = hover != null ? punkte[hover] : null;

  return (
    <figure className="m-0">
      <div className="mb-1 flex items-center justify-end gap-4 text-sekundaer text-label2">
        <span className="inline-flex items-center gap-1.5"><svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke="var(--chart)" strokeWidth="2" /></svg>Ist</span>
        <span className="inline-flex items-center gap-1.5"><svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke="var(--chart2)" strokeWidth="2" strokeDasharray="4 3" /></svg>Plan</span>
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${B} ${H}`}
          className="h-auto w-full"
          role="img"
          aria-labelledby={`${uid}-t`}
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * B;
            const i = Math.round(((px - RAND.l) / (B - RAND.l - RAND.r)) * (punkte.length - 1));
            setHover(Math.max(0, Math.min(punkte.length - 1, i)));
          }}
        >
          <title id={`${uid}-t`}>Kosten kumuliert, Plan gegen Ist</title>
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={RAND.l} x2={B - RAND.r} y1={y(oben * t)} y2={y(oben * t)} stroke="var(--sep)" strokeWidth="1" />
              <text x={RAND.l - 6} y={y(oben * t) + 4} textAnchor="end" fontSize="11" fill="var(--label3)">{geldKurz(oben * t)}</text>
            </g>
          ))}
          {[0, Math.floor((punkte.length - 1) / 2), punkte.length - 1].map((i) => (
            <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === punkte.length - 1 ? "end" : "middle"} fontSize="11" fill="var(--label3)">{datumKurz(punkte[i].datum)}</text>
          ))}
          {heuteIndex > 0 && (
            <g>
              <line x1={x(heuteIndex - 1)} x2={x(heuteIndex - 1)} y1={RAND.o} y2={H - RAND.u} stroke="var(--sepstrong)" strokeDasharray="2 3" />
              <text x={x(heuteIndex - 1)} y={RAND.o - 3} textAnchor="middle" fontSize="11" fill="var(--label3)">heute</text>
            </g>
          )}
          <path d={pfad(punkte.map((p, i) => ({ i, w: p.plan })))} fill="none" stroke="var(--chart2)" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />
          <path d={pfad(istPunkte.map((p) => ({ i: p.i, w: p.ist })))} fill="none" stroke="var(--chart)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          {hover != null && hoverPunkt && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={RAND.o} y2={H - RAND.u} stroke="var(--sepstrong)" />
              <circle cx={x(hover)} cy={y(hoverPunkt.plan)} r="4" fill="var(--chart2)" stroke="var(--card)" strokeWidth="2" />
              {hoverPunkt.datum <= heute && <circle cx={x(hover)} cy={y(hoverPunkt.ist)} r="4" fill="var(--chart)" stroke="var(--card)" strokeWidth="2" />}
            </g>
          )}
        </svg>
        {hover != null && hoverPunkt && (
          <div
            role="presentation"
            className="pointer-events-none absolute top-0 z-10 rounded-[10px] bg-card px-2.5 py-1.5 text-sekundaer shadow-float"
            style={{ left: `${(x(hover) / B) * 100}%`, transform: hover > punkte.length / 2 ? "translateX(-105%)" : "translateX(5%)" }}
          >
            <p className="font-medium text-label">Woche ab {datumKurz(hoverPunkt.datum)}</p>
            {hoverPunkt.datum <= heute && <p className="text-label2">Ist {geld(hoverPunkt.ist)}</p>}
            <p className="text-label2">Plan {geld(hoverPunkt.plan)}</p>
          </div>
        )}
      </div>
      <details className="mt-2 text-sekundaer text-label2">
        <summary className="cursor-pointer">Als Tabelle anzeigen</summary>
        <table className="mt-1 w-full text-left tabular-nums">
          <thead><tr><th scope="col" className="py-0.5 font-medium">Woche ab</th><th scope="col" className="py-0.5 text-right font-medium">Plan</th><th scope="col" className="py-0.5 text-right font-medium">Ist</th></tr></thead>
          <tbody>
            {punkte.map((p) => (
              <tr key={p.datum}><td>{datumKurz(p.datum)}</td><td className="text-right">{geld(p.plan)}</td><td className="text-right">{p.datum <= heute ? geld(p.ist) : "–"}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
