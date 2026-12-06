import { useMemo } from "react";
import { useNavigate } from "react-router-dom";

import type { ProjektAuftrag } from "../../../api/projektAkte";
import { Karte } from "../../../components/apple/Karte";
import { datumKurz } from "./akteDarstellung";

/** Aufträge als Balken vom ersten bis zum letzten Einsatztermin; seit Etappe C im Reiter "Plan" (vorher Ansicht
 * "Zeitachse" im Reiter Aufträge). */
export function AuftraegeZeitachse({ auftraege }: { auftraege: ProjektAuftrag[] }) {
  const navigate = useNavigate();
  // Zeitraum je Auftrag = erster bis letzter Einsatztermin; Aufträge ohne Termin stehen unten ohne Balken.
  const zeilen = useMemo(
    () =>
      auftraege.map((a) => {
        const tage = [...a.einsaetze.map((e) => e.naechster_termin_start), a.naechster_termin?.start_at].filter((t): t is string => !!t).map((t) => Date.parse(t.slice(0, 10)));
        return { a, von: tage.length ? Math.min(...tage) : null, bis: tage.length ? Math.max(...tage) : null };
      }),
    [auftraege],
  );
  const alle = zeilen.flatMap((z) => (z.von != null && z.bis != null ? [z.von, z.bis] : []));
  const min = alle.length ? Math.min(...alle) : 0;
  const max = alle.length ? Math.max(...alle) : 0;
  const spanne = Math.max(max - min, 86_400_000);
  return (
    <Karte titel="Aufträge im Plan">
      {alle.length === 0 ? (
        <p className="text-fliess text-label2">Noch keine Einsatztermine geplant.</p>
      ) : (
        <ul className="space-y-2">
          {zeilen.map(({ a, von, bis }) => (
            <li key={a.id} className="grid grid-cols-[minmax(160px,260px)_1fr] items-center gap-3 text-fliess">
              <button type="button" onClick={() => navigate(`/auftraege/${a.id}`)} className="flex min-w-0 items-baseline gap-2 text-left">
                <span className="shrink-0 tabular-nums text-label2">{a.auftragsnummer}</span>
                <span className="truncate text-label">{a.titel}</span>
              </button>
              <div className="relative h-5 rounded-[6px] bg-fill">
                {von != null && bis != null ? (
                  <div
                    role="img"
                    aria-label={`${a.titel}: ${datumKurz(new Date(von).toISOString())} bis ${datumKurz(new Date(bis).toISOString())}`}
                    className="absolute top-0 h-5 rounded-[6px] bg-tint-solid"
                    style={{ left: `${((von - min) / spanne) * 100}%`, width: `max(6px, ${((bis - von) / spanne) * 100}%)` }}
                  />
                ) : (
                  <span className="px-2 text-meta text-label3">kein Termin</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {alle.length > 0 && (
        <p className="mt-3 flex justify-between text-meta text-label3">
          <span>{datumKurz(new Date(min).toISOString())}</span>
          <span>{datumKurz(new Date(max).toISOString())}</span>
        </p>
      )}
    </Karte>
  );
}

