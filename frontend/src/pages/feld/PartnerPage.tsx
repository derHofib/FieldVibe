import { useQuery } from "@tanstack/react-query";
import { HardHat, Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { partnerApi } from "../../api/endpoints";
import { PartnerAnlegenFormular } from "../../components/PartnerAnlegenFormular";
import { EmptyState } from "../../components/EmptyState";
import { SearchField } from "../../components/apple/SearchField";
import { FeldKachel, FeldKartenListe, FeldZeile, initialenVon } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../components/feld/RundKnopf";
import { SkeletonList } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import { istModulAktiv } from "../../utils/module";
import { FehlerZustand } from "../../components/FehlerZustand";
import { AnlegenPanel } from "../../components/AnlegenPanel";

/** Partner-/Nachunternehmer-Verwaltung -- Firmen, denen einzelne Vorgaenge
 * (komplett oder als Teilleistung) delegiert werden koennen, siehe
 * VorgangDetailPage.tsx "Nachunternehmer"-Karte. Bewusst analog zur
 * Kundenverwaltung (KundenPage.tsx) aufgebaut. */
export function PartnerPage() {
  const { currentUser, hatRecht } = useAuth();
  const navigate = useNavigate();

  const kannSehen = istModulAktiv(currentUser, "nachunternehmer") && hatRecht("partner", "sehen");

  const [showForm, setShowForm] = useState(false);
  const [suche, setSuche] = useState("");

  const { data: partner, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["partner"],
    queryFn: () => partnerApi.list(),
    enabled: kannSehen,
  });
  const partnerGefiltert = (partner ?? []).filter((p) => {
    if (!suche.trim()) return true;
    const q = suche.trim().toLowerCase();
    return p.name.toLowerCase().includes(q) || (p.gewerk ?? "").toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      <FeldSeitenkopf
        titel="Partner & Nachunternehmer"
        aktionen={<RundKnopf icon={Plus} label="Neuer Partner" onClick={() => setShowForm(true)} primaer />}
      />

      <AnlegenPanel offen={showForm} titel="Neuer Partner" onClose={() => setShowForm(false)}>
        <PartnerAnlegenFormular
          onAngelegt={(p) => {
            setShowForm(false);
            navigate(`/partner/${p.id}`);
          }}
        />
      </AnlegenPanel>

      <div className="space-y-2">
        {(partner ?? []).length > 0 && (
          <SearchField groesse="feld" value={suche} onChange={setSuche} placeholder="Suche nach Name oder Gewerk…" ariaLabel="Partner suchen" />
        )}
        {isLoading ? (
          <SkeletonList count={3} />
        ) : ladeFehler && !partner ? (
          <FehlerZustand fehler={ladeFehler} was="Die Partner" onErneut={() => void neuLaden()} />
        ) : (partner ?? []).length === 0 ? (
          <EmptyState icon={HardHat} text="Noch keine Partner/Nachunternehmer angelegt." />
        ) : partnerGefiltert.length === 0 ? (
          <p className="text-center text-sekundaer text-label2">
            Keine Partner gefunden für „{suche}".
          </p>
        ) : (
          <FeldKartenListe>
            {partnerGefiltert.map((p, i) => (
              <FeldZeile
                key={p.id}
                kachel={<FeldKachel initialen={initialenVon(p.name)} />}
                titel={p.name}
                unter={p.gewerk ?? undefined}
                rechts={
                  !p.aktiv ? (
                    <span className="rounded-[var(--radius-ap-pill)] border border-sep px-2 py-1 text-meta text-label">inaktiv</span>
                  ) : undefined
                }
                to={`/partner/${p.id}`}
                last={i === partnerGefiltert.length - 1}
              />
            ))}
          </FeldKartenListe>
        )}
      </div>
    </div>
  );
}
