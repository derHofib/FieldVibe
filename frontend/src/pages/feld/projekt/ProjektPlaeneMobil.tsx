import { useMutation } from "@tanstack/react-query";
import { CloudOff, FileText } from "lucide-react";
import { useMemo } from "react";

import type { ProjektDatei } from "../../../api/projektAkte";
import { EmptyState } from "../../../components/EmptyState";
import { FehlerZustand } from "../../../components/FehlerZustand";
import { FeldAbschnitt, FeldKartenListe } from "../../../components/feld/FeldListe";
import { SkeletonList } from "../../../components/Skeleton";
import { PlanZeile } from "./PlanZeile";
import { planOeffnen, type usePlaene } from "./usePlaene";

/** Öffnet einen Plan; ohne Netz und ohne Offline-Kopie gibt es eine verständliche Meldung statt eines Netzfehlers. */
export function usePlanOeffnen(projektId: string) {
  return useMutation({
    mutationFn: async (datei: ProjektDatei) => {
      try {
        await planOeffnen(projektId, datei);
      } catch (err) {
        if (!navigator.onLine) throw new Error("Dieser Plan ist offline nicht verfügbar. Bitte einmal mit Netz öffnen.");
        throw err;
      }
    },
  });
}

/** Pläne-Reiter: alle für die Feld-App freigegebenen Dateien (aktueller Stand), nach Ordner gruppiert. */
export function ProjektPlaeneMobil({ projektId, plaene }: { projektId: string; plaene: ReturnType<typeof usePlaene> }) {
  const oeffnen = usePlanOeffnen(projektId);
  const { liste, dateien, offlineIds } = plaene;
  const gruppen = useMemo(() => {
    const je = new Map<string, ProjektDatei[]>();
    for (const d of dateien) je.set(d.ordner || "Allgemein", [...(je.get(d.ordner || "Allgemein") ?? []), d]);
    return [...je.entries()];
  }, [dateien]);

  if (liste.isLoading) return <SkeletonList count={4} />;
  if (liste.error && !liste.data) return <FehlerZustand fehler={liste.error} was="Die Pläne" onErneut={() => void liste.refetch()} />;
  if (dateien.length === 0) return <EmptyState icon={FileText} text="Für die Feld-App sind noch keine Pläne freigegeben." />;

  return (
    <div>
      {liste.data?.ausCache && (
        <p className="mx-1 mt-3 flex items-center gap-1.5 text-sekundaer text-label3">
          <CloudOff size={14} strokeWidth={1.75} aria-hidden="true" /> Kein Netz: Stand wie zuletzt geladen
        </p>
      )}
      {gruppen.map(([ordner, liste]) => (
        <section key={ordner} aria-label={ordner}>
          <FeldAbschnitt titel={ordner} rechts={liste.length} />
          <FeldKartenListe>
            {liste.map((d, i) => (
              <PlanZeile key={d.id} datei={d} offline={offlineIds.has(d.id)} onOeffnen={() => oeffnen.mutate(d)} last={i === liste.length - 1} />
            ))}
          </FeldKartenListe>
        </section>
      ))}
    </div>
  );
}
