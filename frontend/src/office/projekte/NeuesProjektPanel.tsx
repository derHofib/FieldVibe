import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";

import { kundenApi, projekteApi, projektVorlagenApi, usersApi } from "../../api/endpoints";
import { SearchableSelect } from "../../components/SearchableSelect";
import { SeitenPanel } from "../../components/SeitenPanel";
import { useAuth } from "../../context/AuthContext";
import type { Projekt, ProjektVorlage } from "../../types";
import { heuteIso } from "../../utils/format";
import { vorlageBeschreibung, vorlageVorschau, wochenText } from "./neuesProjektLogik";

const LABEL = "mb-1.5 block text-fliess font-medium text-label";
const PFLICHT = <span aria-hidden="true" className="text-st-fehlt"> *</span>;

function VorlageKarte({
  name,
  gruppe,
  titel,
  rechts,
  text,
  gewaehlt,
  onWaehle,
}: {
  name: string;
  gruppe: string;
  titel: string;
  rechts?: string;
  text: string;
  gewaehlt: boolean;
  onWaehle: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-[var(--radius-ap-card)] border px-4 py-3 ${
        gewaehlt ? "border-label bg-card outline-1 outline-label" : "border-sep bg-card hover:bg-fill"
      }`}
    >
      <input type="radio" name={gruppe} value={name} checked={gewaehlt} onChange={onWaehle} className="mt-1 h-4 w-4 shrink-0 accent-[var(--tint-solid)]" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-semibold text-label">{titel}</span>
          {rechts && <span className="shrink-0 text-sekundaer text-label2">{rechts}</span>}
        </span>
        {text && <span className="block text-sekundaer text-label2">{text}</span>}
      </span>
    </label>
  );
}

function Vorschau({ vorlageId, start, ende }: { vorlageId: string; start: string; ende: string }) {
  const { data } = useQuery({ queryKey: ["projekt-vorlagen", vorlageId], queryFn: () => projektVorlagenApi.get(vorlageId) });
  const v = data ? vorlageVorschau(data, start, ende || null) : null;
  if (!data) return <p className="text-sekundaer text-label2">Vorschau lädt…</p>;
  if (!v) return <p className="text-sekundaer text-label2">Die Vorlage hat keinen Zeitplan.</p>;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-fliess">
        <span className="font-medium text-label">Zeitplan aus der Vorlage</span>
        <span className="text-sekundaer text-label2">{ende ? "auf deinen Zeitraum gelegt" : `ab ${start.split("-").reverse().join(".")}`}</span>
      </div>
      <div className="card-ap px-4 py-3">
        <div className="relative ml-[130px] h-5 text-meta text-label2" aria-hidden="true">
          {v.monate.map((m) => (
            <span key={`${m.label}-${m.links}`} className="absolute" style={{ left: `${m.links}%` }}>
              {m.label}
            </span>
          ))}
        </div>
        <ul className="space-y-1.5">
          {v.balken.map((b) => (
            <li key={b.titel} className="flex items-center gap-2 text-fliess">
              <span className="w-[122px] shrink-0 truncate text-label">{b.titel}</span>
              <span className="relative h-3 flex-1">
                <span
                  aria-hidden="true"
                  className={`absolute top-0 h-3 ${b.meilenstein ? "w-3 rotate-45" : "rounded-[9px]"} ${b.farbe}`}
                  style={b.meilenstein ? { left: `${b.links}%` } : { left: `${b.links}%`, width: `${b.breite}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      </div>
      {v.ueberEnde && (
        <p role="status" className="mt-1.5 text-sekundaer text-st-arbeit">
          Der Zeitplan der Vorlage reicht bis {v.endeVorlage.split("-").reverse().join(".")}, also über das geplante Ende hinaus.
        </p>
      )}
    </div>
  );
}

/** "Neues Projekt" (Konzept 6.2): Name, Kunde, Leitung, Zeitraum und Vorlage; Pflicht sind nur Name und Kunde.
 * Die Vorlage bringt Zeitplan, Boards und Ordner mit, sonst gibt es die Standard-Ausstattung. */
export function NeuesProjektPanel({ onClose, onAngelegt }: { onClose: () => void; onAngelegt: (p: Projekt) => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const darfKunden = hatRecht("kunden", "sehen");
  const darfAuftrag = hatRecht("vorgaenge", "erstellen");
  const [name, setName] = useState("");
  const [kundeId, setKundeId] = useState("");
  const [leiter, setLeiter] = useState("");
  const [start, setStart] = useState("");
  const [ende, setEnde] = useState("");
  const [vorlageId, setVorlageId] = useState("");
  const [ersterAuftrag, setErsterAuftrag] = useState(darfAuftrag);

  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list(), enabled: darfKunden });
  const { data: users } = useQuery({ queryKey: ["users", "auswahl"], queryFn: () => usersApi.auswahl() });
  const { data: vorlagen } = useQuery({ queryKey: ["projekt-vorlagen"], queryFn: () => projektVorlagenApi.list() });

  const anlegen = useMutation({
    mutationFn: () =>
      projekteApi.create({
        name: name.trim(),
        kunde_id: kundeId || null,
        projektleiter_id: leiter || null,
        start_am: start || null,
        ende_am: ende || null,
        vorlage_id: vorlageId || null,
        erster_auftrag: darfAuftrag && ersterAuftrag,
      }),
    onSuccess: (projekt) => {
      void queryClient.invalidateQueries({ queryKey: ["projekte"] });
      onAngelegt(projekt);
    },
  });
  // Ref statt isPending: zwei schnelle Klicks feuern beide, bevor React neu gerendert hat und `disabled` greift.
  const laeuft = useRef(false);
  const zeitraumFalsch = !!start && !!ende && ende < start;
  const bereit = !!name.trim() && (!darfKunden || !!kundeId) && !zeitraumFalsch;
  const absenden = () => {
    if (!bereit || laeuft.current) return;
    laeuft.current = true;
    anlegen.mutate(undefined, { onSettled: () => (laeuft.current = false) });
  };
  const formId = `${uid}-form`;
  const gruppe = `${uid}-vorlage`;

  return (
    <SeitenPanel
      title="Neues Projekt"
      onClose={onClose}
      breit
      fuss={
        <div className="flex items-center gap-2">
          <span className="mr-auto text-sekundaer text-label2">Alles lässt sich später ändern.</span>
          <button type="button" onClick={onClose} className="btn-ap">
            Abbrechen
          </button>
          <button type="submit" form={formId} disabled={!bereit || anlegen.isPending} className="btn-ap-primary">
            Projekt anlegen
          </button>
        </div>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          absenden();
        }}
      >
        <div>
          <label htmlFor={`${uid}-name`} className={LABEL}>
            Name{PFLICHT}
          </label>
          <input id={`${uid}-name`} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Sanierung Elektro Wohnanlage" className="field-ap" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {darfKunden && (
            <div>
              <label htmlFor={`${uid}-kunde`} className={LABEL}>
                Kunde{PFLICHT}
              </label>
              <SearchableSelect
                id={`${uid}-kunde`}
                value={kundeId}
                onChange={setKundeId}
                placeholder="Kunde wählen"
                options={(kunden ?? []).map((k) => ({ value: k.id, label: k.name }))}
              />
            </div>
          )}
          <div>
            <label htmlFor={`${uid}-leiter`} className={LABEL}>
              Projektleitung
            </label>
            <SearchableSelect
              id={`${uid}-leiter`}
              value={leiter}
              onChange={setLeiter}
              placeholder="Nicht festgelegt"
              options={(users ?? []).map((u) => ({ value: u.id, label: u.name }))}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-start`} className={LABEL}>
              Start
            </label>
            <input id={`${uid}-start`} type="date" value={start} onChange={(e) => setStart(e.target.value)} className="field-ap" />
          </div>
          <div>
            <label htmlFor={`${uid}-ende`} className={LABEL}>
              Ende (geplant)
            </label>
            <input id={`${uid}-ende`} type="date" value={ende} onChange={(e) => setEnde(e.target.value)} className="field-ap" />
          </div>
        </div>
        {zeitraumFalsch && (
          <p role="alert" className="-mt-2 text-sekundaer text-st-fehlt">
            Das Ende liegt vor dem Start.
          </p>
        )}

        <fieldset>
          <legend className={LABEL}>Vorlage</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {(vorlagen ?? []).map((v: ProjektVorlage, i) => (
              <div key={v.id} className={i === 0 ? "col-span-2" : ""}>
                <VorlageKarte
                  name={v.id}
                  gruppe={gruppe}
                  titel={v.name}
                  rechts={v.dauer_tage ? wochenText(v.dauer_tage) : undefined}
                  text={vorlageBeschreibung(v)}
                  gewaehlt={vorlageId === v.id}
                  onWaehle={() => setVorlageId(v.id)}
                />
              </div>
            ))}
            <div className={(vorlagen?.length ?? 0) % 2 === 0 && (vorlagen?.length ?? 0) > 0 ? "" : "col-span-2"}>
              <VorlageKarte
                name=""
                gruppe={gruppe}
                titel="Leeres Projekt"
                text="ohne Zeitplan, mit Board „Aufgaben“"
                gewaehlt={vorlageId === ""}
                onWaehle={() => setVorlageId("")}
              />
            </div>
          </div>
          {vorlagen && vorlagen.length === 0 && (
            <p className="mt-1.5 text-sekundaer text-label2">Noch keine Vorlage: Aus einem bestehenden Projekt lässt sich eine im Plan speichern.</p>
          )}
        </fieldset>

        {vorlageId && <Vorschau vorlageId={vorlageId} start={start || heuteIso()} ende={ende} />}

        {darfAuftrag && (
          <label className="flex items-center gap-2 text-fliess text-label">
            <input type="checkbox" checked={ersterAuftrag} onChange={(e) => setErsterAuftrag(e.target.checked)} className="h-4 w-4 accent-[var(--tint-solid)]" />
            Ersten Auftrag gleich mit anlegen
            <span className="text-sekundaer text-label2">Angebot folgt im nächsten Schritt</span>
          </label>
        )}
        {anlegen.isError && (
          <p role="alert" className="text-sekundaer text-st-fehlt">
            Das Projekt konnte nicht angelegt werden.
          </p>
        )}
      </form>
    </SeitenPanel>
  );
}
