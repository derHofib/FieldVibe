import { useMutation, useQuery } from "@tanstack/react-query";
import { heuteIso } from "../../utils/format";
import { type FormEvent, useId, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { anlagenApi, dauerauftraegeApi, kundenApi } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import type { DauerauftragModus, Leistungstyp, VorgangAbrechnungsart } from "../../types";
import { Select } from "../../components/apple/Select";
import { DetailKopf } from "../../office/DetailKopf";
import { istOfficeHost } from "../../office/hostname";

const LEISTUNGSTYPEN: { value: Leistungstyp; label: string }[] = [
  { value: "wartung", label: "Wartung" },
  { value: "pruefung", label: "Prüfung" },
  { value: "stoerung", label: "Störung" },
  { value: "installation", label: "Installation" },
  { value: "beratung", label: "Beratung" },
  { value: "planung", label: "Planung" },
];

const ABRECHNUNGSARTEN: { value: VorgangAbrechnungsart; label: string }[] = [
  { value: "wartungsvertrag", label: "Wartungsvertrag" },
  { value: "aufwand", label: "Nach Aufwand" },
  { value: "pauschale", label: "Pauschale" },
  { value: "festpreis", label: "Festpreis" },
  { value: "gewaehrleistung", label: "Gewährleistung" },
];

export function DauerauftragNeuPage() {
  const uid = useId();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const vorausgewaehlterKundeId = searchParams.get("kunde_id") ?? "";

  const [kundeId, setKundeId] = useState(vorausgewaehlterKundeId);
  const [anlageIds, setAnlageIds] = useState<string[]>([]);
  const [titel, setTitel] = useState("");
  const [beschreibung, setBeschreibung] = useState("");
  const [leistungstyp, setLeistungstyp] = useState<Leistungstyp>("wartung");
  const [abrechnungsart, setAbrechnungsart] = useState<VorgangAbrechnungsart>("wartungsvertrag");
  const [intervallTage, setIntervallTage] = useState("7");
  const [naechsteFaelligkeit, setNaechsteFaelligkeit] = useState(
    heuteIso()
  );
  const [modus, setModus] = useState<DauerauftragModus>("rollierend");
  const [toleranzFrueh, setToleranzFrueh] = useState("");
  const [toleranzSpaet, setToleranzSpaet] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list() });
  const { data: anlagenListe } = useQuery({
    queryKey: ["anlagen", kundeId],
    queryFn: () => anlagenApi.list(kundeId),
    enabled: !!kundeId,
  });

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      dauerauftraegeApi.create({
        kunde_id: kundeId,
        anlage_ids: anlageIds.length > 0 ? anlageIds : undefined,
        titel,
        beschreibung: beschreibung || undefined,
        abrechnungsart,
        leistungstyp,
        intervall_tage: Number(intervallTage),
        naechste_faelligkeit_am: naechsteFaelligkeit,
        modus,
        toleranz_frueh_tage: toleranzFrueh ? Number(toleranzFrueh) : undefined,
        toleranz_spaet_tage: toleranzSpaet ? Number(toleranzSpaet) : undefined,
      }),
    onSuccess: (dauerauftrag) => navigate(`/dauerauftraege/${dauerauftrag.id}`),
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "Verbindung fehlgeschlagen — bitte erneut versuchen."),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!kundeId) {
      setError("Bitte einen Kunden auswählen");
      return;
    }
    if (!titel.trim()) {
      setError("Bitte einen Titel eingeben");
      return;
    }
    if (Number(intervallTage) < 1) {
      setError("Intervall muss mindestens 1 Tag sein");
      return;
    }
    createMutation.mutate();
  }

  const office = istOfficeHost();

  return (
    <div className="max-w-3xl space-y-4">
      {office ? (
        <DetailKopf
          zurueckLabel="Daueraufträge"
          zurueckZiel="/dauerauftraege"
          titel="Neuer Dauer-Auftrag"
          meta="Erzeugt automatisch einen neuen Vorgang, sobald das eingestellte Intervall ab dem Abschluss des jeweils letzten erzeugten Vorgangs erreicht ist."
        />
      ) : (
        <>
          <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
            ← Zurück
          </button>
          <h1 className="text-titel-mobil font-bold text-label">Neuer Dauer-Auftrag</h1>
          <p className="text-sekundaer text-label2">
            Erzeugt automatisch einen neuen Vorgang, sobald das eingestellte Intervall ab dem Abschluss
            des jeweils letzten erzeugten Vorgangs erreicht ist.
          </p>
        </>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-3 card-ap p-4"
      >
        <div>
          <label htmlFor={`${uid}-0`} className="mb-1 block text-fliess font-medium text-label">Kunde</label>
          <Select id={`${uid}-0`}
            value={kundeId}
            onChange={(e) => {
              setKundeId(e.target.value);
              setAnlageIds([]);
            }}
          >
            <option value="">Bitte wählen…</option>
            {kunden?.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name} ({k.kundennummer})
              </option>
            ))}
          </Select>
        </div>

        {kundeId && (
          <div>
            <label className="mb-1 block text-fliess font-medium text-label">
              Anlagen (optional, mehrfach möglich)
            </label>
            <p className="mb-1 text-sekundaer text-label2">
              Keine Anlage ausgewählt: der Dauer-Auftrag gilt direkt für den Kunden. Mehrere Anlagen
              ausgewählt: ein Bündel, das für jede Anlage einen eigenen, unabhängig laufenden Zyklus
              anlegt – statt einen Dauer-Auftrag je Anlage anlegen zu müssen.
            </p>
            {!anlagenListe || anlagenListe.length === 0 ? (
              <p className="text-sekundaer text-label2">Keine Anlagen für diesen Kunden vorhanden.</p>
            ) : (
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-sep p-2 ">
                {anlagenListe.map((a) => (
                  <label
                    key={a.id}
                    className="flex items-center gap-2 py-1 text-fliess text-label"
                  >
                    <input
                      type="checkbox"
                      checked={anlageIds.includes(a.id)}
                      onChange={(e) =>
                        setAnlageIds((prev) =>
                          e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id)
                        )
                      }
                    />
                    {a.bezeichnung}
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <label htmlFor={`${uid}-1`} className="mb-1 block text-fliess font-medium text-label">Titel</label>
          <input id={`${uid}-1`}
            required
            value={titel}
            onChange={(e) => setTitel(e.target.value)}
            placeholder="z.B. Monatliche Wartung Lüftungsanlage"
            className="btn-touch w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-3 py-2 text-label"
          />
        </div>

        <div>
          <label htmlFor={`${uid}-2`} className="mb-1 block text-fliess font-medium text-label">Beschreibung</label>
          <textarea id={`${uid}-2`}
            value={beschreibung}
            onChange={(e) => setBeschreibung(e.target.value)}
            rows={3}
            className="w-full resize-none border rounded-[var(--radius-ap-input)] border-sep bg-transparent p-2 text-label"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-3`} className="mb-1 block text-fliess font-medium text-label">Leistungstyp</label>
            <Select id={`${uid}-3`}
              value={leistungstyp}
              onChange={(e) => setLeistungstyp(e.target.value as Leistungstyp)}
            >
              {LEISTUNGSTYPEN.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor={`${uid}-4`} className="mb-1 block text-fliess font-medium text-label">Abrechnungsart</label>
            <Select id={`${uid}-4`}
              value={abrechnungsart}
              onChange={(e) => setAbrechnungsart(e.target.value as VorgangAbrechnungsart)}
            >
              {ABRECHNUNGSARTEN.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-5`} className="mb-1 block text-fliess font-medium text-label">
              Intervall (Tage)
            </label>
            <input id={`${uid}-5`}
              type="number"
              min={1}
              required
              value={intervallTage}
              onChange={(e) => setIntervallTage(e.target.value)}
              className="btn-touch w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-3 py-2 text-label"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-6`} className="mb-1 block text-fliess font-medium text-label">
              Erste Fälligkeit
            </label>
            <input id={`${uid}-6`}
              type="date"
              required
              value={naechsteFaelligkeit}
              onChange={(e) => setNaechsteFaelligkeit(e.target.value)}
              className="btn-touch w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-3 py-2 text-label"
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${uid}-7`} className="mb-1 block text-fliess font-medium text-label">
            Wann wird die nächste Fälligkeit berechnet?
          </label>
          <Select id={`${uid}-7`}
            value={modus}
            onChange={(e) => setModus(e.target.value as DauerauftragModus)}
          >
            <option value="rollierend">
              Rollierend – ab dem tatsächlichen Abschlussdatum (empfohlen)
            </option>
            <option value="fest">Fest – ab dem ursprünglich geplanten Termin</option>
          </Select>
          <p className="mt-1 text-sekundaer text-label2">
            {modus === "rollierend"
              ? "Wird ein Vorgang früher oder später abgeschlossen, verschiebt sich die nächste Fälligkeit entsprechend mit."
              : "Der Kalenderrhythmus bleibt fest, unabhängig davon, wann tatsächlich abgeschlossen wird."}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-8`} className="mb-1 block text-fliess font-medium text-label">
              Toleranz zu früh (Tage)
            </label>
            <input id={`${uid}-8`}
              type="number"
              min={0}
              value={toleranzFrueh}
              onChange={(e) => setToleranzFrueh(e.target.value)}
              placeholder="kein Limit"
              className="btn-touch w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-3 py-2 text-label"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-9`} className="mb-1 block text-fliess font-medium text-label">
              Toleranz zu spät (Tage)
            </label>
            <input id={`${uid}-9`}
              type="number"
              min={0}
              value={toleranzSpaet}
              onChange={(e) => setToleranzSpaet(e.target.value)}
              placeholder="kein Limit"
              className="btn-touch w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-3 py-2 text-label"
            />
          </div>
        </div>
        <p className="-mt-2 text-sekundaer text-label2">
          Wird außerhalb dieser Toleranz abgeschlossen, entsteht dazu nur ein Hinweis im
          Vorgangs-Chat – der Abschluss selbst wird nie blockiert.
        </p>

        {error && <p className="text-fliess text-st-fehlt ">{error}</p>}

        <button
          type="submit"
          disabled={createMutation.isPending}
          className={office ? "btn-ap-primary ml-auto flex w-fit disabled:opacity-50" : "btn-touch w-full rounded-md btn-ap-primary py-2 font-medium disabled:opacity-50"}
        >
          Dauer-Auftrag anlegen
        </button>
      </form>
    </div>
  );
}
