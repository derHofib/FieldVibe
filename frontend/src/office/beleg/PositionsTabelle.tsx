import { ChevronDown, ChevronRight, GripVertical } from "lucide-react";
import { useState, type DragEvent, type ReactNode } from "react";

import { AktionsMenue, type AktionsMenueEintrag } from "../../components/AktionsMenue";
import {
  formatEuroBetrag,
  formatMenge,
  formatPreis,
  parseDeZahl,
  sichtbareZeilen,
  type BelegZeile,
} from "./belegZeilen";
import { ZellenEingabe, type ZellenFeld } from "./ZellenEingabe";

export interface ZeilenAktionen {
  onFeld: (zeile: BelegZeile, feld: ZellenFeld, wert: string) => void;
  onVerschieben: (zeile: BelegZeile, richtung: -1 | 1) => void;
  onZiehen: (zeileId: string, zielId: string) => void;
  onEnter: () => void;
  menue: (zeile: BelegZeile) => (AktionsMenueEintrag | "trenner")[];
}

const KOPF = "px-1.5 py-2 text-meta font-semibold text-label3";

function zahlPruefen(text: string, erlaubtNull = false): string | null {
  const zahl = parseDeZahl(text);
  if (zahl === null) return "Bitte eine Zahl eingeben";
  if (Number(zahl) < 0 || (!erlaubtNull && Number(zahl) === 0)) return erlaubtNull ? "Nicht negativ" : "Größer als 0";
  return null;
}

/** Positionen eines Belegs als Tabelle mit direkt bearbeitbaren Zellen (Konzept
 * Bedienung Kernseiten, Abschnitt 4.1). Titel gliedern mit Zwischensumme und
 * lassen sich einklappen; Abzugszeilen (angerechnete Abschläge) sind gesperrt. */
export function PositionsTabelle({
  zeilen,
  aenderbar,
  aktionen,
  fuss,
  leerText,
}: {
  zeilen: BelegZeile[];
  aenderbar: boolean;
  aktionen: ZeilenAktionen;
  fuss?: ReactNode;
  leerText: string;
}) {
  const [eingeklappt, setEingeklappt] = useState<Set<string>>(new Set());
  const [gezogen, setGezogen] = useState<string | null>(null);
  const [ueber, setUeber] = useState<string | null>(null);
  const sichtbar = sichtbareZeilen(zeilen, eingeklappt);

  const umschalten = (id: string) =>
    setEingeklappt((alt) => {
      const neu = new Set(alt);
      if (neu.has(id)) neu.delete(id);
      else neu.add(id);
      return neu;
    });

  const ablegen = (e: DragEvent, ziel: BelegZeile) => {
    e.preventDefault();
    const id = gezogen ?? e.dataTransfer.getData("text/plain");
    setGezogen(null);
    setUeber(null);
    if (id && id !== ziel.id) aktionen.onZiehen(id, ziel.id);
  };

  return (
    <table data-beleg-tabelle className="w-full table-fixed border-collapse text-fliess">
      <colgroup>
        <col className="w-7" />
        <col className="w-11" />
        <col />
        <col className="w-[68px]" />
        <col className="w-[60px]" />
        <col className="w-[100px]" />
        <col className="w-[54px]" />
        <col className="w-[106px]" />
        <col className="w-10" />
      </colgroup>
      <thead>
        <tr className="border-b border-sep text-left">
          <th className={KOPF}>
            <span className="sr-only">Verschieben</span>
          </th>
          <th className={KOPF}>Pos.</th>
          <th className={KOPF}>Bezeichnung</th>
          <th className={`${KOPF} text-right`}>Menge</th>
          <th className={KOPF}>Einheit</th>
          <th className={`${KOPF} text-right`}>Einzelpreis</th>
          <th className={`${KOPF} text-right`}>USt</th>
          <th className={`${KOPF} text-right`}>Gesamt</th>
          <th className={KOPF}>
            <span className="sr-only">Aktionen</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {sichtbar.length === 0 && (
          <tr>
            <td colSpan={9} className="px-3 py-6 text-center text-sekundaer text-label2">
              {leerText}
            </td>
          </tr>
        )}
        {sichtbar.map((z) => {
          const index = zeilen.indexOf(z);
          const ziehbar = aenderbar && z.typ !== "abzug";
          const zielMarke = ueber === z.id && gezogen !== z.id;
          const zeilenKlasse = `group border-b border-sep ${z.typ === "titel" ? "bg-fill" : ""} ${
            zielMarke ? "shadow-[inset_0_2px_0_var(--tint-solid)]" : ""
          } ${gezogen === z.id ? "opacity-50" : ""}`;
          const dropProps = ziehbar
            ? {
                onDragOver: (e: DragEvent) => {
                  if (!gezogen) return;
                  e.preventDefault();
                  setUeber(z.id);
                },
                onDragLeave: () => setUeber((u) => (u === z.id ? null : u)),
                onDrop: (e: DragEvent) => ablegen(e, z),
              }
            : {};
          const griff = ziehbar ? (
            <span
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData("text/plain", z.id);
                e.dataTransfer.effectAllowed = "move";
                setGezogen(z.id);
              }}
              onDragEnd={() => {
                setGezogen(null);
                setUeber(null);
              }}
              title="Ziehen zum Verschieben (Tastatur: Alt + Pfeil hoch/runter)"
              className="flex cursor-grab justify-center text-label3 opacity-60 group-hover:opacity-100"
            >
              <GripVertical size={14} strokeWidth={1.75} aria-hidden="true" />
            </span>
          ) : null;
          const menue = aenderbar ? (
            <AktionsMenue label={`Aktionen für ${z.beschreibung || "Zeile"}`} eintraege={aktionen.menue(z)} />
          ) : null;

          if (z.typ === "titel") {
            const zu = eingeklappt.has(z.id);
            return (
              <tr key={z.id} data-zeilen-id={z.id} className={zeilenKlasse} {...dropProps}>
                <td className="px-0.5 py-1">{griff}</td>
                <td className="px-1.5 py-1 font-semibold tabular-nums text-label">{z.ordnungszahl}</td>
                <td colSpan={5} className="py-1">
                  <div className={`flex items-center gap-1 ${z.ebene === 2 ? "pl-4" : ""}`}>
                    <button
                      type="button"
                      onClick={() => umschalten(z.id)}
                      aria-expanded={!zu}
                      aria-label={zu ? `${z.beschreibung} aufklappen` : `${z.beschreibung} einklappen`}
                      className="btn-ap-toolbar h-6 w-6 shrink-0"
                    >
                      {zu ? (
                        <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                    {aenderbar ? (
                      <ZellenEingabe
                        wert={z.beschreibung}
                        feld="beschreibung"
                        zeilenIndex={index}
                        label={`Titel ${z.ordnungszahl}`}
                        fett
                        onUebernehmen={(t) => aktionen.onFeld(z, "beschreibung", t)}
                        onEnter={aktionen.onEnter}
                        onVerschieben={(r) => aktionen.onVerschieben(z, r)}
                        pruefen={(t) => (t ? null : "Bezeichnung fehlt")}
                      />
                    ) : (
                      <span className="px-1.5 font-semibold text-label">{z.beschreibung}</span>
                    )}
                  </div>
                </td>
                <td className="px-1.5 py-1 text-right font-semibold tabular-nums text-label">
                  {z.zwischensumme !== null ? formatEuroBetrag(z.zwischensumme) : ""}
                </td>
                <td className="py-1">{menue}</td>
              </tr>
            );
          }

          if (z.typ === "abzug") {
            return (
              <tr key={z.id} data-zeilen-id={z.id} className={zeilenKlasse}>
                <td />
                <td />
                <td colSpan={5} className="px-1.5 py-2">
                  <span className="mr-2 inline-block rounded-[var(--radius-ap-pill)] bg-fill2 px-2 py-0.5 text-meta font-medium text-label">
                    Abzug
                  </span>
                  <span className="text-label">{z.beschreibung}</span>
                </td>
                <td className="px-1.5 py-2 text-right font-semibold tabular-nums text-label">{formatEuroBetrag(z.gesamt)}</td>
                <td className="py-1">{menue}</td>
              </tr>
            );
          }

          return (
            <tr key={z.id} data-zeilen-id={z.id} className={zeilenKlasse} {...dropProps}>
              <td className="px-0.5 py-1">{griff}</td>
              <td className="px-1.5 py-1 tabular-nums text-label2">{z.ordnungszahl}</td>
              <td className="py-1">
                {aenderbar ? (
                  <ZellenEingabe
                    wert={z.beschreibung}
                    feld="beschreibung"
                    zeilenIndex={index}
                    label={`Bezeichnung Position ${z.ordnungszahl}`}
                    onUebernehmen={(t) => aktionen.onFeld(z, "beschreibung", t)}
                    onEnter={aktionen.onEnter}
                    onVerschieben={(r) => aktionen.onVerschieben(z, r)}
                    pruefen={(t) => (t ? null : "Bezeichnung fehlt")}
                  />
                ) : (
                  <span className="block truncate px-1.5" title={z.beschreibung}>
                    {z.beschreibung}
                  </span>
                )}
              </td>
              <td className="py-1">
                {aenderbar && z.mengeAenderbar ? (
                  <ZellenEingabe
                    wert={formatMenge(z.menge)}
                    feld="menge"
                    zeilenIndex={index}
                    label={`Menge Position ${z.ordnungszahl}`}
                    ausrichtung="rechts"
                    onUebernehmen={(t) => aktionen.onFeld(z, "menge", parseDeZahl(t) ?? t)}
                    onEnter={aktionen.onEnter}
                    onVerschieben={(r) => aktionen.onVerschieben(z, r)}
                    pruefen={(t) => zahlPruefen(t)}
                  />
                ) : (
                  <span
                    className="block px-1.5 text-right tabular-nums"
                    title={aenderbar ? "Übernommen aus Zeiterfassung/Material – Menge nicht änderbar" : undefined}
                  >
                    {formatMenge(z.menge)}
                  </span>
                )}
              </td>
              <td className="py-1">
                {aenderbar && z.mengeAenderbar ? (
                  <ZellenEingabe
                    wert={z.einheit}
                    feld="einheit"
                    zeilenIndex={index}
                    label={`Einheit Position ${z.ordnungszahl}`}
                    onUebernehmen={(t) => aktionen.onFeld(z, "einheit", t)}
                    onEnter={aktionen.onEnter}
                    onVerschieben={(r) => aktionen.onVerschieben(z, r)}
                    pruefen={(t) => (t ? null : "Einheit fehlt")}
                  />
                ) : (
                  <span className="block px-1.5 text-label">{z.einheit}</span>
                )}
              </td>
              <td className="py-1">
                {aenderbar && z.preisAenderbar ? (
                  <ZellenEingabe
                    wert={formatPreis(z.einzelpreis)}
                    anzeige={formatEuroBetrag(z.einzelpreis)}
                    feld="einzelpreis"
                    zeilenIndex={index}
                    label={`Einzelpreis Position ${z.ordnungszahl}`}
                    ausrichtung="rechts"
                    onUebernehmen={(t) => aktionen.onFeld(z, "einzelpreis", parseDeZahl(t) ?? t)}
                    onEnter={aktionen.onEnter}
                    onVerschieben={(r) => aktionen.onVerschieben(z, r)}
                    pruefen={(t) => zahlPruefen(t, true)}
                  />
                ) : (
                  <span className="block px-1.5 text-right tabular-nums">{formatEuroBetrag(z.einzelpreis)}</span>
                )}
              </td>
              <td className="px-1.5 py-1 text-right tabular-nums text-label3">{z.ust}</td>
              <td className="px-1.5 py-1 text-right font-semibold tabular-nums text-label">{formatEuroBetrag(z.gesamt)}</td>
              <td className="py-1">{menue}</td>
            </tr>
          );
        })}
        {fuss && (
          <tr>
            <td colSpan={9} className="p-0">
              {fuss}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
