import { Building2, Lock, MapPin, ScanLine } from "lucide-react";
import { useId, type Ref } from "react";

import { FilterChip } from "../../../components/apple/FilterChip";
import { Select } from "../../../components/apple/Select";
import { Feld, FELD_KLASSE } from "../../../components/FormularFeld";
import type { AnlagenFeldDefinition, Standort } from "../../../types";
import type { AnlageFormWerte } from "./anlagenSerie";

export const KEIN_STANDORT = "__kein__";

/** Kunde/Standort aus dem Vorgang: sichtbar, aber nicht änderbar (Schloss). */
function GesperrtesFeld({ label, wert, icon: Icon }: { label: string; wert: string; icon: typeof Lock }) {
  return (
    <div>
      <span className="mb-1 block text-fliess font-medium text-label">{label}</span>
      <div
        role="group"
        aria-label={`${label}: ${wert}, aus dem Vorgang übernommen`}
        className="flex min-h-11 items-center gap-2 rounded-[var(--radius-ap-input)] bg-fill px-3 py-2 text-label"
      >
        <Icon size={16} strokeWidth={1.75} className="shrink-0 text-label2" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{wert}</span>
        <Lock size={14} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />
      </div>
    </div>
  );
}

export function AnlageNeuFormular({
  werte,
  setWerte,
  kundeName,
  standortName,
  standortWaehlbar,
  standorte,
  standortWahl,
  setStandortWahl,
  amVorgangSetzen,
  setAmVorgangSetzen,
  typVorschlaege,
  felder,
  fehler,
  zweispaltig,
  bezeichnungHinweis,
  zusatzPlatzhalter = {},
  seriennummerRef,
  seriennummerBestaetigung = null,
  seriennummerHinweis = null,
  onSeriennummerTippen,
  onScanSeriennummer,
  onScanQr,
}: {
  werte: AnlageFormWerte;
  setWerte: (w: AnlageFormWerte) => void;
  kundeName: string;
  /** Standort des Vorgangs (gesperrt) bzw. leer, wenn der Vorgang keinen hat. */
  standortName: string | null;
  standortWaehlbar: boolean;
  standorte: Standort[];
  /** "" = noch nichts gewählt, KEIN_STANDORT = bewusst keiner, sonst Standort-ID. */
  standortWahl: string;
  setStandortWahl: (wert: string) => void;
  amVorgangSetzen: boolean;
  setAmVorgangSetzen: (wert: boolean) => void;
  typVorschlaege: string[];
  felder: AnlagenFeldDefinition[];
  fehler: { bezeichnung?: string; standort?: string };
  zweispaltig: boolean;
  bezeichnungHinweis: string | null;
  /** Vorwerte nicht übernommener Text-Zusatzfelder (Serienerfassung), als "Vorige: …" mit Übernehmen. */
  zusatzPlatzhalter?: Record<string, string>;
  /** Fokusziel nach "+ Nächste": die Seriennummer ist das Feld, das sich pro Gerät ändert. */
  seriennummerRef?: Ref<HTMLInputElement>;
  /** Bestätigung der zuvor angelegten Anlage, steht unter der Seriennummer (dort liegt der Fokus) bis zur ersten Eingabe. */
  seriennummerBestaetigung?: string | null;
  /** Weiche Warnung (kein Blocker), wenn die Seriennummer schon bei einer Anlage des Vorgangs vorkommt. */
  seriennummerHinweis?: string | null;
  onSeriennummerTippen?: () => void;
  onScanSeriennummer: () => void;
  onScanQr: () => void;
}) {
  const datalistId = useId();
  const typChipsId = useId();
  const zeile = zweispaltig ? "grid grid-cols-2 gap-3" : "space-y-3";
  const setze = (patch: Partial<AnlageFormWerte>) => setWerte({ ...werte, ...patch });
  const standortOhneWahl = standorte.length > 1 && !standortName;

  return (
    <div className="space-y-3">
      <div className={zeile}>
        <GesperrtesFeld label="Kunde" wert={kundeName} icon={Building2} />
        {standortName ? (
          <GesperrtesFeld label="Standort" wert={standortName} icon={MapPin} />
        ) : standortWaehlbar && standorte.length === 1 ? (
          <GesperrtesFeld label="Standort" wert={standorte[0].bezeichnung} icon={MapPin} />
        ) : standortWaehlbar && standorte.length > 1 ? (
          <Feld label="Standort" pflicht fehler={fehler.standort}>
            {(p) => (
              <Select {...p} value={standortWahl} onChange={(e) => setStandortWahl(e.target.value)}>
                <option value="" disabled>
                  Standort wählen…
                </option>
                <option value={KEIN_STANDORT}>Kein Standort</option>
                {standorte.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.bezeichnung}
                  </option>
                ))}
              </Select>
            )}
          </Feld>
        ) : (
          <GesperrtesFeld label="Standort" wert="Kein Standort" icon={MapPin} />
        )}
      </div>

      {standortWaehlbar && standortWahl && standortWahl !== KEIN_STANDORT && (
        <label className="flex min-h-11 items-center gap-2.5 text-fliess text-label">
          <input
            type="checkbox"
            checked={amVorgangSetzen}
            onChange={(e) => setAmVorgangSetzen(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-[var(--tint-solid)]"
          />
          Auch am Vorgang setzen
        </label>
      )}
      {standortOhneWahl && !standortWahl && !fehler.standort && (
        <p className="text-meta text-label2">Der Vorgang hat keinen Standort. Bitte hier einen wählen.</p>
      )}

      <Feld label="Bezeichnung" pflicht fehler={fehler.bezeichnung}>
        {(p) => (
          <>
            <input
              {...p}
              autoFocus
              value={werte.bezeichnung}
              onChange={(e) => setze({ bezeichnung: e.target.value })}
              className={FELD_KLASSE}
            />
            {bezeichnungHinweis && <p className="mt-1.5 text-meta text-label2">{bezeichnungHinweis}</p>}
          </>
        )}
      </Feld>

      <Feld label="Anlagentyp">
        {(p) => (
          <>
            <input
              {...p}
              list={datalistId}
              value={werte.anlagentyp}
              onChange={(e) => setze({ anlagentyp: e.target.value })}
              placeholder="z. B. Ladestation, Verteilung"
              className={FELD_KLASSE}
            />
            <datalist id={datalistId}>
              {typVorschlaege.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            {typVorschlaege.length > 0 && (
              <div id={typChipsId} role="group" aria-label="Typ-Vorschläge" className="mt-2 flex flex-wrap gap-2">
                {typVorschlaege.slice(0, 6).map((t) => (
                  <FilterChip
                    key={t}
                    groesse={zweispaltig ? "desktop" : "feld"}
                    aktivAlsAktion
                    label={t}
                    aktiv={werte.anlagentyp.trim() === t}
                    onClick={() => setze({ anlagentyp: werte.anlagentyp.trim() === t ? "" : t })}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </Feld>

      <div className={zeile}>
        <Feld label="Hersteller">
          {(p) => <input {...p} value={werte.hersteller} onChange={(e) => setze({ hersteller: e.target.value })} className={FELD_KLASSE} />}
        </Feld>
        <Feld label="Modell">
          {(p) => <input {...p} value={werte.modell} onChange={(e) => setze({ modell: e.target.value })} className={FELD_KLASSE} />}
        </Feld>
      </div>

      <div className={zeile}>
        <Feld label="Seriennummer">
          {(p) => (
            <>
            <div className="flex gap-2">
              <input
                {...p}
                ref={seriennummerRef}
                value={werte.seriennummer}
                onChange={(e) => {
                  setze({ seriennummer: e.target.value });
                  onSeriennummerTippen?.();
                }}
                placeholder="Typenschild scannen oder tippen"
                className={FELD_KLASSE}
              />
              <button
                type="button"
                onClick={onScanSeriennummer}
                aria-label="Seriennummer scannen"
                className="btn-touch btn-ap inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"
              >
                <ScanLine size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            {seriennummerHinweis && (
              <p role="status" className="mt-1.5 text-meta text-st-arbeit">
                {seriennummerHinweis}
              </p>
            )}
            {seriennummerBestaetigung && (
              <p role="status" aria-live="polite" className="mt-1.5 text-meta text-label2">
                ✓ {seriennummerBestaetigung}
              </p>
            )}
            </>
          )}
        </Feld>
        <Feld label="Inbetriebnahme">
          {(p) => (
            <input
              {...p}
              type="date"
              value={werte.anschaffungsdatum}
              onChange={(e) => setze({ anschaffungsdatum: e.target.value })}
              className={FELD_KLASSE}
            />
          )}
        </Feld>
      </div>

      {felder.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sekundaer font-medium text-label2">Felder für {werte.anlagentyp.trim()}</legend>
          <div className={zeile}>
            {felder.map((f) => (
              <Feld key={f.id} label={f.feld_name}>
                {(p) => {
                  const vorwert = f.feld_typ === "text" ? zusatzPlatzhalter[f.feld_name] : undefined;
                  return (
                    <>
                      <input
                        {...p}
                        type={f.feld_typ === "zahl" ? "number" : f.feld_typ === "datum" ? "date" : "text"}
                        inputMode={f.feld_typ === "zahl" ? "decimal" : undefined}
                        step={f.feld_typ === "zahl" ? "any" : undefined}
                        value={werte.zusatz[f.feld_name] ?? ""}
                        onChange={(e) => setze({ zusatz: { ...werte.zusatz, [f.feld_name]: e.target.value } })}
                        className={FELD_KLASSE}
                      />
                      {vorwert && (werte.zusatz[f.feld_name] ?? "") === "" && (
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-meta text-label2">
                          <span className="min-w-0 break-words">Vorige: {vorwert}</span>
                          <button
                            type="button"
                            onClick={() => setze({ zusatz: { ...werte.zusatz, [f.feld_name]: vorwert } })}
                            aria-label={`${f.feld_name}: Vorwert „${vorwert}“ übernehmen`}
                            className="btn-touch inline-flex min-h-11 items-center font-medium text-tint-text"
                          >
                            Übernehmen
                          </button>
                        </p>
                      )}
                    </>
                  );
                }}
              </Feld>
            ))}
          </div>
        </fieldset>
      )}

      <Feld label="QR-Aufkleber (optional)">
        {(p) => (
          <div className="flex gap-2">
            <input
              {...p}
              value={werte.qr_code}
              onChange={(e) => setze({ qr_code: e.target.value })}
              placeholder="FieldVibe-Aufkleber scannen"
              className={FELD_KLASSE}
            />
            <button
              type="button"
              onClick={onScanQr}
              aria-label="QR-Aufkleber scannen"
              className="btn-touch btn-ap inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"
            >
              <ScanLine size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}
      </Feld>

      <Feld label="Notiz">
        {(p) => <textarea {...p} rows={2} value={werte.notiz} onChange={(e) => setze({ notiz: e.target.value })} className={`${FELD_KLASSE} min-h-[72px]`} />}
      </Feld>
    </div>
  );
}
