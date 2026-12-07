import { useQuery } from "@tanstack/react-query";

import { materialBedarfeApi } from "../../../api/endpoints";
import { Karte } from "../../../components/apple/Karte";
import { ZeitSummenBlock } from "../../../components/ZeitSummenBlock";
import { useAuth } from "../../../context/AuthContext";
import { VorOrtKontakteAbschnitt } from "../../../pages/feld/vorOrt/VorOrtKontakteAbschnitt";
import type { Projekt } from "../../../types";
import { ProjektAuftraggeberAbschnitt, ProjektRechnungAnAbschnitt } from "../ProjektAuftraggeberAbschnitt";

/** Inhalte des früheren ProjektDetailPanel, die in keinem Reiter der Akte aufgehen: Auftraggeber/Baustelle,
 * Rechnungsempfänger, Kontakte vor Ort, Materialbedarf (Positionen) und Zeitsummen. */
export function ProjektWeiteres({ projekt }: { projekt: Projekt }) {
  const { hatRecht } = useAuth();
  const { data: bedarfe } = useQuery({
    queryKey: ["material-bedarfe", "projekt", projekt.id],
    queryFn: () => materialBedarfeApi.list({ projekt_id: projekt.id }),
  });
  return (
    <Karte titel="Weitere Angaben" className="mt-4">
      <div className="space-y-4">
        <ProjektAuftraggeberAbschnitt projekt={projekt} />
        <ProjektRechnungAnAbschnitt projekt={projekt} />
        <VorOrtKontakteAbschnitt
          ziel="projekt"
          zielId={projekt.id}
          kundeId={projekt.kunde_id ?? null}
          standortId={projekt.standort_id ?? null}
          darfBearbeiten={hatRecht("projekte", "bearbeiten")}
          darfKorrigieren={hatRecht("vorgaenge", "bearbeiten")}
          layout="office"
        />
        <section aria-label="Materialbedarf">
          <h3 className="mb-1.5 text-sekundaer font-semibold text-label3">Materialbedarf</h3>
          {!bedarfe || bedarfe.length === 0 ? (
            <p className="text-fliess text-label2">Kein Materialbedarf erfasst.</p>
          ) : (
            <ul className="divide-y-[0.5px] divide-sep text-fliess">
              {bedarfe.map((b) => (
                <li key={b.id} className="flex items-baseline gap-3 py-1.5">
                  <span className="w-14 shrink-0 tabular-nums text-label">{b.menge}×</span>
                  <span className="min-w-0 flex-1 truncate text-label">{b.material_bezeichnung}</span>
                  <span className="text-meta text-label2">{b.vorgang_vorgangsnummer}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-label="Erfasste Zeit">
          <h3 className="mb-1.5 text-sekundaer font-semibold text-label3">Erfasste Zeit</h3>
          <ZeitSummenBlock filter={{ projekt_id: projekt.id }} />
        </section>
      </div>
    </Karte>
  );
}
