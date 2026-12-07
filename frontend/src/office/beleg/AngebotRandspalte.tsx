import { ClipboardCheck, FileText, Layers } from "lucide-react";
import { Link } from "react-router-dom";

import { Karte } from "../../components/apple/Karte";
import type { Angebot, BelegPruefpunkt, Kunde } from "../../types";
import { formatEuroBetrag } from "./belegZeilen";
import { GrosserBetrag, Pruefliste, SummenZeile } from "./RechnungRandspalte";

/** Prüfliste vor dem Versand eines Angebots. Gesperrt ist nur, was auch der
 * Server beim Status „versendet“ ablehnt (keine Positionen); der Rest sind Hinweise. */
export function angebotPruefpunkte(angebot: Angebot, kunde: Kunde | undefined, heute: string): BelegPruefpunkt[] {
  const leistung = angebot.positionen.filter((p) => p.zeilentyp !== "titel");
  const adresse = kunde?.adresse;
  const mitMail = (kunde?.ansprechpartner ?? []).some((a) => !!a.email);
  return [
    {
      schluessel: "empfaenger",
      titel: "Empfänger und Adresse",
      ok: !!(adresse?.strasse && adresse.plz && adresse.ort),
      pflicht: false,
      meldungen: adresse?.strasse && adresse.plz && adresse.ort ? [] : ["Anschrift des Kunden unvollständig"],
    },
    {
      schluessel: "positionen",
      titel: "Positionen",
      ok: leistung.length > 0,
      pflicht: true,
      meldungen: leistung.length > 0 ? [] : ["Ein Angebot ohne Positionen kann nicht versendet werden"],
    },
    {
      schluessel: "leistungsdatum",
      titel: "Gültigkeit",
      ok: !!angebot.gueltig_bis && angebot.gueltig_bis >= heute,
      pflicht: false,
      meldungen: !angebot.gueltig_bis
        ? ["Ohne Gültigkeit läuft das Angebot nicht ab"]
        : angebot.gueltig_bis < heute
          ? ["Gültigkeit liegt in der Vergangenheit"]
          : [],
    },
    {
      schluessel: "e_rechnung",
      titel: "E-Mail-Adresse beim Kunden",
      ok: mitMail,
      pflicht: false,
      meldungen: mitMail ? [] : ["Für den Versand per E-Mail beim Kunden einen Ansprechpartner mit E-Mail hinterlegen"],
    },
  ];
}

/** Rechte Spalte des Angebots-Editors (Konzept 4.2): Summe, Prüfliste im
 * Entwurf, Kalkulation (nur intern) und was bei Annahme passiert. */
export function AngebotRandspalte({
  angebot,
  kunde,
  auftragNummer,
  heute,
  onPositionenFokus,
  zeigeKalkulation,
}: {
  angebot: Angebot;
  kunde: Kunde | undefined;
  auftragNummer: string | null;
  heute: string;
  onPositionenFokus: () => void;
  zeigeKalkulation: boolean;
}) {
  const entwurf = angebot.status === "entwurf";
  const lohn = Number(angebot.summe_lohn ?? 0);
  const material = Number(angebot.summe_material ?? 0);
  const netto = Number(angebot.gesamt_netto);
  const steuer = Number(angebot.gesamt_brutto) - netto;
  return (
    <div className="space-y-4">
      <Karte titel="Summe">
        <div className="space-y-1 text-fliess">
          <SummenZeile label="Netto" wert={formatEuroBetrag(angebot.gesamt_netto)} />
          <SummenZeile label={`USt ${Number(angebot.mwst_satz).toLocaleString("de-DE")} %`} wert={formatEuroBetrag(steuer)} />
          <GrosserBetrag label="Brutto" wert={formatEuroBetrag(angebot.gesamt_brutto)} />
        </div>
      </Karte>

      {entwurf && (
        <Pruefliste
          punkte={angebotPruefpunkte(angebot, kunde, heute)}
          aktion={(p) =>
            p.schluessel === "positionen" ? (
              <button type="button" onClick={onPositionenFokus} className="link-fein shrink-0 text-sekundaer font-medium text-label">
                Ergänzen
              </button>
            ) : p.schluessel === "empfaenger" || p.schluessel === "e_rechnung" ? (
              <Link to={`/kunden/${angebot.kunde_id}`} className="link-fein shrink-0 text-sekundaer font-medium text-label">
                Ergänzen
              </Link>
            ) : null
          }
        />
      )}

      {zeigeKalkulation && (lohn > 0 || material > 0) && (
        <Karte titel="Kalkulation" aktion={<span className="text-sekundaer text-label3">nur intern</span>}>
          <div className="space-y-1 text-fliess">
            <SummenZeile label="Materialanteil" wert={formatEuroBetrag(material)} />
            <SummenZeile label="Lohnanteil" wert={formatEuroBetrag(lohn)} />
            {netto > 0 && (
              <>
                <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-fill2" aria-hidden="true">
                  <div className="bg-tint-solid" style={{ width: `${Math.min(100, (lohn / netto) * 100)}%` }} />
                </div>
                <p className="text-sekundaer text-label2">
                  Lohn {Math.round((lohn / netto) * 100)} % vom Netto. Einkaufspreise sind im Angebot nicht hinterlegt.
                </p>
              </>
            )}
          </div>
        </Karte>
      )}

      {(entwurf || angebot.status === "versendet") && (
        <Karte titel="Bei Annahme">
          <ul className="space-y-1.5 text-fliess text-label">
            <li className="flex items-start gap-2">
              <Layers size={14} strokeWidth={1.75} className="mt-1 shrink-0 text-label3" aria-hidden="true" />
              <span>
                {angebot.vorgang_id
                  ? "Der verknüpfte Einsatz wird zum Auftrag des Angebots"
                  : auftragNummer
                    ? <>Im Auftrag <strong>{auftragNummer}</strong> wird ein Einsatz angelegt</>
                    : "Ein neuer Auftrag mit Einsatz wird angelegt"}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <FileText size={14} strokeWidth={1.75} className="mt-1 shrink-0 text-label3" aria-hidden="true" />
              <span>Abschläge und Schlussrechnung entstehen danach aus dem Angebot</span>
            </li>
            <li className="flex items-start gap-2">
              <ClipboardCheck size={14} strokeWidth={1.75} className="mt-1 shrink-0 text-label3" aria-hidden="true" />
              <span>Annahme im Kundenportal wird mit Nachweis gespeichert</span>
            </li>
          </ul>
        </Karte>
      )}

      {angebot.status === "angenommen" && (angebot.abschlaege ?? []).length > 0 && (
        <Karte titel="Abrechnung">
          <ul className="space-y-1 text-fliess">
            {(angebot.abschlaege ?? []).map((a) => (
              <li key={a.rechnung_id} className="flex justify-between gap-2">
                <Link to={`/rechnungen/${a.rechnung_id}`} className="link-fein text-label">
                  {a.rechnungsnummer}
                </Link>
                <span className="tabular-nums text-label2">{formatEuroBetrag(a.netto)} netto</span>
              </li>
            ))}
          </ul>
        </Karte>
      )}
    </div>
  );
}
