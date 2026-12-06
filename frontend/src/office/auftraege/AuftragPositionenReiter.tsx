import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { leistungsverzeichnisApi, materialApi } from "../../api/endpoints";
import { Karte } from "../../components/apple/Karte";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import type { AuftragSummen, EinsatzKurz } from "../../types";
import { formatEuro, formatMenge } from "../../utils/format";
import { einsatzLink } from "../../utils/verknuepfung";

function EinsatzPositionen({ auftragId, einsatz }: { auftragId: string; einsatz: EinsatzKurz }) {
  const [offen, setOffen] = useState(false);
  // Erst beim Aufklappen laden: je Einsatz zwei Requests wären für alle Einsätze auf einmal zu viel.
  const material = useQuery({
    queryKey: ["material-verwendungen", einsatz.id],
    queryFn: () => materialApi.verwendungen(einsatz.id),
    enabled: offen && !einsatz.nur_kurz,
  });
  const lv = useQuery({
    queryKey: ["lv-verwendungen", einsatz.id],
    queryFn: () => leistungsverzeichnisApi.verwendungen(einsatz.id),
    enabled: offen && !einsatz.nur_kurz,
  });
  const geladen = material.data && lv.data;
  const leer = geladen && material.data!.length === 0 && lv.data!.length === 0;

  return (
    <li className="border-b-[0.5px] border-sep last:border-b-0">
      <button
        type="button"
        aria-expanded={offen}
        onClick={() => setOffen((o) => !o)}
        className="flex w-full items-center gap-2 py-3 text-left"
      >
        <ChevronDown size={14} strokeWidth={2} aria-hidden="true" className={`shrink-0 text-label3 transition-transform ${offen ? "" : "-rotate-90"}`} />
        <span className="text-meta text-label3">{einsatz.vorgangsnummer}</span>
        <span className="min-w-0 flex-1 truncate text-fliess font-semibold text-label">{einsatz.titel}</span>
      </button>
      {offen && (
        <div className="pb-3 pl-6 text-fliess">
          {einsatz.nur_kurz ? (
            <p className="text-label2">Keine Berechtigung für die Details dieses Einsatzes.</p>
          ) : !geladen ? (
            <p className="text-label2">Lädt…</p>
          ) : leer ? (
            <p className="text-label2">Keine Positionen erfasst.</p>
          ) : (
            <ul className="space-y-1">
              {lv.data!.map((p) => (
                <li key={p.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-label">{p.lv_bezeichnung}</span>
                  <span className="shrink-0 tabular-nums text-label2">
                    {formatMenge(p.menge)} {p.lv_einheit} · {formatEuro(Number(p.menge) * Number(p.lv_einzelpreis))}
                  </span>
                </li>
              ))}
              {material.data!.map((m) => (
                <li key={m.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-label">{m.material_bezeichnung}</span>
                  <span className="shrink-0 tabular-nums text-label2">
                    {formatMenge(m.menge)} {m.material_einheit}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <VerknuepfungsLink to={einsatzLink(auftragId, einsatz.id)} className="mt-2 text-sekundaer">
            Im Einsatz bearbeiten
          </VerknuepfungsLink>
        </div>
      )}
    </li>
  );
}

/** Reiter "Positionen": Leistungen und Material der Einsätze, je Einsatz einklappbar. Bearbeitet wird im Einsatz. */
export function AuftragPositionenReiter({
  auftragId,
  einsaetze,
  summen,
}: {
  auftragId: string;
  einsaetze: EinsatzKurz[];
  summen: AuftragSummen | undefined;
}) {
  return (
    <Karte
      titel="Positionen nach Einsatz"
      aktion={summen?.positionen_netto != null && <span className="text-fliess text-label2">{formatEuro(summen.positionen_netto)} netto</span>}
      className="max-w-3xl"
    >
      {einsaetze.length === 0 ? (
        <p className="text-fliess text-label2">Noch kein Einsatz.</p>
      ) : (
        <ul>
          {einsaetze.map((e) => (
            <EinsatzPositionen key={e.id} auftragId={auftragId} einsatz={e} />
          ))}
        </ul>
      )}
    </Karte>
  );
}
