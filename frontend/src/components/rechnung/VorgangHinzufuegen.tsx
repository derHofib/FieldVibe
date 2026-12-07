import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";

import { ApiError } from "../../api/client";
import { rechnungenApi } from "../../api/endpoints";
import type { RechnungPositionQuelle, RechnungPositionVorschlag } from "../../types";
import { formatStunden } from "../../utils/rechnungAbrechnung";
import { Sheet } from "../apple/Sheet";
import { useBestaetigung } from "../ConfirmDialog";

const GRUPPEN: { titel: string; quellen: RechnungPositionQuelle[] }[] = [
  { titel: "Arbeitszeit", quellen: ["zeit"] },
  { titel: "Leistungen", quellen: ["leistung"] },
  { titel: "Fahrt", quellen: ["fahrzeit", "fahrtkosten"] },
  { titel: "Material", quellen: ["material"] },
];

function materialText(n: number): string {
  return `${n} ${n === 1 ? "Material" : "Materialien"}`;
}

/** Zweistufiger Dialog (Sheet: mobil von unten, Desktop zentriert): erst
 * Vorgang des Rechnungs-Kunden waehlen, dann die abrechenbaren Posten
 * einzeln abhaken. Die Auswahl wird gesammelt ueber vorgangUebernehmen
 * angelegt. */
export function VorgangHinzufuegen({
  rechnungId,
  kundeId,
  offen,
  onClose,
  vorgangVorwahl,
}: {
  rechnungId: string;
  kundeId: string;
  offen: boolean;
  onClose: () => void;
  /** Springt beim Öffnen direkt zur Postenauswahl dieses Einsatzes (Beleg-Editor, „Übernehmen“). */
  vorgangVorwahl?: string | null;
}) {
  const uid = useId();
  const frageBestaetigen = useBestaetigung();
  const queryClient = useQueryClient();
  const [vorgangId, setVorgangId] = useState<string | null>(null);
  const [abgewaehlt, setAbgewaehlt] = useState<Set<number>>(new Set());
  const [stundensatz, setStundensatz] = useState("");

  useEffect(() => {
    if (offen && vorgangVorwahl) setVorgangId(vorgangVorwahl);
  }, [offen, vorgangVorwahl]);

  const { data: vorgaenge, isLoading: vorgaengeLaden } = useQuery({
    queryKey: ["rechnungen", "abrechenbare-vorgaenge", kundeId],
    queryFn: () => rechnungenApi.abrechenbareVorgaenge(kundeId),
    enabled: offen,
  });

  const { data: vorschlaege, isLoading: vorschlaegeLaden } = useQuery({
    queryKey: ["rechnung", rechnungId, "vorgang-vorschlaege", vorgangId],
    queryFn: () => rechnungenApi.vorgangVorschlaege(rechnungId, vorgangId!),
    enabled: offen && !!vorgangId,
  });

  const schliessen = () => {
    setVorgangId(null);
    setAbgewaehlt(new Set());
    setStundensatz("");
    uebernehmen.reset();
    onClose();
  };

  const liste: RechnungPositionVorschlag[] = vorschlaege ?? [];
  const gewaehlt = liste.filter((_, i) => !abgewaehlt.has(i));
  const zeitGewaehlt = gewaehlt.some((v) => v.quelle === "zeit");

  const uebernehmen = useMutation({
    meta: { erfolg: "Übernommen" },
    mutationFn: () =>
      rechnungenApi.vorgangUebernehmen(rechnungId, {
        vorgang_id: vorgangId!,
        stundensatz: zeitGewaehlt && Number(stundensatz) > 0 ? stundensatz : "0",
        auswahl: gewaehlt.map((v) => ({
          quelle: v.quelle,
          lv_position_id: v.lv_position_id ?? null,
          material_id: v.material_id ?? null,
        })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rechnung", rechnungId] });
      queryClient.invalidateQueries({ queryKey: ["rechnungen", "abrechenbare-vorgaenge"] });
      schliessen();
    },
  });

  const bestaetigen = async () => {
    if (
      zeitGewaehlt &&
      !(Number(stundensatz) > 0) &&
      !(await frageBestaetigen({ titel: "Kein Stundensatz eingetragen. Mit 0 € übernehmen?", text: "Du kannst ihn später in der Rechnung eintragen.", bestaetigenLabel: "Mit 0 € übernehmen", destruktiv: false }))
    ) {
      return;
    }
    uebernehmen.mutate();
  };

  const toggle = (i: number) =>
    setAbgewaehlt((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  const zurueck = () => {
    setVorgangId(null);
    setAbgewaehlt(new Set());
    setStundensatz("");
    uebernehmen.reset();
  };

  return (
    <Sheet
      offen={offen}
      onClose={schliessen}
      titel={vorgangId ? "Posten wählen" : "Einsatz hinzufügen"}
      links={
        <button onClick={vorgangId ? zurueck : schliessen} className="btn-touch text-zeile text-tint-text">
          {vorgangId ? "Zurück" : "Abbrechen"}
        </button>
      }
    >
      <div className="space-y-3 p-4">
        {!vorgangId && (
          <>
            {vorgaengeLaden && <p className="text-sekundaer text-label2">Lädt…</p>}
            {vorgaenge && vorgaenge.length === 0 && (
              <p className="text-sekundaer text-label2">Keine abrechenbaren Einsätze für diesen Kunden.</p>
            )}
            <div className="space-y-1.5">
              {(vorgaenge ?? []).map((v) => (
                <button
                  key={v.vorgang_id}
                  onClick={() => setVorgangId(v.vorgang_id)}
                  className="btn-touch block w-full rounded-md bg-fill p-2 text-left text-sekundaer"
                >
                  <span className="block truncate text-label">
                    {v.vorgangsnummer} · {v.titel}
                  </span>
                  <span className="block text-sekundaer text-label2">
                    {formatStunden(Number(v.stunden_ohne_svs) + Number(v.stunden_mit_svs))} ·{" "}
                    {materialText(v.material_offen)}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {vorgangId && (
          <>
            {vorschlaegeLaden && <p className="text-sekundaer text-label2">Lädt…</p>}
            {vorschlaege && liste.length === 0 && (
              <p className="text-sekundaer text-label2">Keine abrechenbaren Posten.</p>
            )}
            {GRUPPEN.map((g) => {
              const zeilen = liste
                .map((v, i) => ({ v, i }))
                .filter(({ v }) => g.quellen.includes(v.quelle));
              if (zeilen.length === 0) return null;
              return (
                <div key={g.titel}>
                  <p className="mb-1 text-sekundaer font-semibold text-label2">{g.titel}</p>
                  <div className="space-y-1.5">
                    {zeilen.map(({ v, i }) => (
                      <label key={i} className="flex items-start gap-2 rounded-md bg-fill p-2 text-fliess">
                        <input
                          type="checkbox"
                          checked={!abgewaehlt.has(i)}
                          onChange={() => toggle(i)}
                          className="mt-1 h-3.5 w-3.5"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-label">{v.beschreibung}</span>
                          <span className="block text-sekundaer text-label2">
                            {v.menge} {v.einheit} × {v.einzelpreis} €
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}

            {zeitGewaehlt && (
              <div>
                <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label2">Stundensatz (€/Std)</label>
                <input id={`${uid}-0`}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0,00"
                  value={stundensatz}
                  onChange={(e) => setStundensatz(e.target.value)}
                  className="field-ap"
                />
              </div>
            )}

            {uebernehmen.isError && (
              <p className="text-sekundaer text-st-fehlt">
                {uebernehmen.error instanceof ApiError ? uebernehmen.error.message : "Übernahme fehlgeschlagen"}
              </p>
            )}

            <button
              disabled={gewaehlt.length === 0 || uebernehmen.isPending}
              onClick={bestaetigen}
              className="btn-touch btn-ap btn-ap-primary w-full px-4 py-2 text-sekundaer font-medium disabled:opacity-50"
            >
              Übernehmen
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
