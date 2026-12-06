import { Navigation } from "lucide-react";

import { Karte } from "../../components/apple/Karte";
import { useAuth } from "../../context/AuthContext";
import { VorOrtKontakteAbschnitt } from "../../pages/feld/vorOrt/VorOrtKontakteAbschnitt";
import type { AuftragDetail } from "../../types";
import { adresseAlsZeile } from "../../pages/feld/vorgang/konstanten";
import { AuftragAuftraggeberAbschnitt, AuftragLeistungsortAbschnitt } from "./AuftragOrtAbschnitte";
import { useAuftragAktualisieren } from "./useAuftragAktualisieren";

/** Karte "Ort und Kontakt": die bestehenden Abschnitte für Auftraggeber, Leistungsort und Kontakte vor Ort. */
export function AuftragOrtKarte({ auftrag }: { auftrag: AuftragDetail }) {
  const { hatRecht } = useAuth();
  const aktualisieren = useAuftragAktualisieren(auftrag.id);
  const adresse = auftrag.standort?.adresse ? adresseAlsZeile(auftrag.standort.adresse) : null;
  const routeUrl = adresse ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adresse)}` : null;
  const speichern = (body: Parameters<typeof aktualisieren.mutate>[0], onFertig: () => void) =>
    aktualisieren.mutate(body, { onSuccess: onFertig });

  return (
    <Karte
      titel="Ort und Kontakt"
      aktion={
        routeUrl && (
          <a href={routeUrl} target="_blank" rel="noopener noreferrer" className="btn-ap-ghost">
            <Navigation size={14} strokeWidth={1.75} aria-hidden="true" />
            Route
          </a>
        )
      }
    >
      <div className="space-y-4">
        <AuftragLeistungsortAbschnitt auftrag={auftrag} laeuft={aktualisieren.isPending} speichern={speichern} />
        <AuftragAuftraggeberAbschnitt auftrag={auftrag} laeuft={aktualisieren.isPending} speichern={speichern} />
        <VorOrtKontakteAbschnitt
          ziel="auftrag"
          zielId={auftrag.id}
          kundeId={auftrag.kunde_id}
          standortId={auftrag.standort_id ?? null}
          darfBearbeiten={hatRecht("vorgaenge", "bearbeiten")}
          darfKorrigieren={hatRecht("vorgaenge", "bearbeiten")}
          layout="office"
          vorgangAnzahl={auftrag.einsaetze_gesamt ?? auftrag.vorgaenge_gesamt ?? 0}
        />
      </div>
    </Karte>
  );
}
