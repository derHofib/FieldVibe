import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";

import { ApiError } from "../../../api/client";
import { anlagenApi, anlagenFeldDefinitionenApi, standorteApi, vorgaengeApi } from "../../../api/endpoints";
import { AnlegenPanel } from "../../../components/AnlegenPanel";
import { SegmentedControl } from "../../../components/apple/SegmentedControl";
import { Sheet } from "../../../components/apple/Sheet";
import { Switch } from "../../../components/apple/Switch";
import { QrScanner } from "../../../components/QrScanner";
import { useToast } from "../../../components/Toast";
import { istOfficeHost } from "../../../office/hostname";
import { queueAnlageImVorgang } from "../../../offline/outbox";
import type { Standort, Vorgang, VorgangAnlage } from "../../../types";
import { AnlageNeuFormular, KEIN_STANDORT } from "./AnlageNeuFormular";
import { AnlageQrSuche } from "./AnlageQrSuche";
import { AnlageVorhandenListe } from "./AnlageVorhandenListe";
import {
  bodyNeu,
  felderFuerTyp,
  leereWerte,
  naechsteBezeichnung,
  stammdatenAusWerten,
  typVorschlaege as berechneTypVorschlaege,
  vorwerteText,
  werteAusAnlage,
  werteFuerNaechste,
  type AnlageFormWerte,
} from "./anlagenSerie";

export type AnlageModus = "neu" | "vorhanden" | "qr";

const FORM_ID = "anlage-im-vorgang-formular";

/** Neu anlegen / Vorhandene zuordnen / QR-Zuordnung bzw. Bearbeiten einer im Vorgang angelegten Anlage.
 * Office: Seitenpanel (AnlegenPanel), Feld-App: Bottom-Sheet mit fester Hauptaktion. */
export function AnlageImVorgangPanel({
  offen,
  onClose,
  vorgang,
  kundeName,
  standort,
  zugeordnet,
  startModus = "neu",
  bearbeiten = null,
}: {
  offen: boolean;
  onClose: () => void;
  vorgang: Pick<Vorgang, "id" | "kunde_id" | "standort_id" | "vorgangsnummer">;
  kundeName: string;
  /** Standort des Vorgangs, falls gesetzt. */
  standort?: Pick<Standort, "id" | "bezeichnung">;
  zugeordnet: VorgangAnlage[];
  startModus?: AnlageModus;
  /** Gesetzt = Bearbeiten-Modus für diese Anlage. */
  bearbeiten?: VorgangAnlage | null;
}) {
  if (!offen) return null;
  return (
    <PanelInhalt
      onClose={onClose}
      vorgang={vorgang}
      kundeName={kundeName}
      standort={standort}
      zugeordnet={zugeordnet}
      startModus={startModus}
      bearbeiten={bearbeiten}
    />
  );
}

function PanelInhalt({
  onClose,
  vorgang,
  kundeName,
  standort,
  zugeordnet,
  startModus,
  bearbeiten,
}: {
  onClose: () => void;
  vorgang: Pick<Vorgang, "id" | "kunde_id" | "standort_id" | "vorgangsnummer">;
  kundeName: string;
  standort?: Pick<Standort, "id" | "bezeichnung">;
  zugeordnet: VorgangAnlage[];
  startModus: AnlageModus;
  bearbeiten: VorgangAnlage | null;
}) {
  const office = istOfficeHost();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [modus, setModus] = useState<AnlageModus>(startModus);

  const vorgangHatStandort = !!vorgang.standort_id;
  // Im Bearbeiten-Modus ändert sich der Standort nicht; beim Neuanlegen nur, wenn der Vorgang keinen hat.
  const standortWaehlbar = !bearbeiten && !vorgangHatStandort;

  const { data: definitionen = [] } = useQuery({
    queryKey: ["anlagen-feld-definitionen"],
    queryFn: () => anlagenFeldDefinitionenApi.list(),
  });
  const { data: kundenAnlagen, isLoading: kundenAnlagenLaedt, isError: kundenAnlagenFehler } = useQuery({
    queryKey: ["anlagen", vorgang.kunde_id, "aktiv"],
    queryFn: () => anlagenApi.list(vorgang.kunde_id, undefined, true),
  });
  const { data: standorte = [] } = useQuery({
    queryKey: ["standorte", vorgang.kunde_id, "aktiv"],
    queryFn: () => standorteApi.list(vorgang.kunde_id, true),
    enabled: standortWaehlbar,
  });
  const waehlbareStandorte: Standort[] = standortWaehlbar ? standorte : [];

  // Vorschlag für die nächste Bezeichnung: fortlaufend nach der zuletzt in diesem Vorgang angelegten Anlage.
  const vorschlag = useMemo(() => {
    const letzte = [...zugeordnet]
      .filter((a) => a.erstellt_in_vorgang)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!letzte) return null;
    const next = naechsteBezeichnung(letzte.bezeichnung);
    return next === letzte.bezeichnung ? null : next;
  }, [zugeordnet]);

  const [werte, setWerte] = useState<AnlageFormWerte>(() =>
    bearbeiten ? werteAusAnlage(bearbeiten) : { ...leereWerte(), bezeichnung: vorschlag ?? "" },
  );
  const [bezeichnungHinweis, setBezeichnungHinweis] = useState<string | null>(
    !bearbeiten && vorschlag ? "Vorschlag: fortlaufend nach der zuletzt angelegten Anlage." : null,
  );
  const [standortWahl, setStandortWahl] = useState("");
  const [amVorgangSetzen, setAmVorgangSetzen] = useState(true);
  const [behalten, setBehalten] = useState(false);
  const [fehler, setFehler] = useState<{ bezeichnung?: string; standort?: string; allgemein?: string }>({});
  const [zuletztAngelegt, setZuletztAngelegt] = useState<string | null>(null);
  const [serieZaehler, setSerieZaehler] = useState(0);
  const seriennummerRef = useRef<HTMLInputElement>(null);
  const [zusatzPlatzhalter, setZusatzPlatzhalter] = useState<Record<string, string>>({});
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set());
  const [scanner, setScanner] = useState<null | "seriennummer" | "qr-neu" | "qr-suche">(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  // Eine Client-ID pro Anlage: schlägt Senden mit Netzfehler fehl, geht derselbe Versuch idempotent erneut raus.
  const versuchId = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    if (serieZaehler > 0) seriennummerRef.current?.focus();
  }, [serieZaehler]);

  const effektiveStandortWahl = standortWahl || (waehlbareStandorte.length === 1 ? waehlbareStandorte[0].id : "");
  const felder = felderFuerTyp(definitionen, werte.anlagentyp);
  const typVorschlaege = berechneTypVorschlaege(definitionen, kundenAnlagen ?? []);

  const standortName =
    standort?.bezeichnung ??
    (bearbeiten?.standort_id ? (standorte.find((s) => s.id === bearbeiten.standort_id)?.bezeichnung ?? "Standort") : null);

  function invalidieren() {
    queryClient.invalidateQueries({ queryKey: ["vorgang-anlagen", vorgang.id] });
    queryClient.invalidateQueries({ queryKey: ["vorgang", vorgang.id] });
    queryClient.invalidateQueries({ queryKey: ["vorgang-events", vorgang.id] });
    queryClient.invalidateQueries({ queryKey: ["outbox", vorgang.id] });
    queryClient.invalidateQueries({ queryKey: ["anlagen", vorgang.kunde_id] });
    queryClient.invalidateQueries({ queryKey: ["kunde-profil", vorgang.kunde_id] });
  }

  const neuMutation = useMutation({
    mutationFn: async (weiter: boolean) => {
      const standortBody =
        standortWaehlbar && effektiveStandortWahl && effektiveStandortWahl !== KEIN_STANDORT
          ? { standort_id: effektiveStandortWahl, standort_am_vorgang_setzen: amVorgangSetzen }
          : undefined;
      const body = bodyNeu(werte, felder, versuchId.current, standortBody);
      try {
        await vorgaengeApi.anlageNeu(vorgang.id, body);
        return { weiter, offline: false };
      } catch (err) {
        if (err instanceof ApiError) throw err; // echte Ablehnung, nicht in die Outbox
        await queueAnlageImVorgang(vorgang.id, body);
        return { weiter, offline: true };
      }
    },
    onSuccess: ({ weiter, offline }) => {
      invalidieren();
      versuchId.current = crypto.randomUUID();
      if (weiter) {
        setZuletztAngelegt(`${werte.bezeichnung.trim()} angelegt${offline ? ", wird synchronisiert" : ""}`);
        setSerieZaehler((n) => n + 1);
        setWerte(werteFuerNaechste(werte, felder));
        setZusatzPlatzhalter(vorwerteText(werte, felder));
        setBezeichnungHinweis(null);
        setFehler({});
      } else {
        toast.erfolg(offline ? "Anlage gespeichert, wird synchronisiert" : "Anlage angelegt");
        onClose();
      }
    },
    onError: (err) => setFehler({ allgemein: err instanceof ApiError ? err.message : "Speichern fehlgeschlagen." }),
  });

  const aendernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      vorgaengeApi.anlageAendern(vorgang.id, bearbeiten!.id, {
        bezeichnung: werte.bezeichnung.trim(),
        anlagentyp: werte.anlagentyp.trim() || null,
        hersteller: werte.hersteller.trim() || null,
        modell: werte.modell.trim() || null,
        seriennummer: werte.seriennummer.trim() || null,
        anschaffungsdatum: werte.anschaffungsdatum || null,
        notiz: werte.notiz.trim() || null,
        qr_code: werte.qr_code.trim() || null,
        stammdaten: stammdatenAusWerten(werte, felder),
      }),
    onSuccess: () => {
      invalidieren();
      onClose();
    },
    onError: (err) => setFehler({ allgemein: err instanceof ApiError ? err.message : "Speichern fehlgeschlagen." }),
  });

  const zuordnenMutation = useMutation({
    meta: { erfolg: "Zugeordnet" },
    mutationFn: (ids: string[]) => vorgaengeApi.anlagenHinzufuegen(vorgang.id, ids),
    onSuccess: () => {
      invalidieren();
      onClose();
    },
    onError: (err) =>
      setFehler({
        allgemein: err instanceof ApiError ? err.message : "Zuordnen fehlgeschlagen. Ohne Verbindung lässt sich nur eine neue Anlage erfassen.",
      }),
  });

  function pruefen(): boolean {
    const neu: typeof fehler = {};
    if (!werte.bezeichnung.trim()) neu.bezeichnung = "Bitte eine Bezeichnung eingeben.";
    if (standortWaehlbar && waehlbareStandorte.length > 1 && !effektiveStandortWahl)
      neu.standort = "Bitte einen Standort wählen oder „Kein Standort“.";
    setFehler(neu);
    return Object.keys(neu).length === 0;
  }

  function speichern(weiter: boolean) {
    if (!pruefen()) return;
    if (bearbeiten) aendernMutation.mutate();
    else neuMutation.mutate(weiter);
  }

  function formularAbsenden(e: FormEvent) {
    e.preventDefault();
    speichern(office && behalten);
  }

  const seriennummerHinweis = useMemo(() => {
    const sn = werte.seriennummer.trim().toLowerCase();
    if (!sn) return null;
    const treffer = zugeordnet.find((a) => a.id !== bearbeiten?.id && a.seriennummer?.trim().toLowerCase() === sn);
    return treffer ? `Diese Seriennummer hat schon ${treffer.bezeichnung}` : null;
  }, [werte.seriennummer, zugeordnet, bearbeiten]);

  const bereitsZugeordnet = useMemo(() => new Set(zugeordnet.map((a) => a.id)), [zugeordnet]);
  const vorhandene = (kundenAnlagen ?? []).filter((a) => a.aktiv && !bereitsZugeordnet.has(a.id));
  const anzahlGewaehlt = gewaehlt.size;
  const pending = neuMutation.isPending || aendernMutation.isPending || zuordnenMutation.isPending;

  function toggle(id: string) {
    setGewaehlt((alt) => {
      const neu = new Set(alt);
      if (!neu.delete(id)) neu.add(id);
      return neu;
    });
  }

  const titel = bearbeiten ? "Anlage bearbeiten" : office ? "Anlage anlegen" : "Anlage hinzufügen";
  const zuordnenLabel = anzahlGewaehlt > 0 ? `${anzahlGewaehlt} zuordnen` : "Zuordnen";

  const inhalt = (
    <div className="space-y-4 p-4 md:p-0 md:py-1">
      {office && !bearbeiten && (
        <p className="text-sekundaer text-label2">Wird automatisch dem Einsatz {vorgang.vorgangsnummer} zugeordnet.</p>
      )}
      {!bearbeiten && (
        <SegmentedControl<AnlageModus>
          ariaLabel="Anlage hinzufügen"
          wert={modus}
          onChange={(m) => {
            setModus(m);
            setFehler({});
          }}
          groesse={office ? "mobil" : "touch"}
          volleBreite
          optionen={[
            { wert: "neu", label: "Neu anlegen" },
            { wert: "vorhanden", label: "Vorhanden" },
            { wert: "qr", label: "QR" },
          ]}
        />
      )}

      {modus === "neu" && (
        <form id={FORM_ID} onSubmit={formularAbsenden} noValidate>
          <AnlageNeuFormular
            werte={werte}
            setWerte={setWerte}
            kundeName={kundeName}
            standortName={standortName}
            standortWaehlbar={standortWaehlbar}
            standorte={waehlbareStandorte}
            standortWahl={effektiveStandortWahl}
            setStandortWahl={setStandortWahl}
            amVorgangSetzen={amVorgangSetzen}
            setAmVorgangSetzen={setAmVorgangSetzen}
            typVorschlaege={typVorschlaege}
            felder={felder}
            fehler={fehler}
            zweispaltig={office}
            bezeichnungHinweis={bezeichnungHinweis}
            zusatzPlatzhalter={zusatzPlatzhalter}
            seriennummerRef={seriennummerRef}
            seriennummerBestaetigung={zuletztAngelegt}
            seriennummerHinweis={seriennummerHinweis}
            onSeriennummerTippen={() => setZuletztAngelegt(null)}
            onScanSeriennummer={() => setScanner("seriennummer")}
            onScanQr={() => setScanner("qr-neu")}
          />
        </form>
      )}

      {modus === "vorhanden" && (
        <AnlageVorhandenListe
          anlagen={vorhandene}
          standortId={vorgang.standort_id}
          standortName={standort?.bezeichnung ?? null}
          gewaehlt={gewaehlt}
          onToggle={toggle}
          laedt={kundenAnlagenLaedt}
          fehler={kundenAnlagenFehler}
        />
      )}

      {modus === "qr" && (
        <AnlageQrSuche
          kundeId={vorgang.kunde_id}
          bereitsZugeordnet={bereitsZugeordnet}
          onScan={() => setScanner("qr-suche")}
          onZuordnen={(id) => zuordnenMutation.mutate([id])}
          zuordnenPending={zuordnenMutation.isPending}
          externerCode={qrCode}
        />
      )}

      {fehler.allgemein && (
        <p role="alert" className="text-fliess text-st-fehlt">
          {fehler.allgemein}
        </p>
      )}
    </div>
  );

  const scannerEl =
    scanner &&
    createPortal(
      <QrScanner
        barcode={scanner === "seriennummer"}
        titel={scanner === "seriennummer" ? "Seriennummer scannen" : "QR-Code scannen"}
        platzhalter={scanner === "seriennummer" ? "Seriennummer manuell eingeben" : "QR-Code manuell eingeben"}
        onClose={() => setScanner(null)}
        onScan={(code) => {
          if (scanner === "seriennummer") {
            setWerte((w) => ({ ...w, seriennummer: code.trim() }));
            setZuletztAngelegt(null);
          }
          else if (scanner === "qr-neu") setWerte((w) => ({ ...w, qr_code: code.trim() }));
          else setQrCode(code.trim());
          setScanner(null);
        }}
      />,
      document.body,
    );

  if (office) {
    const hauptLabel = bearbeiten ? "Speichern" : modus === "vorhanden" ? zuordnenLabel : "Anlage anlegen";
    return (
      <AnlegenPanel
        offen
        titel={titel}
        onClose={onClose}
        fuss={
          modus === "qr" ? undefined : (
            <div className="flex items-center gap-3">
              {modus === "neu" && !bearbeiten && (
                <label className="flex min-w-0 flex-1 items-center gap-2.5 text-sekundaer text-label2">
                  <Switch checked={behalten} onChange={setBehalten} ariaLabel="Werte für nächste behalten" />
                  <span>Werte für nächste behalten</span>
                </label>
              )}
              <div className="ml-auto flex items-center gap-2">
                <button type="button" onClick={onClose} className="btn-ap px-3.5 text-sekundaer">
                  Abbrechen
                </button>
                <button
                  type="button"
                  disabled={pending || (modus === "vorhanden" && anzahlGewaehlt === 0)}
                  onClick={() => (modus === "vorhanden" ? zuordnenMutation.mutate([...gewaehlt]) : speichern(behalten))}
                  className="btn-ap-primary px-3.5 text-sekundaer"
                >
                  {hauptLabel}
                </button>
              </div>
            </div>
          )
        }
      >
        {inhalt}
        {scannerEl}
      </AnlegenPanel>
    );
  }

  const FELD_KNOPF = "flex min-h-[54px] items-center justify-center rounded-[18px] px-4 text-[16.5px] font-[650] disabled:opacity-50";
  const aktion =
    modus === "qr" ? undefined : modus === "vorhanden" ? (
      <button
        type="button"
        disabled={pending || anzahlGewaehlt === 0}
        onClick={() => zuordnenMutation.mutate([...gewaehlt])}
        className={`${FELD_KNOPF} w-full bg-tint-solid text-tint-on`}
      >
        {zuordnenLabel}
      </button>
    ) : (
      <div className="flex gap-2">
        {!bearbeiten && (
          <button
            type="button"
            disabled={pending}
            onClick={() => speichern(true)}
            className={`${FELD_KNOPF} flex-1 bg-card text-label shadow-card`}
          >
            + Nächste
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={() => speichern(false)}
          className={`${FELD_KNOPF} flex-1 bg-tint-solid text-tint-on`}
        >
          Speichern
        </button>
      </div>
    );

  return (
    <>
      <Sheet
        offen
        vollbild
        titel={titel}
        onClose={onClose}
        links={
          <button type="button" onClick={onClose} className="min-h-11 text-zeile text-tint-text">
            Abbrechen
          </button>
        }
        aktion={aktion}
      >
        {inhalt}
      </Sheet>
      {scannerEl}
    </>
  );
}
