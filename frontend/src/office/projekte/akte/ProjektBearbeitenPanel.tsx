import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { projekteApi, usersApi } from "../../../api/endpoints";
import { PROJEKT_PHASEN, type ProjektPhase } from "../../../api/projektAkte";
import { SeitenPanel } from "../../../components/apple/SeitenPanel";
import { Select } from "../../../components/apple/Select";
import { SearchableSelect } from "../../../components/SearchableSelect";
import { useAuth } from "../../../context/AuthContext";
import type { Projekt } from "../../../types";

/** Bearbeiten-Formular des Projekts (früher "Details" im ProjektDetailPanel), jetzt aus dem "…"-Menü im Kopf der
 * Projektakte. Phase, Projektleitung und Zeitraum kommen mit der Projektakte dazu. */
export function ProjektBearbeitenPanel({ projekt, onClose }: { projekt: Projekt; onClose: () => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const [name, setName] = useState(projekt.name);
  const [beschreibung, setBeschreibung] = useState(projekt.beschreibung ?? "");
  const [archiviert, setArchiviert] = useState(projekt.archiviert);
  const [phase, setPhase] = useState<ProjektPhase>(projekt.phase ?? "umsetzung");
  const [projektart, setProjektart] = useState(projekt.projektart ?? "");
  const [leiter, setLeiter] = useState(projekt.projektleiter_id ?? "");
  const [start, setStart] = useState(projekt.start_am ?? "");
  const [ende, setEnde] = useState(projekt.ende_am ?? "");
  const [reserve, setReserve] = useState(projekt.budget_reserve ?? "");
  const darfBudget = hatRecht("projekte", "budget_sehen");

  const { data: users } = useQuery({ queryKey: ["users", "auswahl"], queryFn: () => usersApi.auswahl() });

  const speichern = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      projekteApi.update(projekt.id, {
        name: name.trim(),
        beschreibung: beschreibung.trim(),
        archiviert,
        phase,
        projektart: projektart.trim() || null,
        projektleiter_id: leiter || null,
        start_am: start || null,
        ende_am: ende || null,
        ...(darfBudget ? { budget_reserve: reserve.trim() ? reserve.trim().replace(",", ".") : null } : {}),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projekte"] });
      void queryClient.invalidateQueries({ queryKey: ["projekt-akte"] });
      onClose();
    },
  });

  return (
    <SeitenPanel offen titel="Projekt bearbeiten" onClose={onClose}>
      <form
        className="space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !speichern.isPending) speichern.mutate();
        }}
      >
        <div>
          <label htmlFor={`${uid}-name`} className="mb-1.5 block text-meta font-bold text-label3">Name</label>
          <input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} className="field-ap" />
        </div>
        <div>
          <label htmlFor={`${uid}-bes`} className="mb-1.5 block text-meta font-bold text-label3">Beschreibung</label>
          <textarea id={`${uid}-bes`} value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} rows={3} className="field-ap" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-phase`} className="mb-1.5 block text-meta font-bold text-label3">Phase</label>
            <Select id={`${uid}-phase`} value={phase} onChange={(e) => setPhase(e.target.value as ProjektPhase)}>
              {PROJEKT_PHASEN.map((p) => (
                <option key={p.wert} value={p.wert}>{p.label}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor={`${uid}-art`} className="mb-1.5 block text-meta font-bold text-label3">Projektart</label>
            <input id={`${uid}-art`} value={projektart} onChange={(e) => setProjektart(e.target.value)} placeholder="z. B. Sanierung" className="field-ap" />
          </div>
        </div>
        <div>
          <label htmlFor={`${uid}-leiter`} className="mb-1.5 block text-meta font-bold text-label3">Projektleitung</label>
          <SearchableSelect
            id={`${uid}-leiter`}
            value={leiter}
            onChange={setLeiter}
            placeholder="Nicht festgelegt"
            options={(users ?? []).map((u) => ({ value: u.id, label: u.name }))}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-start`} className="mb-1.5 block text-meta font-bold text-label3">Start</label>
            <input id={`${uid}-start`} type="date" value={start} onChange={(e) => setStart(e.target.value)} className="field-ap" />
          </div>
          <div>
            <label htmlFor={`${uid}-ende`} className="mb-1.5 block text-meta font-bold text-label3">Ende</label>
            <input id={`${uid}-ende`} type="date" value={ende} onChange={(e) => setEnde(e.target.value)} className="field-ap" />
          </div>
        </div>
        {darfBudget && (
          <div>
            <label htmlFor={`${uid}-reserve`} className="mb-1.5 block text-meta font-bold text-label3">Budgetreserve (€)</label>
            <input id={`${uid}-reserve`} inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} className="field-ap" />
          </div>
        )}
        <label className="flex items-center gap-2 text-fliess text-label">
          <input type="checkbox" checked={archiviert} onChange={(e) => setArchiviert(e.target.checked)} className="h-4 w-4" />
          Archiviert
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ap">Abbrechen</button>
          <button type="submit" disabled={!name.trim() || speichern.isPending} className="btn-ap-primary">Speichern</button>
        </div>
      </form>
    </SeitenPanel>
  );
}
