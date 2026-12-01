import { useMutation, useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import { useId, useState } from "react";

import { ApiError } from "../api/client";
import { kundenApi, rechnungenApi } from "../api/endpoints";
import { SegmentedControl } from "./apple/SegmentedControl";
import { SearchableSelect } from "./SearchableSelect";

type Modus = "pauschal" | "einzelposten";

/** Gemeinsame Rechnung-Anlage fuer Mobile (RechnungenPage) und Desktop
 * (OfficeRechnungenPage) -- ersetzt die vormalige Schnellanlage in der
 * inzwischen aufgeteilten GeschaeftPage, die immer einen Gesamtbetrag
 * verlangte. "Einzelposten" legt die Rechnung leer an (wie beim Angebot
 * schon laenger ueblich) und der Aufrufer navigiert danach zur Detailseite,
 * wo Positionen erfasst werden -- "Pauschalbetrag" bleibt fuer die schnelle
 * Ein-Zeilen-Rechnung erhalten. */
export function NeueRechnungForm({
  onAbbrechen,
  onErfolg,
}: {
  onAbbrechen: () => void;
  onErfolg: (rechnungId: string) => void;
}) {
  const uid = useId();
  const [modus, setModus] = useState<Modus>("einzelposten");
  const [kundeId, setKundeId] = useState("");
  const [betragNetto, setBetragNetto] = useState("");
  const [leistungsdatum, setLeistungsdatum] = useState("");

  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list() });

  const erstellen = useMutation({
    mutationFn: () =>
      rechnungenApi.create({
        kunde_id: kundeId,
        betrag_netto: modus === "pauschal" ? betragNetto : undefined,
        leistungsdatum: leistungsdatum || undefined,
      }),
    onSuccess: (rechnung) => {
      onErfolg(rechnung.id);
    },
  });

  return (
    <div className="space-y-3 p-4">
      <SegmentedControl
        ariaLabel="Art der Rechnung"
        volleBreite
        optionen={[
          { wert: "pauschal", label: "Pauschalbetrag" },
          { wert: "einzelposten", label: "Einzelposten" },
        ]}
        wert={modus}
        onChange={setModus}
      />

      <div>
        <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label2">Kunde</label>
        <SearchableSelect id={`${uid}-0`}
          value={kundeId}
          onChange={setKundeId}
          placeholder="Kunde wählen…"
          options={(kunden ?? []).map((k) => ({ value: k.id, label: `${k.name} (${k.kundennummer})` }))}
        />
      </div>

      {modus === "pauschal" ? (
        <>
          <div>
            <label htmlFor={`${uid}-1`} className="mb-1 block text-sekundaer font-medium text-label2">
              Betrag netto (EUR)
            </label>
            <input id={`${uid}-1`}
              type="number"
              step="0.01"
              min="0"
              value={betragNetto}
              onChange={(e) => setBetragNetto(e.target.value)}
              className="field-ap"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-2`} className="mb-1 block text-meta font-medium text-label2">
              Leistungsdatum (optional)
            </label>
            <input id={`${uid}-2`}
              type="date"
              value={leistungsdatum}
              onChange={(e) => setLeistungsdatum(e.target.value)}
              className="field-ap"
            />
            <p className="mt-1 text-meta text-label2">
              Nur nötig, wenn abweichend vom Rechnungsdatum.
            </p>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-start gap-2 rounded-[var(--radius-ap-input)] bg-fill p-3">
            <ListChecks size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-label2" />
            <p className="text-sekundaer text-label">
              Nach dem Anlegen fügst du Vorgänge oder einzelne Positionen hinzu.
            </p>
          </div>
        </>
      )}

      {erstellen.isError && (
        <p className="text-sekundaer text-st-fehlt">
          {erstellen.error instanceof ApiError ? erstellen.error.message : "Rechnung konnte nicht angelegt werden"}
        </p>
      )}

      <div className="flex items-center gap-2">
        <button
          disabled={!kundeId || (modus === "pauschal" && !betragNetto) || erstellen.isPending}
          onClick={() => erstellen.mutate()}
          className="btn-touch btn-ap-primary flex-1 px-4 text-sekundaer disabled:opacity-50"
        >
          Rechnung anlegen
        </button>
        <button onClick={onAbbrechen} className="btn-ap btn-touch px-3 text-sekundaer">
          Abbrechen
        </button>
      </div>
    </div>
  );
}
