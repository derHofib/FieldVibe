import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Mail, Plug, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";

import { integrationenApi, mandantEinstellungenApi } from "../../api/endpoints";
import { AktionsMenue } from "../../components/AktionsMenue";
import { DatevSection } from "../../components/DatevSection";
import { ErloeskontenSection } from "../../components/ErloeskontenSection";
import { MfaPflichtSection } from "../../components/MfaPflichtSection";
import { PortalVerbraucherschutzSection } from "../../components/PortalVerbraucherschutzSection";
import type { MandantEinstellungen, MandantIntegration } from "../../types";
import { E_RECHNUNG_MODI, type ERechnungModus, eRechnungModus } from "../../utils/eRechnungVersand";
import { istHttpUrl } from "../../utils/rechtliches";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { DetailSkeleton } from "../../components/Skeleton";
import { Select } from "../../components/apple/Select";
import { Karte } from "../../components/apple/Karte";
import { istOfficeHost } from "../../office/hostname";
import { SeitenKopf } from "../../office/OfficeUi";
import { Reiter, reiterId } from "../../office/Reiter";

function FirmenprofilSection({ einstellungen }: { einstellungen: MandantEinstellungen }) {
  const queryClient = useQueryClient();
  const fd = einstellungen.firmendaten;
  const [strasse, setStrasse] = useState(fd.adresse?.strasse ?? "");
  const [plz, setPlz] = useState(fd.adresse?.plz ?? "");
  const [ort, setOrt] = useState(fd.adresse?.ort ?? "");
  const [land, setLand] = useState(fd.adresse?.land ?? "DE");
  const [telefon, setTelefon] = useState(fd.telefon ?? "");
  const [email, setEmail] = useState(fd.email ?? "");
  const [website, setWebsite] = useState(fd.website ?? "");
  const [bankName, setBankName] = useState(fd.bank_name ?? "");
  const [iban, setIban] = useState(fd.iban ?? "");
  const [bic, setBic] = useState(fd.bic ?? "");
  const [geschaeftsfuehrung, setGeschaeftsfuehrung] = useState(fd.geschaeftsfuehrung ?? "");
  const [handelsregister, setHandelsregister] = useState(fd.handelsregister ?? "");
  const [ustIdnr, setUstIdnr] = useState(fd.ust_idnr ?? "");
  const [steuernummer, setSteuernummer] = useState(fd.steuernummer ?? "");
  const [istKleinunternehmer, setIstKleinunternehmer] = useState(fd.ist_kleinunternehmer ?? false);
  const [eRechnungModusWahl, setERechnungModusWahl] = useState<ERechnungModus>(eRechnungModus(fd));
  const [privatkundenHinweise, setPrivatkundenHinweise] = useState(fd.privatkunden_hinweise ?? true);
  const [impressumUrl, setImpressumUrl] = useState(fd.impressum_url ?? "");
  const [datenschutzUrl, setDatenschutzUrl] = useState(fd.datenschutz_url ?? "");
  const impressumUrlFehlt = impressumUrl.trim() !== "" && !istHttpUrl(impressumUrl);
  const datenschutzUrlFehlt = datenschutzUrl.trim() !== "" && !istHttpUrl(datenschutzUrl);

  const { data: logoUrl } = useQuery({
    queryKey: ["mandant-logo-url"],
    queryFn: mandantEinstellungenApi.logoUrl,
  });

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      mandantEinstellungenApi.firmendatenSpeichern({
        // Unbekannte/anderswo gepflegte Keys (z. B. buchhaltung) bleiben erhalten.
        ...fd,
        adresse: { strasse, plz, ort, land },
        telefon,
        email,
        website,
        bank_name: bankName,
        iban,
        bic,
        geschaeftsfuehrung,
        handelsregister,
        ust_idnr: ustIdnr,
        steuernummer,
        ist_kleinunternehmer: istKleinunternehmer,
        e_rechnung_modus: eRechnungModusWahl,
        e_rechnung_aktiv: eRechnungModusWahl !== "aus",
        privatkunden_hinweise: privatkundenHinweise,
        impressum_url: impressumUrl.trim(),
        datenschutz_url: datenschutzUrl.trim(),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandant-einstellungen"] }),
  });

  const logoUploadMutation = useMutation({
    meta: { erfolg: "Hochgeladen" },
    mutationFn: (file: File) => mandantEinstellungenApi.logoUpload(file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mandant-einstellungen"] });
      queryClient.invalidateQueries({ queryKey: ["mandant-logo-url"] });
    },
  });

  const logoRemoveMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => mandantEinstellungenApi.logoRemove(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mandant-einstellungen"] });
      queryClient.invalidateQueries({ queryKey: ["mandant-logo-url"] });
    },
  });

  const inputClass =
    "border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-fliess text-label";

  const office = istOfficeHost();
  const feld = (
    label: string,
    wert: string,
    setze: (v: string) => void,
    opts: { platzhalter?: string; breit?: boolean; maxLength?: number; gross?: boolean } = {},
  ) => (
    <Eingabe
      label={label}
      wert={wert}
      onChange={(v) => setze(opts.gross ? v.toUpperCase() : v)}
      platzhalter={opts.platzhalter ?? label}
      breit={opts.breit}
      maxLength={opts.maxLength}
    />
  );

  const logoBereich = (
    <div className="flex items-center gap-3">
      {logoUrl?.url ? (
        <img src={logoUrl.url} alt="Firmenlogo" className="h-12 max-w-[160px] object-contain" />
      ) : (
        <span className="text-sekundaer text-label2">Kein Logo hinterlegt</span>
      )}
      <label className="btn-touch cursor-pointer btn-ap px-3 py-1.5 text-sekundaer font-medium">
        Logo hochladen
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) logoUploadMutation.mutate(file);
            e.target.value = "";
          }}
        />
      </label>
      {einstellungen.logo_object_key && (
        <button
          onClick={() => logoRemoveMutation.mutate()}
          disabled={logoRemoveMutation.isPending}
          className="btn-touch text-sekundaer font-medium text-st-fehlt disabled:opacity-50 "
        >
          Entfernen
        </button>
      )}
    </div>
  );

  const rechtstexte = (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <div>
        <label htmlFor="firma-impressum-url" className="mb-1 block text-sekundaer font-medium text-label2">
          Impressum-URL
        </label>
        <input
          id="firma-impressum-url"
          type="url"
          inputMode="url"
          value={impressumUrl}
          onChange={(e) => setImpressumUrl(e.target.value)}
          placeholder="https://"
          aria-invalid={impressumUrlFehlt}
          aria-describedby="firma-rechtstext-hilfe"
          className={`w-full ${inputClass}`}
        />
        {impressumUrlFehlt && (
          <p role="alert" className="mt-1 text-sekundaer text-st-fehlt">
            Bitte eine URL mit http:// oder https:// angeben.
          </p>
        )}
      </div>
      <div>
        <label htmlFor="firma-datenschutz-url" className="mb-1 block text-sekundaer font-medium text-label2">
          Datenschutz-URL
        </label>
        <input
          id="firma-datenschutz-url"
          type="url"
          inputMode="url"
          value={datenschutzUrl}
          onChange={(e) => setDatenschutzUrl(e.target.value)}
          placeholder="https://"
          aria-invalid={datenschutzUrlFehlt}
          aria-describedby="firma-rechtstext-hilfe"
          className={`w-full ${inputClass}`}
        />
        {datenschutzUrlFehlt && (
          <p role="alert" className="mt-1 text-sekundaer text-st-fehlt">
            Bitte eine URL mit http:// oder https:// angeben.
          </p>
        )}
      </div>
      <p id="firma-rechtstext-hilfe" className="text-sekundaer text-label2 sm:col-span-2">
        Leer lassen = automatische Platzhalter-Seite mit deinen Firmendaten
      </p>
    </div>
  );

  const rechnungsoptionen = (
    <>
      <label className="flex items-center gap-2 text-fliess text-label">
        <input
          type="checkbox"
          checked={istKleinunternehmer}
          onChange={(e) => setIstKleinunternehmer(e.target.checked)}
        />
        Kleinunternehmer nach § 19 UStG (keine Umsatzsteuer auf Rechnungen)
      </label>

      <fieldset className="space-y-1.5">
        <legend className="text-fliess font-medium text-label">E-Rechnung (XRechnung / ZUGFeRD)</legend>
        <p className="text-sekundaer text-label2">
          Rechnungen werden beim Versand mit eingebetteter bzw. beiliegender E-Rechnungs-XML erzeugt, sobald alle
          Pflichtangaben vorhanden sind. Fehlen Angaben, ist der Versand gesperrt und die Meldung nennt, was fehlt.
          Kunden mit Leitweg-ID (Behörden) bekommen eine XRechnung, alle anderen ZUGFeRD.
        </p>
        {E_RECHNUNG_MODI.map((o) => (
          <label key={o.wert} className="flex items-start gap-2 text-fliess text-label">
            <input
              type="radio"
              name="e-rechnung-modus"
              className="mt-0.5 accent-tint"
              value={o.wert}
              checked={eRechnungModusWahl === o.wert}
              onChange={() => setERechnungModusWahl(o.wert)}
            />
            <span>
              {o.label}
              <span className="mt-0.5 block text-sekundaer text-label2">{o.hinweis}</span>
            </span>
          </label>
        ))}
        {eRechnungModusWahl !== "aus" && (
          <p className="text-sekundaer text-label2">
            Für die XRechnung zusätzlich nötig: Telefon, E-Mail und IBAN oben sowie die Leitweg-ID am Kunden.
          </p>
        )}
      </fieldset>

      <label className="flex items-start gap-2 text-fliess text-label">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={privatkundenHinweise}
          onChange={(e) => setPrivatkundenHinweise(e.target.checked)}
        />
        <span>
          Hinweise für Privatkunden auf Rechnungen
          <span className="mt-0.5 block text-sekundaer text-label2">
            Aufbewahrungspflicht von zwei Jahren (§ 14 Abs. 4 Nr. 9 UStG) und – wenn die Positionen aus Zeiterfassung
            und Material stammen – der Ausweis der Arbeitskosten für die Steuerermäßigung nach § 35a EStG.
          </span>
        </span>
      </label>
    </>
  );

  const speichern = (
    <div className={`flex items-center gap-2 ${office ? "sticky bottom-0 -mx-5 -mb-5 justify-end border-t border-sep bg-panel px-5 py-3" : ""}`}>
      <button
        onClick={() => speichernMutation.mutate()}
        disabled={speichernMutation.isPending || impressumUrlFehlt || datenschutzUrlFehlt}
        className="btn-touch rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
      >
        Speichern
      </button>
      {speichernMutation.isSuccess && <span className="text-sekundaer text-st-erledigt ">Gespeichert.</span>}
    </div>
  );

  // Office: eine Karte je Themenblock, zweispaltige Felder, Speichern-Leiste unten (Zielbild office-firmendaten).
  if (office) {
    return (
      <div>
        <div className="max-w-[860px] space-y-4 pb-5">
        <Karte titel="Unternehmen">
          <p className="mb-3 text-sekundaer text-label2">Erscheint auf Angeboten, Rechnungen und im Kundenportal.</p>
          <div className="mb-4">{logoBereich}</div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
            {feld("Straße und Hausnummer", strasse, setStrasse, { platzhalter: "Straße, Nr.", breit: true })}
            {feld("PLZ", plz, setPlz)}
            {feld("Ort", ort, setOrt)}
            {feld("Land", land, setLand, { platzhalter: "z. B. DE", maxLength: 2, gross: true })}
            {feld("Geschäftsführung", geschaeftsfuehrung, setGeschaeftsfuehrung)}
            {feld("Handelsregister", handelsregister, setHandelsregister)}
            {feld("Telefon", telefon, setTelefon)}
            {feld("E-Mail", email, setEmail)}
            {feld("Website", website, setWebsite, { breit: true })}
          </div>
        </Karte>
        <Karte titel="Steuer und Bank">
          <p className="mb-3 text-sekundaer text-label2">Pflichtangaben für E-Rechnungen (XRechnung, ZUGFeRD).</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
            {feld("USt-IdNr.", ustIdnr, setUstIdnr)}
            {feld("Steuernummer", steuernummer, setSteuernummer, { platzhalter: "z. B. 215/5123/4567" })}
            {feld("Bank", bankName, setBankName)}
            {feld("IBAN", iban, setIban)}
            {feld("BIC", bic, setBic)}
          </div>
        </Karte>
        <Karte titel="Rechtstexte">{rechtstexte}</Karte>
        <Karte titel="Rechnungsoptionen">
          <div className="space-y-3">{rechnungsoptionen}</div>
        </Karte>
        </div>
        {speichern}
      </div>
    );
  }

  return (
    <div className="space-y-3 card-ap p-4">
      <div>
        <h2 className="flex items-center gap-1.5 text-fliess font-semibold text-label">
          <Building2 size={15} strokeWidth={2} className="text-label2" /> Firmenprofil
        </h2>
        <p className="mt-1 text-sekundaer text-label2">
          Diese Angaben erscheinen im Briefkopf und in der Fußzeile eurer Angebots-PDFs.
        </p>
      </div>

      {logoBereich}

      <input
        value={strasse}
        onChange={(e) => setStrasse(e.target.value)}
        placeholder="Straße, Nr."
        className={`w-full ${inputClass}`}
      />
      <div className="grid grid-cols-3 gap-2">
        <input value={plz} onChange={(e) => setPlz(e.target.value)} placeholder="PLZ" className={inputClass} />
        <input value={ort} onChange={(e) => setOrt(e.target.value)} placeholder="Ort" className={inputClass} />
        <input
          value={land}
          onChange={(e) => setLand(e.target.value.toUpperCase())}
          placeholder="Land (z.B. DE)"
          maxLength={2}
          className={inputClass}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input value={telefon} onChange={(e) => setTelefon(e.target.value)} placeholder="Telefon" className={inputClass} />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-Mail" className={inputClass} />
        <input
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          placeholder="Website"
          className={`col-span-2 ${inputClass}`}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank" className={inputClass} />
        <input value={iban} onChange={(e) => setIban(e.target.value)} placeholder="IBAN" className={inputClass} />
        <input value={bic} onChange={(e) => setBic(e.target.value)} placeholder="BIC" className={inputClass} />
        <input
          value={ustIdnr}
          onChange={(e) => setUstIdnr(e.target.value)}
          placeholder="USt-IdNr."
          className={inputClass}
        />
        <input
          value={geschaeftsfuehrung}
          onChange={(e) => setGeschaeftsfuehrung(e.target.value)}
          placeholder="Geschäftsführung"
          className={inputClass}
        />
        <input
          value={handelsregister}
          onChange={(e) => setHandelsregister(e.target.value)}
          placeholder="Handelsregister"
          className={inputClass}
        />
        <input
          value={steuernummer}
          onChange={(e) => setSteuernummer(e.target.value)}
          placeholder="Steuernummer"
          className={inputClass}
        />
      </div>

      {rechtstexte}
      {rechnungsoptionen}
      {speichern}
    </div>
  );
}

/** Beschriftetes Textfeld der Office-Firmendaten (Mockup `.fld`). Zweispaltig; `breit` belegt beide Spalten. */
function Eingabe({
  label,
  wert,
  onChange,
  platzhalter,
  breit = false,
  maxLength,
}: {
  label: string;
  wert: string;
  onChange: (v: string) => void;
  platzhalter?: string;
  breit?: boolean;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <div className={breit ? "col-span-2" : ""}>
      <label htmlFor={id} className="mb-1.5 block text-sekundaer font-medium text-label">
        {label}
      </label>
      <input
        id={id}
        value={wert}
        onChange={(e) => onChange(e.target.value)}
        placeholder={platzhalter}
        maxLength={maxLength}
        className="field-ap"
      />
    </div>
  );
}

function MahnwesenSection({ einstellungen }: { einstellungen: MandantEinstellungen }) {
  const queryClient = useQueryClient();
  const fd = einstellungen.firmendaten;
  const [mahnung1, setMahnung1] = useState(fd.mahnung_1_automatisch ?? false);
  const [mahnung2, setMahnung2] = useState(fd.mahnung_2_automatisch ?? false);
  const [mahnung3, setMahnung3] = useState(fd.mahnung_3_automatisch ?? false);

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      mandantEinstellungenApi.firmendatenSpeichern({
        mahnung_1_automatisch: mahnung1,
        mahnung_2_automatisch: mahnung2,
        mahnung_3_automatisch: mahnung3,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandant-einstellungen"] }),
  });

  return (
    <div className="space-y-2 card-ap p-4">
      <div>
        <h2 className="flex items-center gap-1.5 text-fliess font-semibold text-label">
          <Mail size={15} strokeWidth={2} className="text-st-fehlt" /> Mahnwesen
        </h2>
        <p className="mt-1 text-meta text-label2">
          Standard ist ein reiner interner Hinweis. Aktiviere hier je Mahnstufe, dass die Mahnung
          automatisch per E-Mail an den Kunden geschickt wird (inkl. Verzugszinsen).
        </p>
      </div>
      <label className="flex items-center gap-2 text-fliess text-label">
        <input type="checkbox" checked={mahnung1} onChange={(e) => setMahnung1(e.target.checked)} />
        1. Mahnung automatisch versenden
      </label>
      <label className="flex items-center gap-2 text-fliess text-label">
        <input type="checkbox" checked={mahnung2} onChange={(e) => setMahnung2(e.target.checked)} />
        2. Mahnung automatisch versenden
      </label>
      <label className="flex items-center gap-2 text-fliess text-label">
        <input type="checkbox" checked={mahnung3} onChange={(e) => setMahnung3(e.target.checked)} />
        3. Mahnung automatisch versenden
      </label>
      <div className="flex items-center gap-2">
        <button
          onClick={() => speichernMutation.mutate()}
          disabled={speichernMutation.isPending}
          className="btn-touch rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
        >
          Speichern
        </button>
        {speichernMutation.isSuccess && (
          <span className="text-sekundaer text-st-erledigt ">Gespeichert.</span>
        )}
      </div>
    </div>
  );
}

function WiedervorlageSection({ einstellungen }: { einstellungen: MandantEinstellungen }) {
  const queryClient = useQueryClient();
  const [tage, setTage] = useState(einstellungen.wiedervorlage_standard_tage?.toString() ?? "");

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      mandantEinstellungenApi.update({
        wiedervorlage_standard_tage: tage === "" ? null : Number(tage),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandant-einstellungen"] }),
  });

  return (
    <div className="card-ap p-4">
      <h2 className="mb-1 text-fliess font-semibold text-label">
        Wiedervorlage-Standardfrist
      </h2>
      <p className="mb-2 text-sekundaer text-label2">
        Vorschlag (in Tagen), wenn ein Vorgang auf "Wartet auf Kunde" gesetzt wird – pro Vorgang
        beim Setzen weiterhin änderbar.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={1}
          placeholder={einstellungen.effektive_wiedervorlage_standard_tage.toString()}
          value={tage}
          onChange={(e) => setTage(e.target.value)}
          className="btn-touch w-24 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <span className="text-sekundaer text-label2">Tage</span>
        <button
          onClick={() => speichernMutation.mutate()}
          disabled={speichernMutation.isPending}
          className="btn-touch rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
        >
          Speichern
        </button>
        {speichernMutation.isSuccess && (
          <span className="text-sekundaer text-st-erledigt ">Gespeichert.</span>
        )}
      </div>
    </div>
  );
}

function VorOrtAnonymisierungSection({ einstellungen }: { einstellungen: MandantEinstellungen }) {
  const queryClient = useQueryClient();
  const [monate, setMonate] = useState((einstellungen.vor_ort_kontakte_anonymisieren_monate ?? 12).toString());
  const zahl = Number(monate);
  const gueltig = Number.isInteger(zahl) && zahl >= 3 && zahl <= 60;

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () => mandantEinstellungenApi.update({ vor_ort_kontakte_anonymisieren_monate: zahl }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandant-einstellungen"] }),
  });

  return (
    <div className="card-ap p-4">
      <h2 className="mb-1 text-fliess font-semibold text-label">Kontakte vor Ort anonymisieren nach</h2>
      <p className="mb-2 text-sekundaer text-label2">
        Monate nach dem letzten Einsatz, nach denen Name, Telefon, E-Mail und Hinweis eines Kontakts vor Ort gelöscht werden
        (3 bis 60). Kontakte an offenen Aufträgen bleiben erhalten.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={3}
          max={60}
          aria-label="Monate bis zur Anonymisierung"
          aria-invalid={!gueltig}
          value={monate}
          onChange={(e) => setMonate(e.target.value)}
          className="btn-touch w-24 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <span className="text-sekundaer text-label2">Monate</span>
        <button
          onClick={() => speichernMutation.mutate()}
          disabled={!gueltig || speichernMutation.isPending}
          className="btn-touch rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
        >
          Speichern
        </button>
      </div>
      {!gueltig && (
        <p role="alert" className="mt-1 text-sekundaer text-st-fehlt">
          Bitte eine ganze Zahl zwischen 3 und 60 eingeben.
        </p>
      )}
    </div>
  );
}

const FAHRZEIT_ABRECHNUNG_LABEL: Record<MandantEinstellungen["fahrzeit_abrechnung"], string> = {
  keine: "Nicht abrechnen",
  zeit: "Nach Zeit (Std.)",
  km: "Nach km",
  zeit_und_km: "Zeit und km",
};

// Fahrzeit-Abrechnung (Stufe 4, docs/konzepte/ZEITERFASSUNG.md Abschnitt
// 5.3/8) -- steuert die "Fahrzeit"/"Fahrtkosten"-Rechnungsvorschläge am
// Vorgang. km_satz_netto bleibt wirkungslos, solange fahrzeit_abrechnung
// "keine" oder "zeit" ist, fahrzeit_satz_netto solange es "keine" oder "km"
// ist -- beide werden unabhängig davon gespeichert.
function FahrzeitAbrechnungSection({ einstellungen }: { einstellungen: MandantEinstellungen }) {
  const queryClient = useQueryClient();
  const [modus, setModus] = useState(einstellungen.fahrzeit_abrechnung);
  const [kmSatz, setKmSatz] = useState(einstellungen.km_satz_netto ?? "");
  const [fahrzeitSatz, setFahrzeitSatz] = useState(einstellungen.fahrzeit_satz_netto ?? "");

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      mandantEinstellungenApi.update({
        fahrzeit_abrechnung: modus,
        km_satz_netto: kmSatz === "" ? null : kmSatz,
        fahrzeit_satz_netto: fahrzeitSatz === "" ? null : fahrzeitSatz,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandant-einstellungen"] }),
  });

  return (
    <div className="card-ap p-4">
      <h2 className="mb-1 text-fliess font-semibold text-label">Fahrzeit-Abrechnung</h2>
      <p className="mb-2 text-meta text-label2">
        Steuert, ob und wie Fahrzeit-Einträge (Kategorie "Fahrzeit") als zusätzliche
        Rechnungsvorschläge "Fahrzeit"/"Fahrtkosten" am Vorgang erscheinen.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          className="w-auto"
          value={modus}
          onChange={(e) => setModus(e.target.value as MandantEinstellungen["fahrzeit_abrechnung"])}
          groesse="kompakt"
        >
          {Object.entries(FAHRZEIT_ABRECHNUNG_LABEL).map(([wert, label]) => (
            <option key={wert} value={wert}>
              {label}
            </option>
          ))}
        </Select>
        {(modus === "zeit" || modus === "zeit_und_km") && (
          <label className="flex items-center gap-1.5 text-sekundaer text-label2">
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="55,00"
              value={fahrzeitSatz}
              onChange={(e) => setFahrzeitSatz(e.target.value)}
              aria-label="Fahrzeit-Satz (€/Std, netto)"
              className="btn-touch w-24 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            € netto / Std Fahrzeit
          </label>
        )}
        {(modus === "km" || modus === "zeit_und_km") && (
          <label className="flex items-center gap-1.5 text-sekundaer text-label2">
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="0,30"
              value={kmSatz}
              onChange={(e) => setKmSatz(e.target.value)}
              className="btn-touch w-24 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            € netto / km
          </label>
        )}
        <button
          onClick={() => speichernMutation.mutate()}
          disabled={speichernMutation.isPending}
          className="btn-touch rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
        >
          Speichern
        </button>
        {speichernMutation.isSuccess && <span className="text-sekundaer text-st-erledigt">Gespeichert.</span>}
      </div>
    </div>
  );
}

function SmtpZeile({ integration }: { integration: MandantIntegration }) {
  const bestaetigen = useBestaetigung();
  const queryClient = useQueryClient();
  const [host, setHost] = useState(String(integration.config.host ?? ""));
  const [port, setPort] = useState(String(integration.config.port ?? "587"));
  const [user, setUser] = useState(String(integration.config.user ?? ""));
  const [fromAddress, setFromAddress] = useState(String(integration.config.from_address ?? ""));
  const [secret, setSecret] = useState("");

  const updateMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (body: { config?: Record<string, unknown>; secret?: string | null; aktiv?: boolean }) =>
      integrationenApi.update(integration.id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["integrationen"] }),
  });

  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => integrationenApi.delete(integration.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["integrationen"] }),
  });

  return (
    <div className="space-y-2 card-ap p-4">
      <div className="flex items-center justify-between">
        <span className="text-fliess font-semibold text-label">SMTP (E-Mail-Versand)</span>
        <span
          className={`rounded-full px-2 py-0.5 text-meta font-semibold ${
            integration.aktiv
              ? "bg-st-erledigt-bg text-st-erledigt  "
              : "bg-fill text-label2 "
          }`}
        >
          {integration.aktiv ? "Aktiv" : "Inaktiv"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="Host"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={port}
          onChange={(e) => setPort(e.target.value)}
          placeholder="Port"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={user}
          onChange={(e) => setUser(e.target.value)}
          placeholder="Benutzername"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={fromAddress}
          onChange={(e) => setFromAddress(e.target.value)}
          placeholder="Absender-Adresse"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
      </div>
      <input
        type="password"
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
        placeholder={integration.hat_secret ? "Passwort (gesetzt, zum Ändern eingeben)" : "Passwort"}
        className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
      />

      <div className="flex gap-2">
        <button
          onClick={() =>
            updateMutation.mutate({
              config: { host, port: Number(port) || port, user, from_address: fromAddress },
              ...(secret ? { secret } : {}),
            })
          }
          disabled={updateMutation.isPending}
          className="btn-touch flex-1 rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
        >
          Speichern
        </button>
        <button
          onClick={() => updateMutation.mutate({ aktiv: !integration.aktiv })}
          disabled={updateMutation.isPending}
          className="btn-touch rounded-md bg-fill px-3 py-1.5 text-sekundaer font-medium text-label disabled:opacity-50 "
        >
          {integration.aktiv ? "Deaktivieren" : "Aktivieren"}
        </button>
        <AktionsMenue
          label="Weitere Aktionen"
          touch
          eintraege={[
            {
              label: "SMTP-Integration löschen",
              icon: Trash2,
              destruktiv: true,
              disabled: deleteMutation.isPending,
              onClick: async () => {
                if (await bestaetigen({ titel: "SMTP-Integration löschen?", bestaetigenLabel: "Löschen" })) deleteMutation.mutate();
              },
            },
          ]}
        />
      </div>
    </div>
  );
}

function ImapZeile({ integration }: { integration: MandantIntegration }) {
  const bestaetigen = useBestaetigung();
  const queryClient = useQueryClient();
  const [host, setHost] = useState(String(integration.config.host ?? ""));
  const [port, setPort] = useState(String(integration.config.port ?? "993"));
  const [user, setUser] = useState(String(integration.config.user ?? ""));
  const [mailbox, setMailbox] = useState(String(integration.config.mailbox ?? "INBOX"));
  const [secret, setSecret] = useState("");

  const updateMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (body: { config?: Record<string, unknown>; secret?: string | null; aktiv?: boolean }) =>
      integrationenApi.update(integration.id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["integrationen"] }),
  });

  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => integrationenApi.delete(integration.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["integrationen"] }),
  });

  return (
    <div className="space-y-2 card-ap p-4">
      <div className="flex items-center justify-between">
        <span className="text-fliess font-semibold text-label">
          IMAP (Rechnungseingang-Import)
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-meta font-semibold ${
            integration.aktiv
              ? "bg-st-erledigt-bg text-st-erledigt  "
              : "bg-fill text-label2 "
          }`}
        >
          {integration.aktiv ? "Aktiv" : "Inaktiv"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="Host"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={port}
          onChange={(e) => setPort(e.target.value)}
          placeholder="Port"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={user}
          onChange={(e) => setUser(e.target.value)}
          placeholder="Postfach-Adresse"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
        <input
          value={mailbox}
          onChange={(e) => setMailbox(e.target.value)}
          placeholder="Ordner (z.B. INBOX)"
          className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
      </div>
      <input
        type="password"
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
        placeholder={integration.hat_secret ? "Passwort (gesetzt, zum Ändern eingeben)" : "Passwort"}
        className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
      />

      <div className="flex gap-2">
        <button
          onClick={() =>
            updateMutation.mutate({
              config: { host, port: Number(port) || port, user, mailbox },
              ...(secret ? { secret } : {}),
            })
          }
          disabled={updateMutation.isPending}
          className="btn-touch flex-1 rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
        >
          Speichern
        </button>
        <button
          onClick={() => updateMutation.mutate({ aktiv: !integration.aktiv })}
          disabled={updateMutation.isPending}
          className="btn-touch rounded-md bg-fill px-3 py-1.5 text-sekundaer font-medium text-label disabled:opacity-50 "
        >
          {integration.aktiv ? "Deaktivieren" : "Aktivieren"}
        </button>
        <AktionsMenue
          label="Weitere Aktionen"
          touch
          eintraege={[
            {
              label: "IMAP-Integration löschen",
              icon: Trash2,
              destruktiv: true,
              disabled: deleteMutation.isPending,
              onClick: async () => {
                if (await bestaetigen({ titel: "IMAP-Integration löschen?", bestaetigenLabel: "Löschen" })) deleteMutation.mutate();
              },
            },
          ]}
        />
      </div>
    </div>
  );
}

export function IntegrationenPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("587");
  const [user, setUser] = useState("");
  const [fromAddress, setFromAddress] = useState("");
  const [secret, setSecret] = useState("");

  const [showImapForm, setShowImapForm] = useState(false);
  const [imapHost, setImapHost] = useState("");
  const [imapPort, setImapPort] = useState("993");
  const [imapUser, setImapUser] = useState("");
  const [imapMailbox, setImapMailbox] = useState("INBOX");
  const [imapSecret, setImapSecret] = useState("");

  const { data: integrationen, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["integrationen"],
    queryFn: integrationenApi.list,
  });

  const { data: einstellungen } = useQuery({
    queryKey: ["mandant-einstellungen"],
    queryFn: mandantEinstellungenApi.get,
  });

  const [reiter, setReiter] = useState<"unternehmen" | "rechnung" | "integrationen" | "betrieb">("unternehmen");

  const schedulerMutation = useMutation({
    mutationFn: (stunde: number | null) => mandantEinstellungenApi.update({ scheduler_stunde_utc: stunde }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandant-einstellungen"] }),
  });

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      integrationenApi.create({
        typ: "smtp",
        config: { host, port: Number(port) || port, user, from_address: fromAddress },
        secret: secret || undefined,
      }),
    onSuccess: () => {
      setShowForm(false);
      setHost("");
      setPort("587");
      setUser("");
      setFromAddress("");
      setSecret("");
      queryClient.invalidateQueries({ queryKey: ["integrationen"] });
    },
  });

  const createImapMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      integrationenApi.create({
        typ: "imap",
        config: { host: imapHost, port: Number(imapPort) || imapPort, user: imapUser, mailbox: imapMailbox },
        secret: imapSecret || undefined,
      }),
    onSuccess: () => {
      setShowImapForm(false);
      setImapHost("");
      setImapPort("993");
      setImapUser("");
      setImapMailbox("INBOX");
      setImapSecret("");
      queryClient.invalidateQueries({ queryKey: ["integrationen"] });
    },
  });

  if (ladeFehler && !integrationen) return <FehlerZustand fehler={ladeFehler} was="Die Integrationen" zurueck onErneut={() => void neuLaden()} className="py-6" />;
  if (isLoading) return <DetailSkeleton />;

  const smtp = integrationen?.find((i) => i.typ === "smtp");
  const imap = integrationen?.find((i) => i.typ === "imap");

  if (istOfficeHost()) {
    const betriebsKarte = (
      <div className="max-w-[860px] space-y-4">
        {einstellungen && <MfaPflichtSection einstellungen={einstellungen} />}
        {einstellungen && <PortalVerbraucherschutzSection einstellungen={einstellungen} />}
      {einstellungen && (
      <div className="card-ap p-4">
        <h2 className="mb-1 text-fliess font-semibold text-label">
          Prüfzyklen-/Mahnwesen-Uhrzeit
        </h2>
        <p className="mb-2 text-meta text-label2">
          Uhrzeit (UTC), zu der der tägliche Hintergrund-Lauf für diesen Betrieb
          geprüfte/überfällige Vorgänge und Rechnungen bearbeitet.
        </p>
        <div className="flex items-center gap-2">
          <Select
            className="w-auto"
            value={einstellungen.scheduler_stunde_utc ?? ""}
            onChange={(e) =>
              schedulerMutation.mutate(e.target.value === "" ? null : Number(e.target.value))
            }
            groesse="kompakt"
          >
            <option value="">Standard ({einstellungen.effektive_scheduler_stunde_utc.toString().padStart(2, "0")}:00 UTC)</option>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {h.toString().padStart(2, "0")}:00 UTC
              </option>
            ))}
          </Select>
          {schedulerMutation.isPending && (
            <span className="text-sekundaer text-label2">Speichert…</span>
          )}
        </div>
      </div>
    )}
        {einstellungen && <WiedervorlageSection einstellungen={einstellungen} />}
        {einstellungen && <VorOrtAnonymisierungSection einstellungen={einstellungen} />}
        {einstellungen && <FahrzeitAbrechnungSection einstellungen={einstellungen} />}
      </div>
    );
    return (
      <div>
        <SeitenKopf titel="Firmendaten & Integrationen" />
        <Reiter
          ariaLabel="Bereiche"
          aktiv={reiter}
          onWechsel={setReiter}
          reiter={[
            { key: "unternehmen", label: "Unternehmen" },
            { key: "rechnung", label: "Rechnungsstellung" },
            { key: "integrationen", label: "Integrationen", zaehler: integrationen?.length ?? 0 },
            { key: "betrieb", label: "Betrieb und Sicherheit" },
          ]}
        />
        <div role="tabpanel" aria-labelledby={reiterId(reiter)}>
          {reiter === "unternehmen" && einstellungen && <FirmenprofilSection einstellungen={einstellungen} />}
          {reiter === "rechnung" && einstellungen && (
            <div className="max-w-[860px] space-y-4">
              <ErloeskontenSection einstellungen={einstellungen} />
              <DatevSection einstellungen={einstellungen} />
              <MahnwesenSection einstellungen={einstellungen} />
            </div>
          )}
          {reiter === "integrationen" && (
            <div className="max-w-[860px] space-y-4">
              <p className="text-sekundaer text-label2">
                SMTP wird für den "Passwort vergessen"-Link im Kundenportal genutzt. Ohne
                konfiguriertes SMTP kann ein Mitarbeiter das Passwort eines Kunden weiterhin
                direkt über den Kunden setzen.
              </p>

              {smtp ? (
                <SmtpZeile integration={smtp} />
              ) : showForm ? (
                <div className="space-y-2 card-ap p-4">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={host}
                      onChange={(e) => setHost(e.target.value)}
                      placeholder="Host"
                      className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                    <input
                      value={port}
                      onChange={(e) => setPort(e.target.value)}
                      placeholder="Port"
                      className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                    <input
                      value={user}
                      onChange={(e) => setUser(e.target.value)}
                      placeholder="Benutzername"
                      className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                    <input
                      value={fromAddress}
                      onChange={(e) => setFromAddress(e.target.value)}
                      placeholder="Absender-Adresse"
                      className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                  </div>
                  <input
                    type="password"
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    placeholder="Passwort"
                    className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                  />
                  <button
                    disabled={!host || !fromAddress || createMutation.isPending}
                    onClick={() => createMutation.mutate()}
                    className="btn-touch w-full rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
                  >
                    SMTP einrichten
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setShowForm(true)}
                  className="btn-touch w-full rounded-md bg-card py-2.5 text-sekundaer font-medium text-label shadow-xs dark:shadow-none dark:ring-1 "
                >
                  + SMTP einrichten
                </button>
              )}

              <p className="text-sekundaer text-label2">
                Mit einem IMAP-Postfach (z.B. rechnung@deine-domain.de) werden Rechnungs-E-Mails automatisch
                abgeholt: jeder PDF-Anhang landet als Entwurf im Rechnungseingang, den ein Mitarbeiter dort
                gegen den Beleg prüft und bestätigt.
              </p>

              {imap ? (
                <ImapZeile integration={imap} />
              ) : showImapForm ? (
                <div className="space-y-2 card-ap p-4">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={imapHost}
                      onChange={(e) => setImapHost(e.target.value)}
                      placeholder="Host"
                      className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                    <input
                      value={imapPort}
                      onChange={(e) => setImapPort(e.target.value)}
                      placeholder="Port"
                      className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                    <input
                      value={imapUser}
                      onChange={(e) => setImapUser(e.target.value)}
                      placeholder="Postfach-Adresse"
                      className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                    <input
                      value={imapMailbox}
                      onChange={(e) => setImapMailbox(e.target.value)}
                      placeholder="Ordner (z.B. INBOX)"
                      className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                  </div>
                  <input
                    type="password"
                    value={imapSecret}
                    onChange={(e) => setImapSecret(e.target.value)}
                    placeholder="Passwort"
                    className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                  />
                  <button
                    disabled={!imapHost || !imapUser || createImapMutation.isPending}
                    onClick={() => createImapMutation.mutate()}
                    className="btn-touch w-full rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
                  >
                    IMAP einrichten
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setShowImapForm(true)}
                  className="btn-touch w-full rounded-md bg-card py-2.5 text-sekundaer font-medium text-label shadow-xs dark:shadow-none dark:ring-1 "
                >
                  + IMAP einrichten
                </button>
              )}
            </div>
          )}
          {reiter === "betrieb" && betriebsKarte}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
        ← Zurück
      </button>
      <h1 className="flex items-center gap-1.5 text-titel-mobil font-bold text-label">
        <Plug size={19} strokeWidth={2} className="text-label2" /> Integrationen
      </h1>

      {einstellungen && <FirmenprofilSection einstellungen={einstellungen} />}
      {einstellungen && <MfaPflichtSection einstellungen={einstellungen} />}
      {einstellungen && <DatevSection einstellungen={einstellungen} />}
      {einstellungen && <PortalVerbraucherschutzSection einstellungen={einstellungen} />}
      {einstellungen && <ErloeskontenSection einstellungen={einstellungen} />}
      {einstellungen && <MahnwesenSection einstellungen={einstellungen} />}

      {einstellungen && (
        <div className="card-ap p-4">
          <h2 className="mb-1 text-fliess font-semibold text-label">
            Prüfzyklen-/Mahnwesen-Uhrzeit
          </h2>
          <p className="mb-2 text-meta text-label2">
            Uhrzeit (UTC), zu der der tägliche Hintergrund-Lauf für diesen Betrieb
            geprüfte/überfällige Vorgänge und Rechnungen bearbeitet.
          </p>
          <div className="flex items-center gap-2">
            <Select
              className="w-auto"
              value={einstellungen.scheduler_stunde_utc ?? ""}
              onChange={(e) =>
                schedulerMutation.mutate(e.target.value === "" ? null : Number(e.target.value))
              }
              groesse="kompakt"
            >
              <option value="">Standard ({einstellungen.effektive_scheduler_stunde_utc.toString().padStart(2, "0")}:00 UTC)</option>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {h.toString().padStart(2, "0")}:00 UTC
                </option>
              ))}
            </Select>
            {schedulerMutation.isPending && (
              <span className="text-sekundaer text-label2">Speichert…</span>
            )}
          </div>
        </div>
      )}

      {einstellungen && <WiedervorlageSection einstellungen={einstellungen} />}
      {einstellungen && <VorOrtAnonymisierungSection einstellungen={einstellungen} />}
      {einstellungen && <FahrzeitAbrechnungSection einstellungen={einstellungen} />}

      <p className="text-sekundaer text-label2">
        SMTP wird für den "Passwort vergessen"-Link im Kundenportal genutzt. Ohne
        konfiguriertes SMTP kann ein Mitarbeiter das Passwort eines Kunden weiterhin
        direkt über den Kunden setzen.
      </p>

      {smtp ? (
        <SmtpZeile integration={smtp} />
      ) : showForm ? (
        <div className="space-y-2 card-ap p-4">
          <div className="grid grid-cols-2 gap-2">
            <input
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="Host"
              className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            <input
              value={port}
              onChange={(e) => setPort(e.target.value)}
              placeholder="Port"
              className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            <input
              value={user}
              onChange={(e) => setUser(e.target.value)}
              placeholder="Benutzername"
              className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            <input
              value={fromAddress}
              onChange={(e) => setFromAddress(e.target.value)}
              placeholder="Absender-Adresse"
              className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <input
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder="Passwort"
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
          <button
            disabled={!host || !fromAddress || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="btn-touch w-full rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
          >
            SMTP einrichten
          </button>
        </div>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="btn-touch w-full rounded-md bg-card py-2.5 text-sekundaer font-medium text-label shadow-xs dark:shadow-none dark:ring-1 "
        >
          + SMTP einrichten
        </button>
      )}

      <p className="text-sekundaer text-label2">
        Mit einem IMAP-Postfach (z.B. rechnung@deine-domain.de) werden Rechnungs-E-Mails automatisch
        abgeholt: jeder PDF-Anhang landet als Entwurf im Rechnungseingang, den ein Mitarbeiter dort
        gegen den Beleg prüft und bestätigt.
      </p>

      {imap ? (
        <ImapZeile integration={imap} />
      ) : showImapForm ? (
        <div className="space-y-2 card-ap p-4">
          <div className="grid grid-cols-2 gap-2">
            <input
              value={imapHost}
              onChange={(e) => setImapHost(e.target.value)}
              placeholder="Host"
              className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            <input
              value={imapPort}
              onChange={(e) => setImapPort(e.target.value)}
              placeholder="Port"
              className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            <input
              value={imapUser}
              onChange={(e) => setImapUser(e.target.value)}
              placeholder="Postfach-Adresse"
              className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            <input
              value={imapMailbox}
              onChange={(e) => setImapMailbox(e.target.value)}
              placeholder="Ordner (z.B. INBOX)"
              className="border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <input
            type="password"
            value={imapSecret}
            onChange={(e) => setImapSecret(e.target.value)}
            placeholder="Passwort"
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
          <button
            disabled={!imapHost || !imapUser || createImapMutation.isPending}
            onClick={() => createImapMutation.mutate()}
            className="btn-touch w-full rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
          >
            IMAP einrichten
          </button>
        </div>
      ) : (
        <button
          onClick={() => setShowImapForm(true)}
          className="btn-touch w-full rounded-md bg-card py-2.5 text-sekundaer font-medium text-label shadow-xs dark:shadow-none dark:ring-1 "
        >
          + IMAP einrichten
        </button>
      )}
    </div>
  );
}
