import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { kundenApi } from "../../../api/endpoints";
import { ApiError } from "../../../api/client";
import { Karte } from "../../../components/apple/Karte";
import { ERechnungFelder, zeigeERechnungFelder } from "../../../components/kunde/ERechnungFelder";
import { SearchableSelect } from "../../../components/SearchableSelect";
import { FehlerMeldung } from "../../../components/Hinweiskasten";
import { Nachweis13bFeld, Nachweis13bStatus } from "../../../components/kunde/Nachweis13b";
import { validiereDebitorenkonto } from "../../../utils/datev";
import { E_RECHNUNG_FORMAT_KURZ, type ERechnungFormat, leitwegIdFehler } from "../../../utils/eRechnungVersand";
import type { Adresse, KundeRefKurz } from "../../../types";

function leereAdresse(adresse: Adresse | null): { strasse: string; plz: string; ort: string } {
  return { strasse: adresse?.strasse ?? "", plz: adresse?.plz ?? "", ort: adresse?.ort ?? "" };
}

export function Stammdaten({
  kundeId,
  adresse,
  notiz,
  typ,
  ustIdnr,
  ust13bBis,
  leitwegId,
  eRechnungFormat,
  debitorenkonto,
  kannVerwalten,
  verwaltetVon,
}: {
  kundeId: string;
  adresse: Adresse | null;
  notiz: string | null;
  typ: string | null;
  ustIdnr: string | null;
  ust13bBis: string | null;
  leitwegId: string | null;
  eRechnungFormat: ERechnungFormat | null;
  debitorenkonto: string | null;
  kannVerwalten: boolean;
  verwaltetVon?: KundeRefKurz | null;
}) {
  const queryClient = useQueryClient();
  const [bearbeiten, setBearbeiten] = useState(false);
  const [form, setForm] = useState(() => ({
    ...leereAdresse(adresse),
    notiz: notiz ?? "",
    ustIdnr: ustIdnr ?? "",
    ust13bBis: ust13bBis ?? "",
    leitwegId: leitwegId ?? "",
    eRechnungFormat: (eRechnungFormat ?? "") as ERechnungFormat | "",
    debitorenkonto: debitorenkonto ?? "",
    verwaltetVonId: verwaltetVon?.id ?? "",
  }));
  const { data: kundenListe } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list(), enabled: bearbeiten });
  const kontoFehler = validiereDebitorenkonto(form.debitorenkonto);
  const brauchtUstIdnr = typ === "gewerbe" || typ === "oeffentlich";

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      kundenApi.update(kundeId, {
        adresse:
          form.strasse || form.plz || form.ort
            ? { strasse: form.strasse || undefined, plz: form.plz || undefined, ort: form.ort || undefined }
            : null,
        notiz: form.notiz || null,
        ust_idnr: form.ustIdnr || null,
        ust_13b_nachweis_bis: form.ust13bBis || null,
        leitweg_id: form.leitwegId.trim() || null,
        e_rechnung_format: form.eRechnungFormat || null,
        debitorenkonto: form.debitorenkonto.trim() || null,
        verwaltet_von_kunde_id: form.verwaltetVonId || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["kunde-profil", kundeId] });
      queryClient.invalidateQueries({ queryKey: ["kunden"] });
      setBearbeiten(false);
    },
  });

  if (!bearbeiten) {
    const adressZeile = [adresse?.strasse, [adresse?.plz, adresse?.ort].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", ");
    const aktion = kannVerwalten ? (
      <button
        onClick={() => {
          setForm({
            ...leereAdresse(adresse),
            notiz: notiz ?? "",
            ustIdnr: ustIdnr ?? "",
            ust13bBis: ust13bBis ?? "",
            leitwegId: leitwegId ?? "",
            eRechnungFormat: (eRechnungFormat ?? "") as ERechnungFormat | "",
            debitorenkonto: debitorenkonto ?? "",
            verwaltetVonId: verwaltetVon?.id ?? "",
          });
          speichernMutation.reset();
          setBearbeiten(true);
        }}
        className="btn-touch text-sekundaer font-medium text-label hover:underline"
      >
        Bearbeiten
      </button>
    ) : undefined;
    const zeilen: [string, ReactNode][] = [
      ["Adresse", adressZeile || <span className="text-label2">Keine Adresse hinterlegt.</span>],
      ["Debitorenkonto", debitorenkonto || <span className="text-label2">wird beim ersten Export vergeben</span>],
      ...(brauchtUstIdnr
        ? ([
            ["USt-IdNr.", ustIdnr || <span className="text-label2">nicht hinterlegt</span>],
            ["§ 13b-Nachweis", <Nachweis13bStatus key="13b" bis={ust13bBis} />],
          ] as [string, ReactNode][])
        : []),
      ...(leitwegId || eRechnungFormat
        ? ([
            ["E-Rechnung", `${eRechnungFormat ? E_RECHNUNG_FORMAT_KURZ[eRechnungFormat] : "Format automatisch"}${leitwegId ? ` · Leitweg-ID ${leitwegId}` : ""}`],
          ] as [string, ReactNode][])
        : []),
    ];
    return (
      <Karte titel="Stammdaten" aktion={aktion}>
        <dl className="divide-y-[0.5px] divide-sep text-fliess">
          {zeilen.map(([label, wert]) => (
            <div key={label} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 py-2 first:pt-0 last:pb-0">
              <dt className="text-label3">{label}</dt>
              <dd className="text-label">{wert}</dd>
            </div>
          ))}
        </dl>
        {notiz && <p className="mt-3 border-t-[0.5px] border-sep pt-3 text-sekundaer text-label2">{notiz}</p>}
      </Karte>
    );
  }

  return (
    <div className="space-y-2 card-ap p-4">
      <h2 className="text-fliess font-semibold text-label2">Stammdaten bearbeiten</h2>
      <input
        value={form.strasse}
        onChange={(e) => setForm({ ...form, strasse: e.target.value })}
        placeholder="Straße + Hausnr."
        className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          value={form.plz}
          onChange={(e) => setForm({ ...form, plz: e.target.value })}
          placeholder="PLZ"
          className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={form.ort}
          onChange={(e) => setForm({ ...form, ort: e.target.value })}
          placeholder="Ort"
          className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
      </div>
      {brauchtUstIdnr && (
        <input
          value={form.ustIdnr}
          onChange={(e) => setForm({ ...form, ustIdnr: e.target.value })}
          placeholder="USt-IdNr."
          className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
      )}
      {brauchtUstIdnr && (
        <Nachweis13bFeld wert={form.ust13bBis} onChange={(ust13bBis) => setForm({ ...form, ust13bBis })} />
      )}
      {zeigeERechnungFelder(typ, form.leitwegId, form.eRechnungFormat) && (
        <ERechnungFelder
          leitwegId={form.leitwegId}
          format={form.eRechnungFormat}
          onChange={({ leitwegId: neueId, format }) => setForm({ ...form, leitwegId: neueId, eRechnungFormat: format })}
        />
      )}
      <div>
        <span className="mb-0.5 block text-sekundaer text-label2">Verwaltet von</span>
        <SearchableSelect
          value={form.verwaltetVonId}
          onChange={(verwaltetVonId) => {
            setForm({ ...form, verwaltetVonId });
            speichernMutation.reset();
          }}
          placeholder="Nicht verwaltet"
          options={[
            { value: "", label: "Nicht verwaltet" },
            ...(kundenListe ?? [])
              .filter((k) => k.id !== kundeId)
              .map((k) => ({ value: k.id, label: k.name, sublabel: k.kundennummer })),
          ]}
        />
        <p className="mt-0.5 text-sekundaer text-label2">
          Hausverwaltung dieses Kunden (z. B. bei einer WEG); sie kann dann als Auftraggeber die Rechnung an diesen Kunden richten.
        </p>
      </div>
      <div>
        <label htmlFor="kunde-debitorenkonto" className="mb-0.5 block text-sekundaer text-label2">
          Debitorenkonto (DATEV, optional)
        </label>
        <input
          id="kunde-debitorenkonto"
          value={form.debitorenkonto}
          onChange={(e) => {
            setForm({ ...form, debitorenkonto: e.target.value });
            speichernMutation.reset();
          }}
          inputMode="numeric"
          maxLength={9}
          placeholder="leer = automatisch beim ersten Export"
          aria-invalid={!!kontoFehler}
          className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile tabular-nums text-label"
        />
        {kontoFehler && (
          <p role="alert" className="mt-0.5 text-sekundaer text-st-fehlt">
            {kontoFehler}
          </p>
        )}
        <p className="mt-0.5 text-sekundaer text-label2">
          Nach dem ersten DATEV-Import nicht mehr ändern, sonst passen die Buchungen nicht mehr zum Personenkonto.
        </p>
      </div>
      <textarea
        value={form.notiz}
        onChange={(e) => setForm({ ...form, notiz: e.target.value })}
        placeholder="Notiz"
        rows={2}
        className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
      />
      {speichernMutation.isError && (
        <FehlerMeldung
          alsKasten
          meldung={speichernMutation.error instanceof ApiError ? speichernMutation.error.message : "Speichern fehlgeschlagen"}
        />
      )}
      <div className="flex gap-2">
        <button
          onClick={() => speichernMutation.mutate()}
          disabled={speichernMutation.isPending || leitwegIdFehler(form.leitwegId) !== null || !!kontoFehler}
          className="btn-touch flex-1 rounded-md btn-ap-primary py-2 text-sekundaer font-medium disabled:opacity-50"
        >
          Speichern
        </button>
        <button
          onClick={() => setBearbeiten(false)}
          className="btn-touch flex-1 rounded-md border border-sep py-2 text-sekundaer font-medium text-label "
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
}
