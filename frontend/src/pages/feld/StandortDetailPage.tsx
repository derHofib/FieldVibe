import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { Karte } from "../../components/apple/Karte";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { VorgangStatusPille } from "../../components/VorgangStatusPille";
import { Boxes, Inbox, Repeat, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { anlagenApi, standorteApi } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { DetailKopf } from "../../office/DetailKopf";
import { istOfficeHost } from "../../office/hostname";
import { EmptyState } from "../../components/EmptyState";
import { useAuth } from "../../context/AuthContext";
import type { Adresse } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { DetailSkeleton } from "../../components/Skeleton";
import { Select } from "../../components/apple/Select";
import { AktionsMenue, type AktionsMenueEintrag } from "../../components/AktionsMenue";
import { FeldDetailKopf } from "../../components/feld/FeldDetailKopf";
import { FeldAbschnitt, FeldKachel, FeldKartenListe, FeldZeile } from "../../components/feld/FeldListe";

function AdresseBearbeiten({
  standortId,
  adresse,
  kannVerwalten,
}: {
  standortId: string;
  adresse: Adresse;
  kannVerwalten: boolean;
}) {
  const queryClient = useQueryClient();
  const [bearbeiten, setBearbeiten] = useState(false);
  const [form, setForm] = useState({
    strasse: adresse.strasse ?? "",
    plz: adresse.plz ?? "",
    ort: adresse.ort ?? "",
  });

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      standorteApi.update(standortId, {
        adresse: { strasse: form.strasse || undefined, plz: form.plz || undefined, ort: form.ort || undefined },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["standort-profil", standortId] });
      setBearbeiten(false);
    },
  });

  if (!bearbeiten) {
    const zeile = [adresse.strasse, [adresse.plz, adresse.ort].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", ");
    if (!zeile && !kannVerwalten) return null;
    return (
      <div className="mt-1 flex items-center gap-2">
        {zeile ? (
          <p className="text-sekundaer text-label2">{zeile}</p>
        ) : (
          kannVerwalten && <p className="text-sekundaer text-label2">Keine Adresse hinterlegt.</p>
        )}
        {kannVerwalten && (
          <button
            onClick={() => {
              setForm({ strasse: adresse.strasse ?? "", plz: adresse.plz ?? "", ort: adresse.ort ?? "" });
              setBearbeiten(true);
            }}
            className="btn-touch text-sekundaer font-medium text-label hover:underline"
          >
            Bearbeiten
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2 border rounded-[var(--radius-ap-md)] border-sepstrong p-2">
      <input
        value={form.strasse}
        onChange={(e) => setForm({ ...form, strasse: e.target.value })}
        placeholder="Straße + Hausnr."
        className="field-ap"
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          value={form.plz}
          onChange={(e) => setForm({ ...form, plz: e.target.value })}
          placeholder="PLZ"
          className="field-ap"
        />
        <input
          value={form.ort}
          onChange={(e) => setForm({ ...form, ort: e.target.value })}
          placeholder="Ort"
          className="field-ap"
        />
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => speichernMutation.mutate()}
          disabled={speichernMutation.isPending}
          className="btn-ap-primary max-md:min-h-[44px] flex-1 px-3 text-sekundaer font-semibold disabled:opacity-50"
        >
          Speichern
        </button>
        <button
          onClick={() => setBearbeiten(false)}
          className="btn-ap max-md:min-h-[44px] flex-1 px-3 text-sekundaer font-semibold"
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
}

function AnlagenVerwaltung({
  standortId,
  kundeId,
  vorhandeneAnlageIds,
  kannVerwalten,
}: {
  standortId: string;
  kundeId: string;
  vorhandeneAnlageIds: Set<string>;
  kannVerwalten: boolean;
}) {
  const queryClient = useQueryClient();
  const [modus, setModus] = useState<"keine" | "neu" | "zuordnen">("keine");
  const [bezeichnung, setBezeichnung] = useState("");
  const [anlagentyp, setAnlagentyp] = useState("");
  const [zuordnenId, setZuordnenId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: kundenAnlagen } = useQuery({
    queryKey: ["anlagen", kundeId],
    queryFn: () => anlagenApi.list(kundeId),
    enabled: modus === "zuordnen",
  });
  const zuordenbar = (kundenAnlagen ?? []).filter((a) => !vorhandeneAnlageIds.has(a.id));

  function reset() {
    setModus("keine");
    setBezeichnung("");
    setAnlagentyp("");
    setZuordnenId("");
    setError(null);
  }

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["standort-profil", standortId] });

  const neuMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      anlagenApi.create({ kunde_id: kundeId, standort_id: standortId, bezeichnung, anlagentyp: anlagentyp || undefined }),
    onSuccess: () => {
      invalidate();
      reset();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Anlage konnte nicht angelegt werden"),
  });

  const zuordnenMutation = useMutation({
    mutationFn: () => anlagenApi.update(zuordnenId, { standort_id: standortId }),
    onSuccess: () => {
      invalidate();
      reset();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Anlage konnte nicht zugeordnet werden"),
  });

  function handleSubmitNeu(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!bezeichnung.trim()) {
      setError("Bitte eine Bezeichnung eingeben");
      return;
    }
    neuMutation.mutate();
  }

  if (!kannVerwalten) return null;

  if (modus === "keine") {
    return (
      <div className="flex gap-3">
        <button onClick={() => setModus("neu")} className="btn-ap max-md:min-h-[44px] px-3 py-1.5 text-sekundaer font-semibold">
          + Neue Anlage
        </button>
        <button
          onClick={() => setModus("zuordnen")}
          className="btn-ap max-md:min-h-[44px] px-3 py-1.5 text-sekundaer font-semibold"
        >
          Bestehende Anlage zuordnen
        </button>
      </div>
    );
  }

  if (modus === "neu") {
    return (
      <form onSubmit={handleSubmitNeu} className="space-y-2 border rounded-[var(--radius-ap-md)] border-sepstrong p-3">
        <input
          autoFocus
          value={bezeichnung}
          onChange={(e) => setBezeichnung(e.target.value)}
          placeholder="Bezeichnung"
          className="field-ap"
        />
        <input
          value={anlagentyp}
          onChange={(e) => setAnlagentyp(e.target.value)}
          placeholder="Typ (optional)"
          className="field-ap"
        />
        {error && <p className="text-fliess text-st-fehlt ">{error}</p>}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={neuMutation.isPending}
            className="btn-ap-primary max-md:min-h-[44px] flex-1 px-3 text-sekundaer font-semibold disabled:opacity-50"
          >
            Anlegen
          </button>
          <button
            type="button"
            onClick={reset}
            className="btn-ap max-md:min-h-[44px] flex-1 px-3 text-sekundaer font-semibold"
          >
            Abbrechen
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-2 border rounded-[var(--radius-ap-card)] border-sepstrong p-3">
      {zuordenbar.length === 0 ? (
        <p className="text-sekundaer text-label2">
          Keine weiteren Anlagen dieses Kunden verfügbar.
        </p>
      ) : (
        <Select
          value={zuordnenId}
          onChange={(e) => setZuordnenId(e.target.value)}
        >
          <option value="">Anlage wählen…</option>
          {zuordenbar.map((a) => (
            <option key={a.id} value={a.id}>
              {a.bezeichnung}
            </option>
          ))}
        </Select>
      )}
      {error && <p className="text-fliess text-st-fehlt ">{error}</p>}
      <div className="flex gap-2">
        <button
          disabled={!zuordnenId || zuordnenMutation.isPending}
          onClick={() => zuordnenMutation.mutate()}
          className="btn-ap-primary max-md:min-h-[44px] flex-1 px-3 text-sekundaer font-semibold disabled:opacity-50"
        >
          Zuordnen
        </button>
        <button
          type="button"
          onClick={reset}
          className="btn-ap max-md:min-h-[44px] flex-1 px-3 text-sekundaer font-semibold"
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
}

export function StandortDetailPage() {
  const bestaetigen = useBestaetigung();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const kannVerwalten = hatRecht("kunden", "bearbeiten");
  const kannLoeschen = hatRecht("kunden", "loeschen");

  const { data: profil, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["standort-profil", id],
    queryFn: () => standorteApi.profil(id!),
    enabled: !!id,
  });

  const toggleAktivMutation = useMutation({
    mutationFn: () => standorteApi.update(id!, { aktiv: !profil!.aktiv }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["standort-profil", id] }),
  });

  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => standorteApi.remove(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["standorte"] });
      navigate("/feed");
    },
  });

  if (ladeFehler && !profil) return <FehlerZustand fehler={ladeFehler} was="Der Standort" zurueck onErneut={() => void neuLaden()} className="py-6" />;
  if (isLoading || !profil) return <DetailSkeleton />;

  if (!istOfficeHost()) {
    const menueEintraege: AktionsMenueEintrag[] = [
      ...(kannVerwalten
        ? [
            {
              label: profil.aktiv ? "Deaktivieren" : "Aktivieren",
              icon: Repeat,
              disabled: toggleAktivMutation.isPending,
              onClick: () => toggleAktivMutation.mutate(),
            },
          ]
        : []),
      ...(kannLoeschen
        ? [
            {
              label: "Standort löschen",
              icon: Trash2,
              destruktiv: true,
              disabled: deleteMutation.isPending,
              onClick: async () => {
                if (await bestaetigen({ titel: "Standort löschen?", text: "Verknüpfte Daten wandern in den Papierkorb.", bestaetigenLabel: "Löschen" })) {
                  deleteMutation.mutate();
                }
              },
            },
          ]
        : []),
    ];
    return (
      <div className="space-y-4 @container">
        <FeldDetailKopf
          titel={profil.bezeichnung}
          ueber={
            !profil.aktiv ? (
              <span className="rounded-[var(--radius-ap-pill)] bg-fill px-2 py-0.5 text-meta font-medium text-label">inaktiv</span>
            ) : undefined
          }
          unter={
            <>
              {profil.kunde && (
                <VerknuepfungsLink to={`/kunden/${profil.kunde.id}`} className="text-fliess">
                  {profil.kunde.name}
                </VerknuepfungsLink>
              )}
              <AdresseBearbeiten standortId={id!} adresse={profil.adresse} kannVerwalten={kannVerwalten} />
            </>
          }
          menue={
            menueEintraege.length > 0 ? <AktionsMenue label="Weitere Aktionen" touch eintraege={menueEintraege} /> : undefined
          }
        />

        <div className="grid grid-cols-2 gap-2.5">
          <EckdatenKachel icon={Inbox} label="Vorgänge" wert={String(Object.values(profil.vorgaenge_nach_status).reduce((a, b) => a + b, 0))} zweiteZeile="an diesem Standort" />
          <EckdatenKachel icon={Boxes} label="Anlagen" wert={String(profil.anlagen.length)} zweiteZeile="Betriebsmittel am Standort" />
          <EckdatenKachel icon={Repeat} label="Status" wert={profil.aktiv ? "Aktiv" : "Inaktiv"} zweiteZeile={profil.aktiv ? "wird bedient" : "keine neuen Vorgänge"} />
        </div>

        <Karte titel="Auswertung">
          {Object.keys(profil.vorgaenge_nach_status).length === 0 ? (
            <p className="text-sekundaer text-label3">Noch keine Vorgänge an diesem Standort.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {Object.entries(profil.vorgaenge_nach_status).map(([status, anzahl]) => (
                <VorgangStatusPille key={status} status={status} anzahl={anzahl} />
              ))}
            </div>
          )}
        </Karte>

        <div>
          <FeldAbschnitt titel="Anlagen am Standort" rechts={profil.anlagen.length} />
          {profil.anlagen.length === 0 ? (
            <EmptyState icon={Boxes} text="Keine Anlagen an diesem Standort." className="py-4" />
          ) : (
            <FeldKartenListe className="mb-3">
              {profil.anlagen.map((a, i) => (
                <FeldZeile
                  key={a.id}
                  kachel={<FeldKachel icon={Boxes} />}
                  titel={a.bezeichnung}
                  unter={a.anlagentyp ?? undefined}
                  rechts={
                    !a.aktiv ? (
                      <span className="rounded-[var(--radius-ap-pill)] border border-sep px-2 py-0.5 text-meta text-label">inaktiv</span>
                    ) : undefined
                  }
                  to={`/anlagen/${a.id}`}
                  last={i === profil.anlagen.length - 1}
                />
              ))}
            </FeldKartenListe>
          )}
          <AnlagenVerwaltung
            standortId={id!}
            kundeId={profil.kunde_id}
            vorhandeneAnlageIds={new Set(profil.anlagen.map((a) => a.id))}
            kannVerwalten={kannVerwalten}
          />
        </div>

        <div>
          <FeldAbschnitt titel="Vorgänge am Standort" rechts={profil.vorgaenge.length} />
          {profil.vorgaenge.length === 0 ? (
            <EmptyState icon={Inbox} text="Keine Vorgänge." className="py-4" />
          ) : (
            <FeldKartenListe>
              {profil.vorgaenge.map((v, i) => (
                <FeldZeile
                  key={v.id}
                  titel={v.titel}
                  unter={
                    <>
                      {v.vorgangsnummer}
                      {v.dauerauftrag_id && (
                        <>
                          {" · "}
                          <Repeat size={12} strokeWidth={1.75} className="inline" aria-label="Dauerauftrag" />
                        </>
                      )}
                    </>
                  }
                  rechts={<VorgangStatusPille status={v.status} />}
                  to={`/vorgaenge/${v.id}`}
                  last={i === profil.vorgaenge.length - 1}
                />
              ))}
            </FeldKartenListe>
          )}
        </div>
      </div>
    );
  }

  const office = istOfficeHost();
  const loeschMenue = kannLoeschen && (
          <AktionsMenue
            label="Weitere Aktionen"
            touch
            eintraege={[
              {
                label: "Standort löschen",
                icon: Trash2,
                destruktiv: true,
                disabled: deleteMutation.isPending,
                onClick: async () => {
                  if (await bestaetigen({ titel: "Standort löschen?", text: "Verknüpfte Daten wandern in den Papierkorb.", bestaetigenLabel: "Löschen" })) {
                    deleteMutation.mutate();
                  }
                },
              },
            ]}
          />
  );
  const aktivKnopf = kannVerwalten && (
    <button
      onClick={() => toggleAktivMutation.mutate()}
      disabled={toggleAktivMutation.isPending}
      className="btn-ap max-md:min-h-[44px] shrink-0 px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
    >
      {profil.aktiv ? "Deaktivieren" : "Aktivieren"}
    </button>
  );
  const eckdaten = (
      <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-3">
        <EckdatenKachel icon={Inbox} label="Vorgänge" wert={String(Object.values(profil.vorgaenge_nach_status).reduce((a, b) => a + b, 0))} zweiteZeile="an diesem Standort" />
        <EckdatenKachel icon={Boxes} label="Anlagen" wert={String(profil.anlagen.length)} zweiteZeile="Betriebsmittel am Standort" />
        <EckdatenKachel icon={Repeat} label="Status" wert={profil.aktiv ? "Aktiv" : "Inaktiv"} zweiteZeile={profil.aktiv ? "wird bedient" : "keine neuen Vorgänge"} />
      </div>
  );

  if (office) {
    return (
      <div className="@container">
        <DetailKopf
          zurueckLabel={profil.kunde?.name ?? "Kunden"}
          zurueckZiel={profil.kunde ? `/kunden/${profil.kunde.id}` : "/kunden"}
          pfadEnde="Standort"
          titel={profil.bezeichnung}
          meta={
            <>
              {profil.kunde && (
                <VerknuepfungsLink to={`/kunden/${profil.kunde.id}`} className="text-fliess">
                  {profil.kunde.name}
                </VerknuepfungsLink>
              )}
              {!profil.aktiv && <span className="rounded-full bg-fill px-2 py-0.5 text-meta font-medium text-label2">inaktiv</span>}
              <AdresseBearbeiten standortId={id!} adresse={profil.adresse} kannVerwalten={kannVerwalten} />
            </>
          }
          aktionen={
            <>
              {aktivKnopf}
              {loeschMenue}
            </>
          }
        />
        <div className="space-y-4">
          {eckdaten}
          <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-4">
      <Karte titel="Anlagen an diesem Standort">
        {profil.anlagen.length === 0 ? (
          <EmptyState icon={Boxes} text="Keine Anlagen an diesem Standort." className="py-4" />
        ) : (
          <div className="mb-3 divide-y-[0.5px] divide-sep">
            {profil.anlagen.map((a) => (
              <button
                key={a.id}
                onClick={() => navigate(`/anlagen/${a.id}`)}
                className={`btn-touch flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-fill ${
                  a.aktiv ? "" : "opacity-60"
                }`}
              >
                <div>
                  <div className="text-fliess font-medium text-label">{a.bezeichnung}</div>
                  {a.anlagentyp && <div className="text-sekundaer text-label2">{a.anlagentyp}</div>}
                </div>
                {!a.aktiv && (
                  <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta text-label">
                    inaktiv
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <AnlagenVerwaltung
          standortId={id!}
          kundeId={profil.kunde_id}
          vorhandeneAnlageIds={new Set(profil.anlagen.map((a) => a.id))}
          kannVerwalten={kannVerwalten}
        />
      </Karte>

            </div>
            <div className="space-y-4">
      <Karte titel="Auswertung">
        {Object.keys(profil.vorgaenge_nach_status).length === 0 ? (
          <p className="text-sekundaer text-label2">Noch keine Vorgänge an diesem Standort.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {Object.entries(profil.vorgaenge_nach_status).map(([status, anzahl]) => (
              <VorgangStatusPille key={status} status={status} anzahl={anzahl} />
            ))}
          </div>
        )}
      </Karte>

      <Karte titel="Vorgänge an diesem Standort">
        {profil.vorgaenge.length === 0 ? (
          <EmptyState icon={Inbox} text="Keine Vorgänge." className="py-4" />
        ) : (
          <div className="divide-y-[0.5px] divide-sep">
            {profil.vorgaenge.map((v) => (
              <button
                key={v.id}
                onClick={() => navigate(`/vorgaenge/${v.id}`)}
                className={`btn-touch flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-fill ${
                  v.status === "storniert" ? "opacity-60 grayscale" : ""
                }`}
              >
                <div>
                  <div className="text-meta text-label2">
                    {v.vorgangsnummer}
                    {v.dauerauftrag_id && (
                      <>
                        {" · "}
                        <Repeat size={11} strokeWidth={2} className="inline text-st-arbeit" />
                      </>
                    )}
                  </div>
                  <div className="text-fliess font-medium text-label">{v.titel}</div>
                </div>
                <VorgangStatusPille status={v.status} />
              </button>
            ))}
          </div>
        )}
      </Karte>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 @container">
      <div className="flex items-center justify-between">
        <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
          ← Zurück
        </button>
        {loeschMenue}
      </div>

      <div className="card-ap p-4">
        <div className="flex items-start justify-between">
          <h1 className="font-heading text-titel-desktop font-semibold text-label">{profil.bezeichnung}</h1>
          {aktivKnopf}
        </div>
        {!profil.aktiv && (
          <span className="mt-1 inline-block border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta text-label">
            inaktiv
          </span>
        )}
        {profil.kunde && (
          <div className="mt-1.5">
            <VerknuepfungsLink to={`/kunden/${profil.kunde.id}`} className="text-fliess">
              {profil.kunde.name}
            </VerknuepfungsLink>
          </div>
        )}
        <AdresseBearbeiten standortId={id!} adresse={profil.adresse} kannVerwalten={kannVerwalten} />
      </div>

      {eckdaten}

      <Karte titel="Auswertung">
        {Object.keys(profil.vorgaenge_nach_status).length === 0 ? (
          <p className="text-sekundaer text-label2">Noch keine Vorgänge an diesem Standort.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {Object.entries(profil.vorgaenge_nach_status).map(([status, anzahl]) => (
              <VorgangStatusPille key={status} status={status} anzahl={anzahl} />
            ))}
          </div>
        )}
      </Karte>

      <Karte titel="Anlagen an diesem Standort">
        {profil.anlagen.length === 0 ? (
          <EmptyState icon={Boxes} text="Keine Anlagen an diesem Standort." className="py-4" />
        ) : (
          <div className="mb-3 divide-y-[0.5px] divide-sep">
            {profil.anlagen.map((a) => (
              <button
                key={a.id}
                onClick={() => navigate(`/anlagen/${a.id}`)}
                className={`btn-touch flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-fill ${
                  a.aktiv ? "" : "opacity-60"
                }`}
              >
                <div>
                  <div className="text-fliess font-medium text-label">{a.bezeichnung}</div>
                  {a.anlagentyp && <div className="text-sekundaer text-label2">{a.anlagentyp}</div>}
                </div>
                {!a.aktiv && (
                  <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta text-label">
                    inaktiv
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <AnlagenVerwaltung
          standortId={id!}
          kundeId={profil.kunde_id}
          vorhandeneAnlageIds={new Set(profil.anlagen.map((a) => a.id))}
          kannVerwalten={kannVerwalten}
        />
      </Karte>

      <Karte titel="Vorgänge an diesem Standort">
        {profil.vorgaenge.length === 0 ? (
          <EmptyState icon={Inbox} text="Keine Vorgänge." className="py-4" />
        ) : (
          <div className="divide-y-[0.5px] divide-sep">
            {profil.vorgaenge.map((v) => (
              <button
                key={v.id}
                onClick={() => navigate(`/vorgaenge/${v.id}`)}
                className={`btn-touch flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-fill ${
                  v.status === "storniert" ? "opacity-60 grayscale" : ""
                }`}
              >
                <div>
                  <div className="text-meta text-label2">
                    {v.vorgangsnummer}
                    {v.dauerauftrag_id && (
                      <>
                        {" · "}
                        <Repeat size={11} strokeWidth={2} className="inline text-st-arbeit" />
                      </>
                    )}
                  </div>
                  <div className="text-fliess font-medium text-label">{v.titel}</div>
                </div>
                <VorgangStatusPille status={v.status} />
              </button>
            ))}
          </div>
        )}
      </Karte>
    </div>
  );
}
