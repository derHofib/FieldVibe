import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { heuteIso } from "../../utils/format";
import { VorgangStatusPille } from "../../components/VorgangStatusPille";
import { Boxes, CalendarClock, Inbox, Repeat, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { anlagenApi, dauerauftraegeApi, kundenApi } from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { DetailSkeleton } from "../../components/Skeleton";
import { AktionsMenue } from "../../components/AktionsMenue";
import { Karte } from "../../components/apple/Karte";
import { DetailKopf } from "../../office/DetailKopf";
import { istOfficeHost } from "../../office/hostname";

export function DauerauftragDetailPage() {
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const kannVerwalten = hatRecht("dispo", "bearbeiten");

  const [editIntervall, setEditIntervall] = useState<string | null>(null);
  const [anlagenBearbeiten, setAnlagenBearbeiten] = useState(false);
  const [ausgewaehlteAnlageIds, setAusgewaehlteAnlageIds] = useState<string[]>([]);
  const [neueFaelligkeit, setNeueFaelligkeit] = useState(heuteIso());

  const { data: dauerauftrag, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["dauerauftrag", id],
    queryFn: () => dauerauftraegeApi.get(id!),
    enabled: !!id,
  });
  const { data: kunde } = useQuery({
    queryKey: ["kunde", dauerauftrag?.kunde_id],
    queryFn: () => kundenApi.get(dauerauftrag!.kunde_id),
    enabled: !!dauerauftrag,
  });
  const { data: anlagenListe } = useQuery({
    queryKey: ["anlagen", dauerauftrag?.kunde_id],
    queryFn: () => anlagenApi.list(dauerauftrag!.kunde_id),
    enabled: !!dauerauftrag,
  });
  const anlageNameById = new Map((anlagenListe ?? []).map((a) => [a.id, a.bezeichnung]));

  const toggleAktivMutation = useMutation({
    mutationFn: () => dauerauftraegeApi.update(id!, { aktiv: !dauerauftrag!.aktiv }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dauerauftrag", id] }),
  });

  const intervallMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (intervall: number) => dauerauftraegeApi.update(id!, { intervall_tage: intervall }),
    onSuccess: () => {
      setEditIntervall(null);
      queryClient.invalidateQueries({ queryKey: ["dauerauftrag", id] });
    },
  });

  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => dauerauftraegeApi.delete(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dauerauftraege"] });
      navigate("/dauerauftraege");
    },
  });

  const setAnlagenMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      dauerauftraegeApi.setAnlagen(id!, {
        anlage_ids: ausgewaehlteAnlageIds,
        naechste_faelligkeit_am: neueFaelligkeit,
      }),
    onSuccess: () => {
      setAnlagenBearbeiten(false);
      queryClient.invalidateQueries({ queryKey: ["dauerauftrag", id] });
    },
  });

  function anlagenBearbeitenStarten() {
    setAusgewaehlteAnlageIds(
      (dauerauftrag!.ziele.filter((z) => z.anlage_id !== null).map((z) => z.anlage_id) as string[])
    );
    setAnlagenBearbeiten(true);
  }

  if (ladeFehler && !dauerauftrag) return <FehlerZustand fehler={ladeFehler} was="Der Dauerauftrag" zurueck onErneut={() => void neuLaden()} className="py-6" />;
  if (isLoading || !dauerauftrag) return <DetailSkeleton />;


  const office = istOfficeHost();
  const dl = (
        <dl className={office ? "space-y-1.5 text-fliess" : "mt-3 space-y-1 text-fliess"}>
          <div className="flex items-center justify-between">
            <dt className="text-label2">Intervall</dt>
            <dd className="text-label">
              {editIntervall === null ? (
                <span className="flex items-center gap-2">
                  alle {dauerauftrag.intervall_tage} Tage
                  {kannVerwalten && (
                    <button
                      onClick={() => setEditIntervall(String(dauerauftrag.intervall_tage))}
                      className="btn-touch text-sekundaer text-tint underline "
                    >
                      ändern
                    </button>
                  )}
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    value={editIntervall}
                    onChange={(e) => setEditIntervall(e.target.value)}
                    className="w-16 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1 text-label"
                  />
                  Tage
                  <button
                    onClick={() => intervallMutation.mutate(Number(editIntervall))}
                    disabled={intervallMutation.isPending}
                    className="btn-touch rounded-md btn-ap-primary px-2 py-1 text-sekundaer disabled:opacity-50"
                  >
                    Speichern
                  </button>
                  <button
                    onClick={() => setEditIntervall(null)}
                    className="btn-touch text-sekundaer text-label2 underline "
                  >
                    Abbrechen
                  </button>
                </span>
              )}
            </dd>
          </div>
          {dauerauftrag.anzahl_ziele <= 1 && (
            <div className="flex justify-between">
              <dt className="text-label2">Nächste Fälligkeit</dt>
              <dd className="text-label">{dauerauftrag.naechste_faelligkeit_am ?? "–"}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-label2">Modus</dt>
            <dd className="text-label">
              {dauerauftrag.modus === "rollierend"
                ? "Rollierend ab Abschluss"
                : "Fest ab geplantem Termin"}
            </dd>
          </div>
          {(dauerauftrag.toleranz_frueh_tage !== null || dauerauftrag.toleranz_spaet_tage !== null) && (
            <div className="flex justify-between">
              <dt className="text-label2">Toleranz</dt>
              <dd className="text-label">
                {dauerauftrag.toleranz_frueh_tage !== null && `-${dauerauftrag.toleranz_frueh_tage} Tage`}
                {dauerauftrag.toleranz_frueh_tage !== null && dauerauftrag.toleranz_spaet_tage !== null && " / "}
                {dauerauftrag.toleranz_spaet_tage !== null && `+${dauerauftrag.toleranz_spaet_tage} Tage`}
              </dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-label2">Leistungstyp</dt>
            <dd className="text-label">{dauerauftrag.leistungstyp}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-label2">Abrechnungsart</dt>
            <dd className="text-label">{dauerauftrag.abrechnungsart}</dd>
          </div>
        </dl>

  );
  const anl = (
        <div className={office ? "" : "mt-4"}>
          {!office && (
          <div className="mb-1 flex items-center justify-between">
            <h2 className="text-fliess font-semibold text-label2">
              Anlagen im Bündel ({dauerauftrag.anzahl_ziele})
            </h2>
            {kannVerwalten && !anlagenBearbeiten && (
              <button
                onClick={anlagenBearbeitenStarten}
                className="btn-touch text-sekundaer text-tint underline "
              >
                Anlagen verwalten
              </button>
            )}
          </div>
          )}

          {!anlagenBearbeiten ? (
            <div className="space-y-1">
              {dauerauftrag.ziele.map((z) => (
                <div
                  key={z.id}
                  className="flex items-center justify-between rounded-md bg-fill px-2 py-1.5 text-fliess"
                >
                  <span className="text-label">
                    {z.anlage_id ? anlageNameById.get(z.anlage_id) ?? "Anlage" : "Ohne Anlagenbezug"}
                  </span>
                  <span className="text-sekundaer text-label2">
                    {z.offener_vorgang_id ? (
                      <button
                        onClick={() => navigate(`/vorgaenge/${z.offener_vorgang_id}`)}
                        className="text-tint underline "
                      >
                        Vorgang offen
                      </button>
                    ) : (
                      `fällig ${z.naechste_faelligkeit_am}`
                    )}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2 rounded-md border border-sep p-2 ">
              {!anlagenListe || anlagenListe.length === 0 ? (
                <p className="text-sekundaer text-label2">Keine Anlagen für diesen Kunden vorhanden.</p>
              ) : (
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {anlagenListe.map((a) => (
                    <label
                      key={a.id}
                      className="flex items-center gap-2 py-1 text-fliess text-label"
                    >
                      <input
                        type="checkbox"
                        checked={ausgewaehlteAnlageIds.includes(a.id)}
                        onChange={(e) =>
                          setAusgewaehlteAnlageIds((prev) =>
                            e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id)
                          )
                        }
                      />
                      {a.bezeichnung}
                    </label>
                  ))}
                </div>
              )}
              <div>
                <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label">
                  Fälligkeit für neu hinzugefügte Anlagen
                </label>
                <input id={`${uid}-0`}
                  type="date"
                  value={neueFaelligkeit}
                  onChange={(e) => setNeueFaelligkeit(e.target.value)}
                  className="btn-touch w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-3 py-2 text-label"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setAnlagenMutation.mutate()}
                  disabled={setAnlagenMutation.isPending}
                  className="btn-touch flex-1 rounded-md btn-ap-primary py-2 text-sekundaer font-medium disabled:opacity-50"
                >
                  Speichern
                </button>
                <button
                  onClick={() => setAnlagenBearbeiten(false)}
                  className="btn-touch flex-1 rounded-md border border-sep py-2 text-sekundaer text-label "
                >
                  Abbrechen
                </button>
              </div>
            </div>
          )}
        </div>

  );
  const akt = (
    <>
        {kannVerwalten && (
          <div className="mt-3 space-y-2">
            <button
              onClick={() => toggleAktivMutation.mutate()}
              disabled={toggleAktivMutation.isPending}
              className="btn-touch w-full rounded-md border border-sep py-2 text-sekundaer font-medium text-label disabled:opacity-50 "
            >
              {dauerauftrag.aktiv ? "Dauer-Auftrag pausieren" : "Dauer-Auftrag reaktivieren"}
            </button>
            <div className="flex justify-end">
              <AktionsMenue
                label="Weitere Aktionen"
                touch
                eintraege={[
                  {
                    label: "Dauer-Auftrag löschen",
                    icon: Trash2,
                    destruktiv: true,
                    disabled: deleteMutation.isPending,
                    onClick: async () => {
                      if (await bestaetigen({ titel: "Dauer-Auftrag löschen?", text: "Bereits erzeugte Vorgänge bleiben erhalten.", bestaetigenLabel: "Löschen" })) {
                        deleteMutation.mutate();
                      }
                    },
                  },
                ]}
              />
            </div>
          </div>
        )}
    </>
  );
  const verl = (
      <div>
        <h2 className="mb-2 text-fliess font-semibold text-label2">
          Verlauf ({dauerauftrag.vorgaenge.length} Vorgänge)
        </h2>
        {dauerauftrag.vorgaenge.length === 0 ? (
          <p className="text-sekundaer text-label2">Noch kein Vorgang erzeugt.</p>
        ) : (
          <div className="space-y-2">
            {dauerauftrag.vorgaenge.map((v) => (
              <button
                key={v.id}
                onClick={() => navigate(`/vorgaenge/${v.id}`)}
                className={`btn-touch flex w-full items-center justify-between card-ap p-3 text-left ${
                  v.status === "storniert" ? "opacity-60 grayscale" : ""
                }`}
              >
                <div>
                  <div className="text-meta text-label2">{v.vorgangsnummer}</div>
                  <div className="text-fliess font-medium text-label">{v.titel}</div>
                </div>
                <VorgangStatusPille status={v.status} />
              </button>
            ))}
          </div>
        )}
      </div>
  );

  if (office) {
    return (
      <div className="@container">
        <DetailKopf
          zurueckLabel="Daueraufträge"
          zurueckZiel="/dauerauftraege"
          titel={dauerauftrag.titel}
          meta={
            <>
              {kunde && <VerknuepfungsLink to={`/kunden/${kunde.id}`}>{kunde.name}</VerknuepfungsLink>}
              <span className="text-label3">·</span>
              <span>{dauerauftrag.aktiv ? "Aktiv" : "Pausiert"}</span>
            </>
          }
          aktionen={
            kannVerwalten && (
              <>
                <button
                  type="button"
                  onClick={() => toggleAktivMutation.mutate()}
                  disabled={toggleAktivMutation.isPending}
                  className="btn-ap disabled:opacity-50"
                >
                  {dauerauftrag.aktiv ? "Pausieren" : "Reaktivieren"}
                </button>
                <AktionsMenue
                  label="Weitere Aktionen"
                  eintraege={[
                    {
                      label: "Dauer-Auftrag löschen",
                      icon: Trash2,
                      destruktiv: true,
                      disabled: deleteMutation.isPending,
                      onClick: async () => {
                        if (await bestaetigen({ titel: "Dauer-Auftrag löschen?", text: "Bereits erzeugte Vorgänge bleiben erhalten.", bestaetigenLabel: "Löschen" })) {
                          deleteMutation.mutate();
                        }
                      },
                    },
                  ]}
                />
              </>
            )
          }
        />

        <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-4">
          <EckdatenKachel icon={Repeat} label="Intervall" wert={`alle ${dauerauftrag.intervall_tage} Tage`} zweiteZeile={dauerauftrag.modus === "fest" ? "feste Termine" : "rollierend ab Erledigung"} />
          <EckdatenKachel
            icon={CalendarClock}
            label="Nächste Fälligkeit"
            wert={dauerauftrag.naechste_faelligkeit_am ? new Date(dauerauftrag.naechste_faelligkeit_am).toLocaleDateString("de-DE") : "–"}
            zweiteZeile={dauerauftrag.aktiv ? "wird automatisch angelegt" : "pausiert"}
          />
          <EckdatenKachel icon={Boxes} label="Ziele" wert={String(dauerauftrag.anzahl_ziele)} zweiteZeile="Anlagen bzw. Objekte" />
          <EckdatenKachel icon={Inbox} label="Vorgänge" wert={String(dauerauftrag.vorgaenge.length)} zweiteZeile="bisher erzeugt" />
        </div>

        <div className="mt-3 grid gap-3 @3xl:grid-cols-2">
          <Karte titel="Einstellungen">
            {dauerauftrag.beschreibung && <p className="mb-2 text-fliess text-label">{dauerauftrag.beschreibung}</p>}
            {dl}
          </Karte>
          <Karte titel={`Anlagen im Bündel (${dauerauftrag.anzahl_ziele})`} aktion={kannVerwalten && !anlagenBearbeiten ? <button type="button" onClick={anlagenBearbeitenStarten} className="btn-ap-ghost">Anlagen verwalten</button> : undefined}>
            {anl}
          </Karte>
        </div>

        <Karte titel={`Verlauf (${dauerauftrag.vorgaenge.length} Vorgänge)`} innen={false} className="mt-3">
          {dauerauftrag.vorgaenge.length === 0 ? (
            <p className="px-4 pb-4 text-sekundaer text-label2">Noch kein Vorgang erzeugt.</p>
          ) : (
            <ul>
              {dauerauftrag.vorgaenge.map((v) => (
                <li key={v.id} className="border-t border-sep">
                  <button
                    type="button"
                    onClick={() => navigate(`/vorgaenge/${v.id}/vollbild`)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-fill ${v.status === "storniert" ? "opacity-60" : ""}`}
                  >
                    <span className="min-w-0">
                      <span className="block text-meta tabular-nums text-label3">{v.vorgangsnummer}</span>
                      <span className="block truncate text-fliess font-medium text-label">{v.titel}</span>
                    </span>
                    <VorgangStatusPille status={v.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Karte>
      </div>
    );
  }

  return (
    <div className="space-y-4 @container">
      <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
        ← Zurück
      </button>

      <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-4">
        <EckdatenKachel icon={Repeat} label="Intervall" wert={`alle ${dauerauftrag.intervall_tage} Tage`} zweiteZeile={dauerauftrag.modus === "fest" ? "feste Termine" : "rollierend ab Erledigung"} />
        <EckdatenKachel
          icon={CalendarClock}
          label="Nächste Fälligkeit"
          wert={dauerauftrag.naechste_faelligkeit_am ? new Date(dauerauftrag.naechste_faelligkeit_am).toLocaleDateString("de-DE") : "–"}
          zweiteZeile={dauerauftrag.aktiv ? "wird automatisch angelegt" : "pausiert"}
        />
        <EckdatenKachel icon={Boxes} label="Ziele" wert={String(dauerauftrag.anzahl_ziele)} zweiteZeile="Anlagen bzw. Objekte" />
        <EckdatenKachel icon={Inbox} label="Vorgänge" wert={String(dauerauftrag.vorgaenge.length)} zweiteZeile="bisher erzeugt" />
      </div>

      <div className="card-ap p-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-heading text-titel-desktop font-semibold text-label">{dauerauftrag.titel}</h1>
            {kunde && (
              <div className="mt-1.5">
                <VerknuepfungsLink to={`/kunden/${kunde.id}`} className="text-fliess">
                  {kunde.name}
                </VerknuepfungsLink>
              </div>
            )}
          </div>
          {!dauerauftrag.aktiv && (
            <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-1 text-sekundaer text-label">
              pausiert
            </span>
          )}
        </div>
        {dauerauftrag.beschreibung && (
          <p className="mt-2 text-fliess text-label">{dauerauftrag.beschreibung}</p>
        )}

{dl}

{anl}

{akt}      </div>

{verl}    </div>
  );
}
