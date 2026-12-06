import { Layers, Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { Select } from "../../components/apple/Select";
import { FehlerMeldung } from "../../components/Hinweiskasten";
import type { AngebotMwstSatz, Kunde, Leistungsort } from "../../types";
import { formatIsoTag, tageZwischen } from "../../utils/format";
import {
  baueLeistungsort,
  leistungsortAdresse,
  leistungsortAlsFormular,
  type LeistungsortFormular,
} from "../../utils/leistungsort";
import type { BelegArt } from "./belegZeilen";
import type { KopfPatch } from "./useBelegEditor";

export interface KopfDaten {
  art: BelegArt;
  aenderbar: boolean;
  kunde: Kunde | undefined;
  /** Dritte Zeile im Empfänger, z. B. „E-Rechnung (XRechnung)“ oder „z. Hd. …“. */
  empfaengerZusatz?: string | null;
  auftrag?: { id: string; nummer: string; titel: string } | null;
  /** Zweiter Bezug neben dem Auftrag, z. B. „Angebot AN-2026-0044“ oder „Projekt …“. */
  bezugZusatz?: ReactNode;
  kundenReferenz: string | null | undefined;
  leistungsort: Leistungsort | null | undefined;
  belegDatum: string;
  // Rechnung
  leistungsdatum?: string | null;
  faelligAm?: string | null;
  // Angebot
  gueltigBis?: string | null;
  mwstSatz?: string;
  speichern: (patch: KopfPatch) => Promise<unknown>;
}

const FELD = "min-w-0 flex-1 border-sep px-4 py-3.5";

function Feldkopf({ titel, bearbeiten, offen }: { titel: string; bearbeiten?: () => void; offen?: boolean }) {
  return (
    <div className="mb-1.5 flex items-center justify-between">
      <h2 className="text-sekundaer font-semibold text-label2">{titel}</h2>
      {bearbeiten && !offen && (
        <button type="button" onClick={bearbeiten} aria-label={`${titel} bearbeiten`} title={`${titel} bearbeiten`} className="btn-ap-toolbar h-7 w-7">
          <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function Paar({ label, wert }: { label: string; wert: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-label2">{label}</dt>
      <dd className="text-right font-medium tabular-nums text-label">{wert}</dd>
    </div>
  );
}

function FormFuss({ abbrechen, speichern, laeuft }: { abbrechen: () => void; speichern: () => void; laeuft: boolean }) {
  return (
    <div className="mt-2 flex justify-end gap-2">
      <button type="button" onClick={abbrechen} className="btn-ap px-3">
        Abbrechen
      </button>
      <button type="button" disabled={laeuft} onClick={speichern} className="btn-ap-primary px-3 disabled:opacity-50">
        Übernehmen
      </button>
    </div>
  );
}

/** Die drei Kopffelder im Blatt (Konzept 4.1): Empfänger, Bezug, Daten bzw.
 * Bedingungen. Der Stift bearbeitet an Ort und Stelle. */
export function BelegKopf(props: KopfDaten) {
  const { art, aenderbar, kunde } = props;
  const [offen, setOffen] = useState<"bezug" | "daten" | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [zeichen, setZeichen] = useState("");
  const [ort, setOrt] = useState<LeistungsortFormular>(leistungsortAlsFormular(null));
  const [datumA, setDatumA] = useState("");
  const [datumB, setDatumB] = useState("");
  const [satz, setSatz] = useState<AngebotMwstSatz>("19");

  const absenden = async (patch: KopfPatch) => {
    setLaeuft(true);
    setFehler(null);
    try {
      await props.speichern(patch);
      setOffen(null);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    } finally {
      setLaeuft(false);
    }
  };

  const adresse = kunde?.adresse;
  const ortText = leistungsortAdresse(props.leistungsort);
  const zahlungsziel =
    props.faelligAm && props.belegDatum
      ? `${tageZwischen(props.belegDatum.slice(0, 10), props.faelligAm)} Tage · ${formatIsoTag(props.faelligAm).slice(0, 6)}`
      : "–";

  return (
    <div className="flex flex-col divide-sep border-b border-sep max-lg:divide-y lg:flex-row lg:divide-x">
      <section className={FELD} aria-label="Empfänger">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="text-sekundaer font-semibold text-label2">Empfänger</h2>
          {kunde && (
            <Link to={`/kunden/${kunde.id}`} aria-label="Kundendaten öffnen" title="Kundendaten öffnen" className="btn-ap-toolbar h-7 w-7">
              <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          )}
        </div>
        <p className="truncate text-fliess font-semibold text-label">{kunde?.name ?? "…"}</p>
        {kunde?.verwaltet_von && <p className="truncate text-fliess text-label2">c/o {kunde.verwaltet_von.name}</p>}
        <p className="truncate text-fliess text-label2">
          {adresse?.strasse || adresse?.ort ? [adresse.strasse, [adresse.plz, adresse.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "Anschrift fehlt"}
        </p>
        {props.empfaengerZusatz && <p className="truncate text-sekundaer text-label3">{props.empfaengerZusatz}</p>}
      </section>

      <section className={FELD} aria-label="Bezug">
        <Feldkopf
          titel="Bezug"
          offen={offen === "bezug"}
          bearbeiten={
            aenderbar
              ? () => {
                  setZeichen(props.kundenReferenz ?? "");
                  setOrt(leistungsortAlsFormular(props.leistungsort));
                  setFehler(null);
                  setOffen("bezug");
                }
              : undefined
          }
        />
        {offen === "bezug" ? (
          <div className="space-y-1.5">
            <input value={zeichen} onChange={(e) => setZeichen(e.target.value)} maxLength={200} placeholder="Ihr Zeichen" aria-label="Ihr Zeichen" className="field-ap" />
            <input value={ort.bezeichnung} onChange={(e) => setOrt({ ...ort, bezeichnung: e.target.value })} maxLength={200} placeholder="Leistungsort, z. B. Whg. 3" aria-label="Leistungsort Bezeichnung" className="field-ap" />
            <input value={ort.strasse} onChange={(e) => setOrt({ ...ort, strasse: e.target.value })} maxLength={200} placeholder="Straße" aria-label="Leistungsort Straße" className="field-ap" />
            <div className="flex gap-1.5">
              <input value={ort.plz} onChange={(e) => setOrt({ ...ort, plz: e.target.value })} maxLength={10} placeholder="PLZ" aria-label="Leistungsort PLZ" className="field-ap w-24" />
              <input value={ort.ort} onChange={(e) => setOrt({ ...ort, ort: e.target.value })} maxLength={100} placeholder="Ort" aria-label="Leistungsort Ort" className="field-ap flex-1" />
            </div>
            {fehler && <FehlerMeldung meldung={fehler} />}
            <FormFuss
              laeuft={laeuft}
              abbrechen={() => setOffen(null)}
              speichern={() =>
                void absenden({ kunden_referenz: zeichen.trim() || null, leistungsort: baueLeistungsort(ort, props.leistungsort) })
              }
            />
          </div>
        ) : (
          <div className="space-y-0.5 text-fliess">
            <p className="flex min-w-0 items-center gap-1.5 truncate">
              {props.auftrag ? (
                <>
                  <Layers size={14} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />
                  <Link to={`/auftraege/${props.auftrag.id}`} className="link-fein font-semibold text-label" title={props.auftrag.titel}>
                    {props.auftrag.nummer}
                  </Link>
                </>
              ) : (
                <span className="text-label3">Kein Auftrag</span>
              )}
              {props.bezugZusatz && <span className="truncate text-label2">· {props.bezugZusatz}</span>}
            </p>
            <p className="truncate text-label2">{ortText ? `Leistungsort ${ortText}` : "Leistungsort wie Anschrift"}</p>
            <p className="truncate text-label2">{props.kundenReferenz ? `Ihr Zeichen ${props.kundenReferenz}` : "Ohne „Ihr Zeichen“"}</p>
          </div>
        )}
      </section>

      <section className={FELD} aria-label={art === "rechnung" ? "Daten" : "Bedingungen"}>
        <Feldkopf
          titel={art === "rechnung" ? "Daten" : "Bedingungen"}
          offen={offen === "daten"}
          bearbeiten={
            aenderbar
              ? () => {
                  setDatumA((art === "rechnung" ? props.leistungsdatum : props.gueltigBis) ?? "");
                  setDatumB(props.faelligAm ?? "");
                  setSatz(String(Number(props.mwstSatz ?? 19)) as AngebotMwstSatz);
                  setFehler(null);
                  setOffen("daten");
                }
              : undefined
          }
        />
        {offen === "daten" ? (
          <div className="space-y-1.5 text-sekundaer text-label2">
            <label className="flex items-center justify-between gap-2">
              {art === "rechnung" ? "Leistungsdatum" : "Gültig bis"}
              <input type="date" value={datumA} onChange={(e) => setDatumA(e.target.value)} className="field-ap w-40" />
            </label>
            {art === "rechnung" ? (
              <label className="flex items-center justify-between gap-2">
                Zahlbar bis
                <input type="date" value={datumB} onChange={(e) => setDatumB(e.target.value)} className="field-ap w-40" />
              </label>
            ) : (
              <label className="flex items-center justify-between gap-2">
                Umsatzsteuer
                <Select value={satz} onChange={(e) => setSatz(e.target.value as AngebotMwstSatz)} className="w-40">
                  <option value="19">19 %</option>
                  <option value="7">7 %</option>
                  <option value="0">0 %</option>
                </Select>
              </label>
            )}
            {fehler && <FehlerMeldung meldung={fehler} />}
            <FormFuss
              laeuft={laeuft}
              abbrechen={() => setOffen(null)}
              speichern={() =>
                void absenden(
                  art === "rechnung"
                    ? { ...(datumA ? { leistungsdatum: datumA } : {}), ...(datumB ? { faellig_am: datumB } : {}) }
                    : { ...(datumA ? { gueltig_bis: datumA } : {}), mwst_satz: satz },
                )
              }
            />
          </div>
        ) : (
          <dl className="space-y-0.5 text-fliess">
            {art === "rechnung" ? (
              <>
                <Paar label="Rechnungsdatum" wert={formatIsoTag(props.belegDatum.slice(0, 10))} />
                <Paar label="Leistung" wert={props.leistungsdatum ? formatIsoTag(props.leistungsdatum) : "wie Rechnungsdatum"} />
                <Paar label="Zahlungsziel" wert={zahlungsziel} />
              </>
            ) : (
              <>
                <Paar label="Angebotsdatum" wert={formatIsoTag(props.belegDatum.slice(0, 10))} />
                <Paar label="Gültig bis" wert={props.gueltigBis ? formatIsoTag(props.gueltigBis) : "–"} />
                <Paar label="Umsatzsteuer" wert={`${Number(props.mwstSatz ?? 19).toLocaleString("de-DE")} %`} />
              </>
            )}
          </dl>
        )}
      </section>
    </div>
  );
}
