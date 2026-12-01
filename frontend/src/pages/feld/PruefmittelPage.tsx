import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { heuteIso } from "../../utils/format";
import { useId, useState } from "react";
import { Gauge, Plus } from "lucide-react";

import { pruefmittelApi, usersApi } from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import type { Pruefmittel, PruefmittelStatus } from "../../types";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { AktionsMenue } from "../../components/AktionsMenue";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { SkeletonList } from "../../components/Skeleton";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { SearchField } from "../../components/apple/SearchField";
import { Select } from "../../components/apple/Select";
import { FeldAbschnitt } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../components/feld/RundKnopf";

const STATUS_LABEL: Record<PruefmittelStatus, string> = {
  aktiv: "Aktiv",
  defekt: "Defekt",
  ausser_betrieb: "Außer Betrieb",
};

function faelligkeitsFarbe(datum: string): string {
  const heute = heuteIso();
  if (datum < heute) return "text-st-fehlt ";
  if (datum <= heuteIso(7)) return "text-st-arbeit ";
  return "text-label2";
}

function formatDatum(datum: string): string {
  return new Date(datum).toLocaleDateString("de-DE");
}

interface NeuesForm {
  bezeichnung: string;
  seriennummer: string;
  zugewiesenAn: string;
  intervallMonate: string;
}

export function PruefmittelPage() {
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const { currentUser, hatRecht } = useAuth();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<NeuesForm>({
    bezeichnung: "",
    seriennummer: "",
    zugewiesenAn: "",
    intervallMonate: "12",
  });

  const { data: pruefmittel, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["pruefmittel"],
    queryFn: () => pruefmittelApi.list(),
  });
  const { data: users } = useQuery({ queryKey: ["users", "auswahl"], queryFn: usersApi.auswahl, enabled: hatRecht("mitarbeiterverwaltung", "sehen") });
  const zuweisbareNutzer = (users ?? []).filter((u) => u.aktiv);

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: pruefmittelApi.create,
    onSuccess: () => {
      setShowForm(false);
      setForm({ bezeichnung: "", seriennummer: "", zugewiesenAn: "", intervallMonate: "12" });
      queryClient.invalidateQueries({ queryKey: ["pruefmittel"] });
    },
  });

  const updateMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: ({ id, body }: { id: string; body: Parameters<typeof pruefmittelApi.update>[1] }) =>
      pruefmittelApi.update(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pruefmittel"] }),
  });

  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (id: string) => pruefmittelApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pruefmittel"] }),
  });

  const kannLoeschen = currentUser?.role === "loesch_operativ";

  const [suche, setSuche] = useState("");
  const sortiert = [...(pruefmittel ?? [])]
    .filter((m) => `${m.bezeichnung} ${m.seriennummer ?? ""}`.toLocaleLowerCase("de").includes(suche.trim().toLocaleLowerCase("de")))
    .sort((a, b) => a.naechste_kalibrierung_am.localeCompare(b.naechste_kalibrierung_am));
  // Gruppen wie in der Office-Liste nach Dringlichkeit der Kalibrierung.
  const gruppen = [
    { titel: "Überfällig", liste: sortiert.filter((m) => m.naechste_kalibrierung_am < heuteIso()) },
    { titel: "Bald fällig", liste: sortiert.filter((m) => m.naechste_kalibrierung_am >= heuteIso() && m.naechste_kalibrierung_am <= heuteIso(7)) },
    { titel: "Später", liste: sortiert.filter((m) => m.naechste_kalibrierung_am > heuteIso(7)) },
  ].filter((g) => g.liste.length > 0);

  const nameFuer = (userId: string | null) => users?.find((u) => u.id === userId)?.name ?? "—";

  const markiereKalibriert = (mittel: Pruefmittel) => {
    updateMutation.mutate({
      id: mittel.id,
      body: { letzte_kalibrierung_am: heuteIso() },
    });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-3 px-1">
      <FeldSeitenkopf titel="Prüfmittel" aktionen={<RundKnopf icon={Plus} label="Neues Prüfmittel" onClick={() => setShowForm(true)} primaer />} />

      {(pruefmittel ?? []).length > 0 && (
        <SearchField groesse="feld" value={suche} onChange={setSuche} placeholder="Bezeichnung oder Seriennummer" ariaLabel="Prüfmittel suchen" />
      )}

      <AnlegenPanel offen={showForm} titel="Neues Prüfmittel" onClose={() => setShowForm(false)}>
        <div className="space-y-3 p-4">
          <div>
            <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label2">
              Bezeichnung
            </label>
            <input id={`${uid}-0`}
              value={form.bezeichnung}
              onChange={(e) => setForm({ ...form, bezeichnung: e.target.value })}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              placeholder="z.B. Installationstester Gossen Metrahit"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-1`} className="mb-1 block text-meta font-medium text-label2">
              Seriennummer
            </label>
            <input id={`${uid}-1`}
              value={form.seriennummer}
              onChange={(e) => setForm({ ...form, seriennummer: e.target.value })}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-2`} className="mb-1 block text-sekundaer font-medium text-label2">
              Zugewiesen an
            </label>
            <Select id={`${uid}-2`}
              value={form.zugewiesenAn}
              onChange={(e) => setForm({ ...form, zugewiesenAn: e.target.value })}
            >
              <option value="">Niemand</option>
              {zuweisbareNutzer.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor={`${uid}-3`} className="mb-1 block text-sekundaer font-medium text-label2">
              Kalibrierintervall (Monate)
            </label>
            <input id={`${uid}-3`}
              type="number"
              min={1}
              value={form.intervallMonate}
              onChange={(e) => setForm({ ...form, intervallMonate: e.target.value })}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <button
            disabled={!form.bezeichnung || !form.intervallMonate || createMutation.isPending}
            onClick={() =>
              createMutation.mutate({
                bezeichnung: form.bezeichnung,
                seriennummer: form.seriennummer || undefined,
                zugewiesen_an: form.zugewiesenAn || undefined,
                kalibrierintervall_monate: Number(form.intervallMonate),
              })
            }
            className="btn-touch w-full rounded-md btn-ap-primary px-4 py-2 text-sekundaer font-medium disabled:opacity-50"
          >
            Anlegen
          </button>
        </div>
      </AnlegenPanel>

      <div className="space-y-2">
        {isLoading ? (
          <SkeletonList count={3} />
        ) : ladeFehler && !pruefmittel ? (
          <FehlerZustand fehler={ladeFehler} was="Die Prüfmittel" onErneut={() => void neuLaden()} />
        ) : sortiert.length === 0 ? (
          <EmptyState
            icon={Gauge}
            text="Keine Prüfmittel erfasst. Erfasse Messgeräte, um ihre Kalibrierfristen im Blick zu behalten."
            action={
              <button onClick={() => setShowForm(true)} className={NEU_BUTTON_KLASSE}>
                + Neues Prüfmittel
              </button>
            }
          />
        ) : (
          <div>
            {gruppen.map((gruppe) => (
              <div key={gruppe.titel}>
                <FeldAbschnitt titel={gruppe.titel} rechts={String(gruppe.liste.length)} />
                <div className="space-y-2.5">
                  {gruppe.liste.map((mittel) => (
            <div
              key={mittel.id}
              className="card-ap card-feld p-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-fliess font-medium text-label">
                    {mittel.bezeichnung}
                  </div>
                  {mittel.seriennummer && (
                    <div className="text-meta text-label2">SN {mittel.seriennummer}</div>
                  )}
                  <div className="text-sekundaer text-label2">
                    Zugewiesen: {nameFuer(mittel.zugewiesen_an)}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="inline-flex h-6 items-center rounded-full bg-fill px-2.5 text-[12.5px] font-semibold text-label">
                    {STATUS_LABEL[mittel.status]}
                  </span>
                  {kannLoeschen && (
                    <AktionsMenue
                      label={`Aktionen für ${mittel.bezeichnung}`}
                      eintraege={[
                        {
                          label: "Löschen",
                          destruktiv: true,
                          disabled: deleteMutation.isPending,
                          onClick: async () => {
                            if (await bestaetigen({ titel: `Prüfmittel "${mittel.bezeichnung}" löschen?`, bestaetigenLabel: "Löschen" })) {
                              deleteMutation.mutate(mittel.id);
                            }
                          },
                        },
                      ]}
                    />
                  )}
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className={`text-fliess font-medium ${faelligkeitsFarbe(mittel.naechste_kalibrierung_am)}`}>
                  Fällig: {formatDatum(mittel.naechste_kalibrierung_am)}
                </span>
                <button
                  onClick={() => markiereKalibriert(mittel)}
                  disabled={updateMutation.isPending}
                  className="btn-touch rounded-[12px] bg-fill px-3.5 text-[14.5px] font-semibold text-label disabled:opacity-50"
                >
                  Kalibrierung erfolgt (heute)
                </button>
              </div>
            </div>
            ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
