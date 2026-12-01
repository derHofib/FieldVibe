import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { useEffect, useId, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { lieferantenApi, materialApi, tagsApi } from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { DetailSkeleton } from "../../components/Skeleton";
import { Select } from "../../components/apple/Select";
import { AktionsMenue } from "../../components/AktionsMenue";
import { Karte } from "../../components/apple/Karte";
import { FeldDetailKopf } from "../../components/feld/FeldDetailKopf";
import { Boxes, Euro, Trash2, Warehouse } from "lucide-react";

/** `id`/`eingebettet` nur für das Detailpanel der Office-Materialliste
 * (office/material): dort fehlt die Route, und "Zurück" ergibt keinen Sinn. */
export function MaterialDetailPage({
  id: idProp,
  eingebettet = false,
}: { id?: string; eingebettet?: boolean } = {}) {
  const { id: idParam } = useParams<{ id: string }>();
  const id = idProp ?? idParam;
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const kannLoeschen = hatRecht("material", "loeschen");

  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => materialApi.remove(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["material"] });
      navigate("/material");
    },
  });

  const [form, setForm] = useState({
    bezeichnung: "",
    einheit: "",
    mindestbestand: "",
    einzelpreis: "",
    lieferant_id: "",
    artikelnummer: "",
    bestell_url: "",
  });
  const [neuerTag, setNeuerTag] = useState("");

  const { data: material, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["material-detail", id],
    queryFn: () => materialApi.get(id!),
    enabled: !!id,
  });
  const { data: lieferanten } = useQuery({ queryKey: ["lieferanten"], queryFn: () => lieferantenApi.list() });
  const { data: alleTags } = useQuery({ queryKey: ["tags"], queryFn: tagsApi.list });

  useEffect(() => {
    if (material) {
      setForm({
        bezeichnung: material.bezeichnung,
        einheit: material.einheit,
        mindestbestand: material.mindestbestand,
        einzelpreis: material.einzelpreis ?? "",
        lieferant_id: material.lieferant_id ?? "",
        artikelnummer: material.artikelnummer ?? "",
        bestell_url: material.bestell_url ?? "",
      });
    }
  }, [material]);

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      materialApi.update(id!, {
        bezeichnung: form.bezeichnung,
        einheit: form.einheit,
        mindestbestand: form.mindestbestand,
        einzelpreis: form.einzelpreis || undefined,
        lieferant_id: form.lieferant_id || undefined,
        artikelnummer: form.artikelnummer || undefined,
        bestell_url: form.bestell_url || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["material-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["material"] });
    },
  });

  const tagHinzufuegenMutation = useMutation({
    mutationFn: async () => {
      const label = neuerTag.trim().toLowerCase().replace(/^#/, "");
      const bestehender = alleTags?.find((t) => t.label === label);
      const tagId = bestehender ? bestehender.id : (await tagsApi.create(label)).id;
      await tagsApi.assign(tagId, "material", id!);
    },
    onSuccess: () => {
      setNeuerTag("");
      queryClient.invalidateQueries({ queryKey: ["material-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["material"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
    },
  });

  const tagEntfernenMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (tagId: string) => tagsApi.unassign(tagId, "material", id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["material-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["material"] });
    },
  });

  if (ladeFehler && !material) return <FehlerZustand fehler={ladeFehler} was="Das Material" zurueck onErneut={() => void neuLaden()} className="py-6" />;
  if (!material) return <DetailSkeleton />;


  const zugewieseneTags = (material.tag_ids ?? [])
    .map((tagId) => alleTags?.find((t) => t.id === tagId))
    .filter((t): t is NonNullable<typeof t> => !!t);
  const verfuegbareTags = (alleTags ?? []).filter((t) => !material.tag_ids.includes(t.id));

  return (
    <div className="space-y-4 @container">
      {eingebettet ? (
        <>
      <div className="flex items-center justify-between">
        {eingebettet ? (
          <span />
        ) : (
          <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
            ← Zurück
          </button>
        )}
        {kannLoeschen && (
          <AktionsMenue
            label="Weitere Aktionen"
            touch
            eintraege={[
              {
                label: "Material löschen",
                icon: Trash2,
                destruktiv: true,
                disabled: deleteMutation.isPending,
                onClick: async () => {
                  if (await bestaetigen({ titel: "Material löschen?", text: "Es wandert in den Papierkorb.", bestaetigenLabel: "Löschen" })) {
                    deleteMutation.mutate();
                  }
                },
              },
            ]}
          />
        )}
      </div>

      <div className="card-ap p-4">
        <h1 className="font-heading text-titel-desktop font-semibold text-label">{material.bezeichnung}</h1>
        {material.artikelnummer && <p className="mt-1 text-sekundaer text-label2">Art.-Nr. {material.artikelnummer}</p>}
        {material.bestaende.length > 0 && (
          <div className="mt-2 space-y-1 border-t border-sep pt-2 text-sekundaer ">
            {material.bestaende.map((b) => (
              <div key={b.lager_id} className="flex items-center justify-between text-label2">
                <span>{b.lager_bezeichnung}</span>
                <span>
                  {b.menge} {material.einheit}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

        </>
      ) : (
        <>
          <FeldDetailKopf
            titel={material.bezeichnung}
            unter={material.artikelnummer ? `Art.-Nr. ${material.artikelnummer}` : undefined}
            menue={
        kannLoeschen ? (
          <AktionsMenue
            label="Weitere Aktionen"
            touch
            eintraege={[
              {
                label: "Material löschen",
                icon: Trash2,
                destruktiv: true,
                disabled: deleteMutation.isPending,
                onClick: async () => {
                  if (await bestaetigen({ titel: "Material löschen?", text: "Es wandert in den Papierkorb.", bestaetigenLabel: "Löschen" })) {
                    deleteMutation.mutate();
                  }
                },
              },
            ]}
          />
        ) : undefined
            }
          />
          {material.bestaende.length > 0 && (
            <Karte titel="Lagerbestand">
              <div className="divide-y divide-sep text-fliess">
                {material.bestaende.map((b) => (
                  <div key={b.lager_id} className="flex items-center justify-between py-2 text-label">
                    <span>{b.lager_bezeichnung}</span>
                    <span className="tabular-nums">
                      {b.menge} {material.einheit}
                    </span>
                  </div>
                ))}
              </div>
            </Karte>
          )}
        </>
      )}

      <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-3">
        <EckdatenKachel
          icon={Boxes}
          label="Gesamtbestand"
          wert={`${material.bestand_gesamt} ${material.einheit}`}
          zweiteZeile={`Mindestbestand ${material.mindestbestand} ${material.einheit}`}
        />
        <EckdatenKachel icon={Euro} label="Einzelpreis" wert={material.einzelpreis ? `${material.einzelpreis} €` : "–"} zweiteZeile={material.einzelpreis ? `je ${material.einheit}` : "nicht hinterlegt"} />
        <EckdatenKachel icon={Warehouse} label="Lager" wert={String(material.bestaende.length)} zweiteZeile="mit Bestand" />
      </div>

      <div className="space-y-3 card-ap p-4">
        <h2 className="text-fliess font-semibold text-label2">Stammdaten</h2>
        <div>
          <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer text-label2">Bezeichnung</label>
          <input id={`${uid}-0`}
            value={form.bezeichnung}
            onChange={(e) => setForm({ ...form, bezeichnung: e.target.value })}
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${uid}-1`} className="mb-1 block text-sekundaer text-label2">Einheit</label>
            <input id={`${uid}-1`}
              value={form.einheit}
              onChange={(e) => setForm({ ...form, einheit: e.target.value })}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-2`} className="mb-1 block text-meta text-label2">Mindestbestand</label>
            <input id={`${uid}-2`}
              type="number"
              step="0.01"
              value={form.mindestbestand}
              onChange={(e) => setForm({ ...form, mindestbestand: e.target.value })}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-3`} className="mb-1 block text-meta text-label2">Artikelnummer</label>
            <input id={`${uid}-3`}
              value={form.artikelnummer}
              onChange={(e) => setForm({ ...form, artikelnummer: e.target.value })}
              placeholder="z.B. 5SY4116-7"
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-4`} className="mb-1 block text-sekundaer text-label2">
              Einkaufspreis (EUR, Richtwert)
            </label>
            <input id={`${uid}-4`}
              type="number"
              step="0.01"
              value={form.einzelpreis}
              onChange={(e) => setForm({ ...form, einzelpreis: e.target.value })}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div className="col-span-2">
            <label htmlFor={`${uid}-5`} className="mb-1 block text-sekundaer text-label2">Lieferant</label>
            <Select id={`${uid}-5`}
              value={form.lieferant_id}
              onChange={(e) => setForm({ ...form, lieferant_id: e.target.value })}
            >
              <option value="">Kein Lieferant hinterlegt</option>
              {(lieferanten ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="col-span-2">
            <label htmlFor={`${uid}-6`} className="mb-1 block text-sekundaer text-label2">
              Bestell-Link (Lieferanten-/Produktseite)
            </label>
            <input id={`${uid}-6`}
              type="url"
              value={form.bestell_url}
              onChange={(e) => setForm({ ...form, bestell_url: e.target.value })}
              placeholder="https://…"
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            {material.bestell_url && (
              <a
                href={material.bestell_url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-block text-sekundaer text-tint underline "
              >
                Zum Bestell-Link →
              </a>
            )}
          </div>
        </div>
        <button
          disabled={!form.bezeichnung.trim() || speichernMutation.isPending}
          onClick={() => speichernMutation.mutate()}
          className="btn-touch w-full rounded-md btn-ap-primary px-4 py-2 text-sekundaer font-medium disabled:opacity-50"
        >
          Speichern
        </button>
        {speichernMutation.isSuccess && (
          <p className="text-center text-sekundaer text-st-erledigt ">Gespeichert.</p>
        )}
      </div>

      <div className="space-y-2 card-ap p-4">
        <h2 className="text-fliess font-semibold text-label2">Tags</h2>
        <div className="flex flex-wrap gap-1.5">
          {zugewieseneTags.length === 0 && (
            <p className="text-sekundaer text-label2">Noch keine Tags zugewiesen.</p>
          )}
          {zugewieseneTags.map((t) => (
            <span
              key={t.id}
              className="flex items-center gap-1 border rounded-[var(--radius-ap-pill)] border-sep px-2 py-1 text-sekundaer font-medium text-label"
            >
              #{t.label}
              <button
                onClick={() => tagEntfernenMutation.mutate(t.id)}
                className="btn-touch text-label2 hover:text-st-fehlt dark:hover:text-st-fehlt"
                aria-label={`Tag ${t.label} entfernen`}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            list="material-tag-vorschlaege"
            value={neuerTag}
            onChange={(e) => setNeuerTag(e.target.value)}
            placeholder="Tag hinzufügen…"
            className="flex-1 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
          <datalist id="material-tag-vorschlaege">
            {verfuegbareTags.map((t) => (
              <option key={t.id} value={t.label} />
            ))}
          </datalist>
          <button
            disabled={!neuerTag.trim() || tagHinzufuegenMutation.isPending}
            onClick={() => tagHinzufuegenMutation.mutate()}
            className="btn-touch shrink-0 rounded-md bg-fill px-3 py-1.5 text-sekundaer font-medium text-label disabled:opacity-50 "
          >
            + Hinzufügen
          </button>
        </div>
      </div>
    </div>
  );
}
