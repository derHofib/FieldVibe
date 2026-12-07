import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import { useMemo } from "react";

import { projektAkteApi } from "../../../api/projektAkte";
import { projektAufgabenApi } from "../../../api/endpoints";
import { AbhakKreis } from "../../../components/apple/AbhakKreis";
import { EmptyState } from "../../../components/EmptyState";
import { FehlerZustand } from "../../../components/FehlerZustand";
import { FeldAbschnitt, FeldKartenListe } from "../../../components/feld/FeldListe";
import { SkeletonList } from "../../../components/Skeleton";
import { useAuth } from "../../../context/AuthContext";
import { formatIsoTag, heuteIso } from "../../../utils/format";
import type { ProjektAufgabe } from "../../../types";
import { eigeneKarten } from "./projektLogik";

/** Eigene Karten (mir zugewiesen) aller Boards des Projekts; Abhaken verschiebt die Karte in die letzte Spalte
 * ihres Boards und setzt sie auf erledigt. */
export function useEigeneKarten(projektId: string | undefined) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ["projekt-eigene-karten", projektId, currentUser?.id],
    queryFn: async () => eigeneKarten(await projektAufgabenApi.list({ projekt_id: projektId!, erledigt: "alle", erledigt_seit: heuteIso(-14) }), currentUser?.id),
    enabled: !!projektId && !!currentUser,
  });
}

export function ProjektAufgabenMobil({ projektId }: { projektId: string }) {
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const darfAbhaken = hatRecht("projekte", "bearbeiten");
  const karten = useEigeneKarten(projektId);
  const { data: boards } = useQuery({ queryKey: ["projekt-boards", projektId], queryFn: () => projektAkteApi.boards(projektId) });

  const abhaken = useMutation({
    meta: { erfolg: "Aufgabe erledigt" },
    mutationFn: async (karte: ProjektAufgabe) => {
      const spalten = await projektAkteApi.spalten(projektId, karte.board_id!);
      const letzte = [...spalten].sort((a, b) => a.reihenfolge - b.reihenfolge).at(-1);
      return projektAufgabenApi.update(karte.id, { ...(letzte && letzte.id !== karte.spalte_id ? { spalte_id: letzte.id } : {}), erledigt: true });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projekt-eigene-karten", projektId] });
      void queryClient.invalidateQueries({ queryKey: ["projekt-uebersicht", projektId] });
    },
  });

  const gruppen = useMemo(() => {
    const namen = new Map((boards?.kanban ?? []).map((b) => [b.id, b.name]));
    const je = new Map<string, ProjektAufgabe[]>();
    for (const k of karten.data ?? []) {
      const name = namen.get(k.board_id!) ?? "Aufgaben";
      je.set(name, [...(je.get(name) ?? []), k]);
    }
    return [...je.entries()];
  }, [karten.data, boards]);

  if (karten.isLoading) return <SkeletonList count={3} />;
  if (karten.error && !karten.data) return <FehlerZustand fehler={karten.error} was="Deine Aufgaben" onErneut={() => void karten.refetch()} />;
  if (gruppen.length === 0) return <EmptyState icon={ListChecks} text="Dir sind in diesem Projekt keine Aufgaben zugewiesen." />;

  const heute = heuteIso();
  return (
    <div>
      {gruppen.map(([name, liste]) => (
        <section key={name} aria-label={name}>
          <FeldAbschnitt titel={name} rechts={`${liste.filter((k) => !k.erledigt_am).length} offen`} />
          <FeldKartenListe>
            {liste.map((k, i) => {
              const erledigt = !!k.erledigt_am;
              const ueberfaellig = !erledigt && !!k.faelligkeit_am && k.faelligkeit_am.slice(0, 10) < heute;
              return (
                <div key={k.id} className="relative flex min-h-[60px] items-center gap-3 px-4 py-[11px]">
                  {darfAbhaken ? (
                    <AbhakKreis
                      checked={erledigt}
                      ariaLabel={`${k.titel} abhaken`}
                      onChange={() => !erledigt && !abhaken.isPending && abhaken.mutate(k)}
                    />
                  ) : (
                    <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0 rounded-full border-[1.5px] border-label3" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[16px] font-semibold tracking-[-0.01em] ${erledigt ? "text-label3 line-through" : "text-label"}`}>{k.titel}</span>
                    {(k.spalte_name || k.faelligkeit_am) && (
                      <span className={`block text-[13.5px] ${ueberfaellig ? "font-medium text-st-fehlt" : "text-label3"}`}>
                        {[k.spalte_name, k.faelligkeit_am ? `${ueberfaellig ? "überfällig seit" : "fällig"} ${formatIsoTag(k.faelligkeit_am.slice(0, 10)).slice(0, 6)}` : null].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </span>
                  {i < liste.length - 1 && <span aria-hidden="true" className="absolute right-0 bottom-0 left-4 h-px bg-sep" />}
                </div>
              );
            })}
          </FeldKartenListe>
        </section>
      ))}
    </div>
  );
}
