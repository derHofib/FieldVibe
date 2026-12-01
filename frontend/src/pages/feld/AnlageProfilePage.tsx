import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { heuteIso } from "../../utils/format";
import { useZuletztGeoeffnetMerken } from "../../components/suche/zuletztGeoeffnet";
import { VorgangStatusPille } from "../../components/VorgangStatusPille";
import { Karte } from "../../components/apple/Karte";
import { Inbox, Repeat, Timer, Trash2 } from "lucide-react";
import { DetailKopf } from "../../office/DetailKopf";
import { istOfficeHost } from "../../office/hostname";
import { AktionsMenue } from "../../components/AktionsMenue";
import { useId, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import {
  anlagenApi,
  anlagenFeldDefinitionenApi,
  inventurzyklenApi,
  materialApi,
  pruefzyklenApi,
} from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { Feld, FELD_KLASSE } from "../../components/FormularFeld";
import { EmptyState } from "../../components/EmptyState";
import { useAuth } from "../../context/AuthContext";
import { formatStundenAlsHHMM } from "../../utils/duration";
import { istModulAktiv } from "../../utils/module";
import type { AnlageProfil, Adresse, PruefzyklusEinheit } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { DetailSkeleton } from "../../components/Skeleton";
import { Select } from "../../components/apple/Select";

const EINHEIT_LABEL: Record<PruefzyklusEinheit, string> = {
  tag: "Tage",
  woche: "Wochen",
  monat: "Monate",
  stunde: "Stunden",
};

function faelligkeitsFarbe(datum: string): string {
  const heute = heuteIso();
  if (datum < heute) return "text-st-fehlt ";
  if (datum <= heuteIso(7)) return "text-st-arbeit ";
  return "text-label2";
}

function AdresseBearbeiten({
  anlageId,
  adresse,
  kannVerwalten,
}: {
  anlageId: string;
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
      anlagenApi.update(anlageId, {
        adresse: { strasse: form.strasse || undefined, plz: form.plz || undefined, ort: form.ort || undefined },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["anlage-profil", anlageId] });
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

const FELD_TYP_INPUT: Record<string, string> = { text: "text", zahl: "number", datum: "date" };

function DetailsBearbeiten({ profil, kannVerwalten }: { profil: AnlageProfil; kannVerwalten: boolean }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const [bearbeiten, setBearbeiten] = useState(false);
  const [form, setForm] = useState({
    hersteller: profil.hersteller ?? "",
    modell: profil.modell ?? "",
    seriennummer: profil.seriennummer ?? "",
    anschaffungsdatum: profil.anschaffungsdatum ?? "",
    notiz: profil.notiz ?? "",
  });
  const [zusatzwerte, setZusatzwerte] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(profil.stammdaten ?? {}).map(([k, v]) => [k, String(v ?? "")])),
  );

  const { data: felder } = useQuery({
    queryKey: ["anlagen-feld-definitionen", profil.anlagentyp],
    queryFn: () => anlagenFeldDefinitionenApi.list(profil.anlagentyp!),
    enabled: !!profil.anlagentyp,
  });

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      anlagenApi.update(profil.id, {
        hersteller: form.hersteller || null,
        modell: form.modell || null,
        seriennummer: form.seriennummer || null,
        anschaffungsdatum: form.anschaffungsdatum || null,
        notiz: form.notiz || null,
        stammdaten: zusatzwerte,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["anlage-profil", profil.id] });
      setBearbeiten(false);
    },
  });

  const universelleZeilen = [
    ["Hersteller", profil.hersteller],
    ["Modell", profil.modell],
    ["Seriennummer", profil.seriennummer],
    ["Anschaffungsdatum", profil.anschaffungsdatum ? new Date(profil.anschaffungsdatum).toLocaleDateString("de-DE") : null],
  ].filter(([, wert]) => wert) as [string, string][];
  const zusatzZeilen = (felder ?? [])
    .map((f) => [f.feld_name, profil.stammdaten?.[f.feld_name]] as [string, unknown])
    .filter(([, wert]) => wert !== undefined && wert !== null && wert !== "");

  if (!bearbeiten) {
    const hatDetails = universelleZeilen.length > 0 || zusatzZeilen.length > 0 || profil.notiz;
    return (
      <div className="mt-3 border-t border-sep pt-3 ">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sekundaer font-semibold text-label2">Details</h3>
          {kannVerwalten && (
            <button onClick={() => setBearbeiten(true)} className="btn-touch text-sekundaer font-medium text-label hover:underline">
              Bearbeiten
            </button>
          )}
        </div>
        {!hatDetails ? (
          <p className="text-sekundaer text-label2">Keine Details hinterlegt.</p>
        ) : (
          <dl className="space-y-1 text-fliess">
            {universelleZeilen.map(([label, wert]) => (
              <div key={label} className="flex justify-between gap-2">
                <dt className="text-label2">{label}</dt>
                <dd className="text-right text-label">{wert}</dd>
              </div>
            ))}
            {zusatzZeilen.map(([label, wert]) => (
              <div key={label} className="flex justify-between gap-2">
                <dt className="text-label2">{label}</dt>
                <dd className="text-right text-label">{String(wert)}</dd>
              </div>
            ))}
            {profil.notiz && (
              <div className="pt-1 text-label">{profil.notiz}</div>
            )}
          </dl>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2 rounded-md border-t border-sep bg-fill p-3">
      <div className="grid grid-cols-2 gap-2">
        <input
          value={form.hersteller}
          onChange={(e) => setForm({ ...form, hersteller: e.target.value })}
          placeholder="Hersteller"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={form.modell}
          onChange={(e) => setForm({ ...form, modell: e.target.value })}
          placeholder="Modell"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={form.seriennummer}
          onChange={(e) => setForm({ ...form, seriennummer: e.target.value })}
          placeholder="Seriennummer"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          type="date"
          value={form.anschaffungsdatum}
          onChange={(e) => setForm({ ...form, anschaffungsdatum: e.target.value })}
          title="Anschaffungsdatum"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
      </div>
      <textarea
        value={form.notiz}
        onChange={(e) => setForm({ ...form, notiz: e.target.value })}
        placeholder="Notiz"
        rows={2}
        className="w-full resize-none border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
      />
      {(felder ?? []).length > 0 && (
        <div className="space-y-2 border-t border-sep pt-2 ">
          <p className="text-sekundaer font-medium text-label2">
            Zusatzfelder für „{profil.anlagentyp}"
          </p>
          {felder!.map((f) => (
            <div key={f.id}>
              <label htmlFor={`${uid}-f${f.id}`} className="mb-0.5 block text-sekundaer text-label2">{f.feld_name}</label>
              <input id={`${uid}-f${f.id}`}
                type={FELD_TYP_INPUT[f.feld_typ]}
                value={zusatzwerte[f.feld_name] ?? ""}
                onChange={(e) => setZusatzwerte({ ...zusatzwerte, [f.feld_name]: e.target.value })}
                className="field-ap"
              />
            </div>
          ))}
        </div>
      )}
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

function MaterialInLager({ lagerId }: { lagerId: string }) {
  const { data: material } = useQuery({
    queryKey: ["material", "lager", lagerId],
    queryFn: () => materialApi.list(lagerId),
  });

  return (
    <Karte titel="Material an diesem Lagerort">
      {!material || material.length === 0 ? (
        <p className="text-sekundaer text-label2">Kein Material an diesem Lagerort.</p>
      ) : (
        <div className="space-y-2">
          {material.map((m) => {
            const bestand = m.bestaende.find((b) => b.lager_id === lagerId);
            const unterbestand = bestand ? Number(bestand.menge) <= Number(m.mindestbestand) : false;
            return (
              <div
                key={m.id}
                className="flex items-center justify-between card-ap p-3"
              >
                <span className="text-fliess font-medium text-label">{m.bezeichnung}</span>
                <span
                  className={`text-fliess font-medium ${
                    unterbestand ? "text-st-fehlt " : "text-label"
                  }`}
                >
                  {bestand?.menge ?? "0"} {m.einheit}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Karte>
  );
}

export function AnlageProfilePage() {
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser, hatRecht } = useAuth();
  const kannVerwalten = hatRecht("kunden", "bearbeiten");

  const [showForm, setShowForm] = useState(false);
  const [bezeichnung, setBezeichnung] = useState("");
  const [bezeichnungFehler, setBezeichnungFehler] = useState<string | null>(null);
  const [intervallWert, setIntervallWert] = useState("12");
  const [intervallEinheit, setIntervallEinheit] = useState<PruefzyklusEinheit>("monat");
  const [inventurIntervallTage, setInventurIntervallTage] = useState("90");

  const { data: profil, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["anlage-profil", id],
    queryFn: () => anlagenApi.profil(id!),
    enabled: !!id,
  });
  useZuletztGeoeffnetMerken(
    profil
      ? { kategorie: "anlage", id: profil.id, titel: profil.bezeichnung, untertitel: profil.kunde?.name ?? "" }
      : null,
  );
  const pruefzyklenAktiv = istModulAktiv(currentUser, "pruefzyklen");
  const fahrzeugeAktiv = istModulAktiv(currentUser, "fahrzeuge");
  const materialAktiv = istModulAktiv(currentUser, "material");

  const { data: pruefzyklen } = useQuery({
    queryKey: ["pruefzyklen", id],
    queryFn: () => pruefzyklenApi.list(id!),
    enabled: !!id && pruefzyklenAktiv,
  });
  const { data: inventurzyklen } = useQuery({
    queryKey: ["inventurzyklen", id],
    queryFn: () => inventurzyklenApi.list(id!),
    enabled: !!id && profil?.objekttyp !== "kundenanlage" && fahrzeugeAktiv,
  });
  const inventurzyklus = inventurzyklen?.[0];

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: pruefzyklenApi.create,
    onSuccess: () => {
      setShowForm(false);
      setBezeichnung("");
      setIntervallWert("12");
      setIntervallEinheit("monat");
      queryClient.invalidateQueries({ queryKey: ["pruefzyklen", id] });
    },
  });

  const markiereGeprueftMutation = useMutation({
    mutationFn: (pruefzyklusId: string) =>
      pruefzyklenApi.update(pruefzyklusId, {
        letzte_pruefung_am: heuteIso(),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pruefzyklen", id] }),
  });

  const inventurAnlegenMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      inventurzyklenApi.create({ lager_id: id!, intervall_tage: Number(inventurIntervallTage) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inventurzyklen", id] }),
  });

  const inventurDurchgefuehrtMutation = useMutation({
    mutationFn: () =>
      inventurzyklenApi.update(inventurzyklus!.id, {
        letzte_inventur_am: heuteIso(),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inventurzyklen", id] }),
  });

  const inventurAktivMutation = useMutation({
    mutationFn: () => inventurzyklenApi.update(inventurzyklus!.id, { aktiv: !inventurzyklus!.aktiv }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inventurzyklen", id] }),
  });

  const deletePruefzyklusMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (pruefzyklusId: string) => pruefzyklenApi.remove(pruefzyklusId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pruefzyklen", id] }),
  });

  const deleteInventurzyklusMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => inventurzyklenApi.remove(inventurzyklus!.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inventurzyklen", id] }),
  });

  const kannPapierkorbLoeschen = currentUser?.role === "loesch_operativ";

  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => anlagenApi.remove(id!),
    onSuccess: () => navigate(profil?.kunde ? `/kunden/${profil.kunde.id}` : "/material"),
    onError: (err) => setDeleteError(err instanceof ApiError ? err.message : "Löschen fehlgeschlagen"),
  });

  if (ladeFehler && !profil) return <FehlerZustand fehler={ladeFehler} was="Die Anlage" zurueck onErneut={() => void neuLaden()} className="py-6" />;
  if (isLoading || !profil) return <DetailSkeleton />;


  const office = istOfficeHost();
  const loeschMenue = (
    <>
{kannVerwalten && (
            <AktionsMenue
              label="Weitere Aktionen"
              touch
              eintraege={[
                {
                  label: "Anlage löschen",
                  icon: Trash2,
                  destruktiv: true,
                  onClick: async () => {
                    if (
                      await bestaetigen({ titel: `${profil.bezeichnung} löschen?`, text: `Das kann nicht rückgängig gemacht werden.`, bestaetigenLabel: "Löschen" })
                    ) {
                      deleteMutation.mutate();
                    }
                  },
                },
              ]}
            />
          )}
    </>
  );
  const eckdaten = (
      <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-3">
        <EckdatenKachel icon={Inbox} label="Vorgänge" wert={String(Object.values(profil.vorgaenge_nach_status).reduce((a, b) => a + b, 0))} zweiteZeile="an dieser Anlage" />
        <EckdatenKachel icon={Timer} label="Erfasste Zeit" wert={`${formatStundenAlsHHMM(Number(profil.zeiterfassung_stunden_gesamt))} Std.`} zweiteZeile="über alle Vorgänge" />
        <EckdatenKachel icon={Repeat} label="Anlagentyp" wert={profil.anlagentyp ?? "–"} zweiteZeile={profil.anlagentyp ? "Betriebsmittel" : "nicht angegeben"} />
      </div>
  );

  if (office) {
    return (
      <div className="@container">
        <DetailKopf
          zurueckLabel={profil.kunde?.name ?? "Material"}
          zurueckZiel={profil.kunde ? `/kunden/${profil.kunde.id}` : "/material"}
          pfadEnde="Anlage"
          titel={profil.bezeichnung}
          meta={
            <>
              {profil.kunde ? (
                <VerknuepfungsLink to={`/kunden/${profil.kunde.id}`} className="text-fliess">
                  {profil.kunde.name}
                </VerknuepfungsLink>
              ) : (
                <span>Internes Objekt (kein Kundenbezug)</span>
              )}
              {profil.qr_code && <span>QR-Code: {profil.qr_code}</span>}
              {profil.tags.map((t) => (
                <span key={t.id} className="rounded-full bg-fill px-2 py-0.5 text-meta font-medium text-label2">
                  #{t.label}
                </span>
              ))}
              <AdresseBearbeiten anlageId={id!} adresse={profil.adresse} kannVerwalten={kannVerwalten} />
            </>
          }
          aktionen={loeschMenue}
        />
        {deleteError && <p className="mb-3 text-fliess text-st-fehlt">{deleteError}</p>}
        <div className="space-y-4">
          {eckdaten}
          <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-4">
              <div className="card-ap p-4">
                <DetailsBearbeiten profil={profil} kannVerwalten={kannVerwalten} />
              </div>
      <Karte titel="Auswertung">
        <div className="flex flex-wrap gap-2">
          {Object.entries(profil.vorgaenge_nach_status).map(([status, anzahl]) => (
            <VorgangStatusPille key={status} status={status} anzahl={anzahl} />
          ))}
        </div>
        <p className="mt-2 text-fliess text-label">
          Erfasste Zeit gesamt:{" "}
          <span className="font-medium">
            {formatStundenAlsHHMM(Number(profil.zeiterfassung_stunden_gesamt))} Std.
          </span>
        </p>
      </Karte>

      <Karte titel="Vorgänge">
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
            <div className="space-y-4">
      {pruefzyklenAktiv && (
      <Karte
        titel="Prüfzyklen"
        aktion={
          kannVerwalten && (
            <button onClick={() => setShowForm(true)} className="btn-ap px-3 py-1.5 text-sekundaer font-semibold">
              + Neuer Prüfzyklus
            </button>
          )
        }
      >

        <AnlegenPanel offen={showForm} titel="Neuer Prüfzyklus" onClose={() => setShowForm(false)}>
          <form
            noValidate
            className="space-y-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!bezeichnung.trim()) {
                setBezeichnungFehler("Bitte eine Bezeichnung eingeben.");
                return;
              }
              setBezeichnungFehler(null);
              createMutation.mutate({
                anlage_id: id!,
                bezeichnung,
                intervall_wert: Number(intervallWert),
                intervall_einheit: intervallEinheit,
              });
            }}
          >
            <Feld label="Bezeichnung" pflicht fehler={bezeichnungFehler}>
              {(p) => (
                <input
                  {...p}
                  autoFocus
                  value={bezeichnung}
                  onChange={(e) => setBezeichnung(e.target.value)}
                  placeholder="z.B. E-Check ortsveränderliche Geräte"
                  className={FELD_KLASSE}
                />
              )}
            </Feld>
            <div className="grid grid-cols-2 gap-3">
              <Feld label="Intervall">
                {(p) => <input {...p} type="number" min={1} value={intervallWert} onChange={(e) => setIntervallWert(e.target.value)} className={FELD_KLASSE} />}
              </Feld>
              <Feld label="Einheit">
                {(p) => (
                  <Select {...p} value={intervallEinheit} onChange={(e) => setIntervallEinheit(e.target.value as PruefzyklusEinheit)}>
                    {Object.entries(EINHEIT_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                )}
              </Feld>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={createMutation.isPending} className="btn-ap-primary px-4 py-2 text-sekundaer font-semibold max-md:min-h-[44px] max-md:w-full">              Anlegen
            </button>
            </div>
          </form>
        </AnlegenPanel>

        {(pruefzyklen ?? []).length === 0 ? (
          <p className="text-sekundaer text-label2">Keine Prüfzyklen erfasst.</p>
        ) : (
          <div className="divide-y-[0.5px] divide-sep">
            {pruefzyklen!.map((z) => (
              <div key={z.id} className="py-3">
                <div className="text-fliess font-medium text-label">{z.bezeichnung}</div>
                <div className="text-sekundaer text-label2">
                  Alle {z.intervall_wert} {EINHEIT_LABEL[z.intervall_einheit]}
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className={`text-fliess font-medium ${faelligkeitsFarbe(z.naechste_pruefung_am.slice(0, 10))}`}>
                    Fällig:{" "}
                    {z.intervall_einheit === "stunde"
                      ? new Date(z.naechste_pruefung_am).toLocaleString("de-DE")
                      : new Date(z.naechste_pruefung_am).toLocaleDateString("de-DE")}
                  </span>
                  {kannVerwalten && (
                    <button
                      onClick={() => markiereGeprueftMutation.mutate(z.id)}
                      disabled={markiereGeprueftMutation.isPending}
                      className="btn-ap max-md:min-h-[44px] px-3 py-1 text-sekundaer font-semibold disabled:opacity-50"
                    >
                      Prüfung erfolgt (heute)
                    </button>
                  )}
                </div>
                {kannPapierkorbLoeschen && (
                  <div className="mt-2 flex justify-end">
                    <AktionsMenue
                      label="Weitere Aktionen"
                      touch
                      eintraege={[
                        {
                          label: "Prüfzyklus löschen",
                          icon: Trash2,
                          destruktiv: true,
                          disabled: deletePruefzyklusMutation.isPending,
                          onClick: async () => {
                            if (await bestaetigen({ titel: `Prüfzyklus "${z.bezeichnung}" löschen?`, bestaetigenLabel: "Löschen" })) {
                              deletePruefzyklusMutation.mutate(z.id);
                            }
                          },
                        },
                      ]}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Karte>
      )}

      {profil.objekttyp !== "kundenanlage" && fahrzeugeAktiv && (
        <Karte titel="Inventur">
          {!inventurzyklus ? (
            kannVerwalten ? (
              <div className="space-y-2 card-ap p-3">
                <p className="text-sekundaer text-label2">
                  Noch kein Inventurzyklus für diesen Lagerort eingerichtet.
                </p>
                <div className="flex items-center gap-2">
                  <label htmlFor={`${uid}-1`} className="text-sekundaer text-label2">Intervall (Tage)</label>
                  <input id={`${uid}-1`}
                    type="number"
                    min={1}
                    value={inventurIntervallTage}
                    onChange={(e) => setInventurIntervallTage(e.target.value)}
                    className="w-20 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1 text-zeile text-label"
                  />
                  <button
                    disabled={inventurAnlegenMutation.isPending}
                    onClick={() => inventurAnlegenMutation.mutate()}
                    className="btn-touch ml-auto rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
                  >
                    Einrichten
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sekundaer text-label2">Kein Inventurzyklus eingerichtet.</p>
            )
          ) : (
            <div className="card-ap p-3">
              <div className="flex items-center justify-between">
                <span className={`text-fliess font-medium ${faelligkeitsFarbe(inventurzyklus.naechste_inventur_am)}`}>
                  Fällig: {new Date(inventurzyklus.naechste_inventur_am).toLocaleDateString("de-DE")}
                </span>
                {!inventurzyklus.aktiv && (
                  <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta text-label">
                    pausiert
                  </span>
                )}
              </div>
              {inventurzyklus.letzte_inventur_am && (
                <p className="mt-1 text-sekundaer text-label2">
                  Zuletzt durchgeführt: {new Date(inventurzyklus.letzte_inventur_am).toLocaleDateString("de-DE")}
                </p>
              )}
              {kannVerwalten && (
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={() => inventurDurchgefuehrtMutation.mutate()}
                    disabled={inventurDurchgefuehrtMutation.isPending || !inventurzyklus.aktiv}
                    className="btn-ap max-md:min-h-[44px] flex-1 px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
                  >
                    Inventur durchgeführt (heute)
                  </button>
                  <button
                    onClick={() => inventurAktivMutation.mutate()}
                    disabled={inventurAktivMutation.isPending}
                    className="btn-ap max-md:min-h-[44px] flex-1 px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
                  >
                    {inventurzyklus.aktiv ? "Deaktivieren" : "Reaktivieren"}
                  </button>
                </div>
              )}
              {kannPapierkorbLoeschen && (
                <div className="mt-2 flex justify-end">
                  <AktionsMenue
                    label="Weitere Aktionen"
                    touch
                    eintraege={[
                      {
                        label: "Inventurzyklus löschen",
                        icon: Trash2,
                        destruktiv: true,
                        disabled: deleteInventurzyklusMutation.isPending,
                        onClick: async () => {
                          if (await bestaetigen({ titel: "Inventurzyklus löschen?", bestaetigenLabel: "Löschen" })) {
                            deleteInventurzyklusMutation.mutate();
                          }
                        },
                      },
                    ]}
                  />
                </div>
              )}
            </div>
          )}
        </Karte>
      )}
      {profil.objekttyp !== "kundenanlage" && materialAktiv && <MaterialInLager lagerId={id!} />}

            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 @container">
      <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
        ← Zurück
      </button>

      <div className="card-ap p-4">
        <div className="flex items-start justify-between">
          <h1 className="font-heading text-titel-desktop font-semibold text-label">{profil.bezeichnung}</h1>
          {kannVerwalten && loeschMenue}
        </div>
        {deleteError && <p className="mt-1 text-fliess text-st-fehlt ">{deleteError}</p>}
        {profil.kunde ? (
          <div className="mt-1.5">
            <VerknuepfungsLink to={`/kunden/${profil.kunde.id}`} className="text-fliess">
              {profil.kunde.name}
            </VerknuepfungsLink>
          </div>
        ) : (
          <p className="text-sekundaer text-label2">Internes Objekt (kein Kundenbezug)</p>
        )}
        <AdresseBearbeiten anlageId={id!} adresse={profil.adresse} kannVerwalten={kannVerwalten} />
        {profil.anlagentyp && <p className="text-sekundaer text-label2">{profil.anlagentyp}</p>}
        {profil.qr_code && (
          <p className="mt-2 text-sekundaer text-label2">QR-Code: {profil.qr_code}</p>
        )}
        {profil.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {profil.tags.map((t) => (
              <span
                key={t.id}
                className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta text-label"
              >
                #{t.label}
              </span>
            ))}
          </div>
        )}
        <DetailsBearbeiten profil={profil} kannVerwalten={kannVerwalten} />
      </div>

      {eckdaten}

      <Karte titel="Auswertung">
        <div className="flex flex-wrap gap-2">
          {Object.entries(profil.vorgaenge_nach_status).map(([status, anzahl]) => (
            <VorgangStatusPille key={status} status={status} anzahl={anzahl} />
          ))}
        </div>
        <p className="mt-2 text-fliess text-label">
          Erfasste Zeit gesamt:{" "}
          <span className="font-medium">
            {formatStundenAlsHHMM(Number(profil.zeiterfassung_stunden_gesamt))} Std.
          </span>
        </p>
      </Karte>

      {profil.objekttyp !== "kundenanlage" && materialAktiv && <MaterialInLager lagerId={id!} />}

      <Karte titel="Vorgänge">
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

      {pruefzyklenAktiv && (
      <Karte
        titel="Prüfzyklen"
        aktion={
          kannVerwalten && (
            <button onClick={() => setShowForm(true)} className="btn-ap px-3 py-1.5 text-sekundaer font-semibold">
              + Neuer Prüfzyklus
            </button>
          )
        }
      >

        <AnlegenPanel offen={showForm} titel="Neuer Prüfzyklus" onClose={() => setShowForm(false)}>
          <form
            noValidate
            className="space-y-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!bezeichnung.trim()) {
                setBezeichnungFehler("Bitte eine Bezeichnung eingeben.");
                return;
              }
              setBezeichnungFehler(null);
              createMutation.mutate({
                anlage_id: id!,
                bezeichnung,
                intervall_wert: Number(intervallWert),
                intervall_einheit: intervallEinheit,
              });
            }}
          >
            <Feld label="Bezeichnung" pflicht fehler={bezeichnungFehler}>
              {(p) => (
                <input
                  {...p}
                  autoFocus
                  value={bezeichnung}
                  onChange={(e) => setBezeichnung(e.target.value)}
                  placeholder="z.B. E-Check ortsveränderliche Geräte"
                  className={FELD_KLASSE}
                />
              )}
            </Feld>
            <div className="grid grid-cols-2 gap-3">
              <Feld label="Intervall">
                {(p) => <input {...p} type="number" min={1} value={intervallWert} onChange={(e) => setIntervallWert(e.target.value)} className={FELD_KLASSE} />}
              </Feld>
              <Feld label="Einheit">
                {(p) => (
                  <Select {...p} value={intervallEinheit} onChange={(e) => setIntervallEinheit(e.target.value as PruefzyklusEinheit)}>
                    {Object.entries(EINHEIT_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                )}
              </Feld>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={createMutation.isPending} className="btn-ap-primary px-4 py-2 text-sekundaer font-semibold max-md:min-h-[44px] max-md:w-full">              Anlegen
            </button>
            </div>
          </form>
        </AnlegenPanel>

        {(pruefzyklen ?? []).length === 0 ? (
          <p className="text-sekundaer text-label2">Keine Prüfzyklen erfasst.</p>
        ) : (
          <div className="divide-y-[0.5px] divide-sep">
            {pruefzyklen!.map((z) => (
              <div key={z.id} className="py-3">
                <div className="text-fliess font-medium text-label">{z.bezeichnung}</div>
                <div className="text-sekundaer text-label2">
                  Alle {z.intervall_wert} {EINHEIT_LABEL[z.intervall_einheit]}
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className={`text-fliess font-medium ${faelligkeitsFarbe(z.naechste_pruefung_am.slice(0, 10))}`}>
                    Fällig:{" "}
                    {z.intervall_einheit === "stunde"
                      ? new Date(z.naechste_pruefung_am).toLocaleString("de-DE")
                      : new Date(z.naechste_pruefung_am).toLocaleDateString("de-DE")}
                  </span>
                  {kannVerwalten && (
                    <button
                      onClick={() => markiereGeprueftMutation.mutate(z.id)}
                      disabled={markiereGeprueftMutation.isPending}
                      className="btn-ap max-md:min-h-[44px] px-3 py-1 text-sekundaer font-semibold disabled:opacity-50"
                    >
                      Prüfung erfolgt (heute)
                    </button>
                  )}
                </div>
                {kannPapierkorbLoeschen && (
                  <div className="mt-2 flex justify-end">
                    <AktionsMenue
                      label="Weitere Aktionen"
                      touch
                      eintraege={[
                        {
                          label: "Prüfzyklus löschen",
                          icon: Trash2,
                          destruktiv: true,
                          disabled: deletePruefzyklusMutation.isPending,
                          onClick: async () => {
                            if (await bestaetigen({ titel: `Prüfzyklus "${z.bezeichnung}" löschen?`, bestaetigenLabel: "Löschen" })) {
                              deletePruefzyklusMutation.mutate(z.id);
                            }
                          },
                        },
                      ]}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Karte>
      )}

      {profil.objekttyp !== "kundenanlage" && fahrzeugeAktiv && (
        <Karte titel="Inventur">
          {!inventurzyklus ? (
            kannVerwalten ? (
              <div className="space-y-2 card-ap p-3">
                <p className="text-sekundaer text-label2">
                  Noch kein Inventurzyklus für diesen Lagerort eingerichtet.
                </p>
                <div className="flex items-center gap-2">
                  <label htmlFor={`${uid}-1`} className="text-sekundaer text-label2">Intervall (Tage)</label>
                  <input id={`${uid}-1`}
                    type="number"
                    min={1}
                    value={inventurIntervallTage}
                    onChange={(e) => setInventurIntervallTage(e.target.value)}
                    className="w-20 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1 text-zeile text-label"
                  />
                  <button
                    disabled={inventurAnlegenMutation.isPending}
                    onClick={() => inventurAnlegenMutation.mutate()}
                    className="btn-touch ml-auto rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
                  >
                    Einrichten
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sekundaer text-label2">Kein Inventurzyklus eingerichtet.</p>
            )
          ) : (
            <div className="card-ap p-3">
              <div className="flex items-center justify-between">
                <span className={`text-fliess font-medium ${faelligkeitsFarbe(inventurzyklus.naechste_inventur_am)}`}>
                  Fällig: {new Date(inventurzyklus.naechste_inventur_am).toLocaleDateString("de-DE")}
                </span>
                {!inventurzyklus.aktiv && (
                  <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta text-label">
                    pausiert
                  </span>
                )}
              </div>
              {inventurzyklus.letzte_inventur_am && (
                <p className="mt-1 text-sekundaer text-label2">
                  Zuletzt durchgeführt: {new Date(inventurzyklus.letzte_inventur_am).toLocaleDateString("de-DE")}
                </p>
              )}
              {kannVerwalten && (
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={() => inventurDurchgefuehrtMutation.mutate()}
                    disabled={inventurDurchgefuehrtMutation.isPending || !inventurzyklus.aktiv}
                    className="btn-ap max-md:min-h-[44px] flex-1 px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
                  >
                    Inventur durchgeführt (heute)
                  </button>
                  <button
                    onClick={() => inventurAktivMutation.mutate()}
                    disabled={inventurAktivMutation.isPending}
                    className="btn-ap max-md:min-h-[44px] flex-1 px-3 py-1.5 text-sekundaer font-semibold disabled:opacity-50"
                  >
                    {inventurzyklus.aktiv ? "Deaktivieren" : "Reaktivieren"}
                  </button>
                </div>
              )}
              {kannPapierkorbLoeschen && (
                <div className="mt-2 flex justify-end">
                  <AktionsMenue
                    label="Weitere Aktionen"
                    touch
                    eintraege={[
                      {
                        label: "Inventurzyklus löschen",
                        icon: Trash2,
                        destruktiv: true,
                        disabled: deleteInventurzyklusMutation.isPending,
                        onClick: async () => {
                          if (await bestaetigen({ titel: "Inventurzyklus löschen?", bestaetigenLabel: "Löschen" })) {
                            deleteInventurzyklusMutation.mutate();
                          }
                        },
                      },
                    ]}
                  />
                </div>
              )}
            </div>
          )}
        </Karte>
      )}
    </div>
  );
}
