import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { heuteIso } from "../../utils/format";
import { VorgangStatusPille } from "../../components/VorgangStatusPille";
import { Boxes, CalendarClock, Inbox, Repeat, Trash2 } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { anlagenApi, dauerauftraegeApi, kundenApi } from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { DetailSkeleton } from "../../components/Skeleton";
import { AktionsMenue } from "../../components/AktionsMenue";
import { Karte } from "../../components/apple/Karte";
import { StatusPille } from "../../components/apple/StatusPille";
import { istOfficeHost } from "../../office/hostname";

export function DauerauftragDetailPage() {
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const kannVerwalten = hatRecht("dispo", "bearbeiten");
  const office = istOfficeHost();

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


  const pausierenButton = (extra: string) => (
    <button
      onClick={() => toggleAktivMutation.mutate()}
      disabled={toggleAktivMutation.isPending}
      className={`btn-ap px-3 text-sekundaer disabled:opacity-50 ${extra}`}
    >
      {dauerauftrag.aktiv ? "Dauer-Auftrag pausieren" : "Dauer-Auftrag reaktivieren"}
    </button>
  );
  const loeschenMenue = (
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
  );

  return (
    <div className="space-y-4 @container">
      <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
        ← Zurück
      </button>

      {office && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sekundaer text-label2">
              <StatusPille status={dauerauftrag.aktiv ? "erledigt" : "geplant"} label={dauerauftrag.aktiv ? "Aktiv" : "Pausiert"} />
            </div>
            <h1 className="mt-1 font-heading text-titel-desktop font-semibold text-label">{dauerauftrag.titel}</h1>
            {kunde && (
              <div className="mt-1">
                <VerknuepfungsLink to={`/kunden/${kunde.id}`} className="text-fliess">
                  {kunde.name}
                </VerknuepfungsLink>
              </div>
            )}
          </div>
          {kannVerwalten && (
            <div className="flex items-center gap-2">
              {pausierenButton("")}
              {loeschenMenue}
            </div>
          )}
        </div>
      )}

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

      <div className={office ? "grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,380px)]" : "space-y-4"}>
      <Huelle office={office}>
        {!office && (
          <>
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
          </>
        )}
        {dauerauftrag.beschreibung && (
          <p className="mt-2 text-fliess text-label">{dauerauftrag.beschreibung}</p>
        )}

        <dl className="mt-3 space-y-1 text-fliess">
          <div className="flex justify-between">
            <dt className="text-label2">Intervall</dt>
            <dd className="text-label">
              {editIntervall === null ? (
                <span className="inline-flex items-center gap-2">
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
                <span className="inline-flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    value={editIntervall}
                    onChange={(e) => setEditIntervall(e.target.value)}
                    className="field-ap w-20"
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
              <dd className="text-label">{datum(dauerauftrag.naechste_faelligkeit_am)}</dd>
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

        <div className="mt-4">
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
                      `fällig ${datum(z.naechste_faelligkeit_am)}`
                    )}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2 rounded-[var(--radius-ap-input)] border border-sepstrong p-2">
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
                  className="field-ap"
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
                  className="btn-ap btn-touch flex-1 py-2 text-sekundaer"
                >
                  Abbrechen
                </button>
              </div>
            </div>
          )}
        </div>

        {kannVerwalten && !office && (
          <div className="mt-3 space-y-2">
            {pausierenButton("btn-touch w-full py-2")}
            <div className="flex justify-end">{loeschenMenue}</div>
          </div>
        )}
      </Huelle>

      <Verlauf office={office} anzahl={dauerauftrag.vorgaenge.length}>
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
      </Verlauf>
      </div>
    </div>
  );
}

const datum = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("de-DE") : "–");

/** Office: Karte "Details"; Feld: die bisherige Karte mit Titel und Kunde im Kopf. */
function Huelle({ office, children }: { office: boolean; children: ReactNode }) {
  return office ? (
    <Karte titel="Details" className="min-w-0">
      {children}
    </Karte>
  ) : (
    <div className="card-ap p-4">{children}</div>
  );
}

function Verlauf({ office, anzahl, children }: { office: boolean; anzahl: number; children: ReactNode }) {
  if (office) {
    return (
      <Karte titel={`Verlauf (${anzahl} Vorgänge)`} className="min-w-0">
        {children}
      </Karte>
    );
  }
  return (
    <div>
      <h2 className="mb-2 text-fliess font-semibold text-label2">Verlauf ({anzahl} Vorgänge)</h2>
      {children}
    </div>
  );
}
