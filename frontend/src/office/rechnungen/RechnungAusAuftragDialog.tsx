import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Layers, X } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { auftraegeApi, rechnungenApi } from "../../api/endpoints";
import { SegmentedControl } from "../../components/apple/SegmentedControl";
import { useEscapeSchliesst } from "../../hooks/useEscapeSchliesst";
import type { AuftragAbrechnung, RechnungAusAuftragCreate } from "../../types";
import {
  type AssistentArt,
  auswahlSumme,
  euroGenau,
  mehraufwand,
  postenSchluessel,
  rechnungsArten,
} from "../auftraege/auftragAbrechnung";
import { formatMinuten } from "../auftraege/auftragDarstellung";
import { Balken } from "../auftraege/AuftragUebersicht";

const ART_TEXT: Record<AssistentArt, { titel: string; text: string }> = {
  rechnung: { titel: "Teilrechnung", text: "Fertige Einsätze jetzt abrechnen, der Auftrag läuft weiter." },
  abschlag: { titel: "Abschlag", text: "Fester Betrag oder Prozent vom Auftragswert." },
  schluss: { titel: "Schlussrechnung", text: "Angebot abrechnen, Abschläge werden angerechnet." },
};

const zahl = (wert: string | number | null | undefined) => {
  const n = Number(String(wert ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** Startwerte: die erste mögliche Art und alle fertigen Einsätze mit offenen Posten angehakt. */
function startAuswahl(a: AuftragAbrechnung, vorwahl?: AssistentArt) {
  const arten = rechnungsArten(a);
  const art = arten.find((x) => x.art === vorwahl && x.moeglich)?.art ?? arten.find((x) => x.moeglich)?.art ?? "rechnung";
  return {
    art,
    einsaetze: new Set(a.einsaetze.filter((e) => e.fertig && e.posten.length > 0).map((e) => e.vorgang_id)),
    mehr: new Set(mehraufwand(a).map((m) => postenSchluessel(m.einsatz.vorgang_id, m.posten))),
  };
}

/** Assistent "Rechnung aus Auftrag" (Konzept 5.1): wählt Art und Abrechenbares, legt einen Entwurf an und öffnet
 * ihn im Beleg-Editor. Der Assistent entscheidet nichts endgültig. Netto statt Brutto in der Summe, weil Steuer und
 * Kleinunternehmerregel erst der Server am Entwurf festlegt. */
export function RechnungAusAuftragDialog({
  auftragId,
  onClose,
  vorwahl,
}: {
  auftragId: string;
  onClose: () => void;
  vorwahl?: AssistentArt;
}) {
  const uid = useId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const auftrag = useQuery({ queryKey: ["auftraege", auftragId], queryFn: () => auftraegeApi.get(auftragId) });
  const abrechnung = useQuery({ queryKey: ["auftraege", auftragId, "abrechnung"], queryFn: () => auftraegeApi.abrechnung(auftragId) });
  const a = abrechnung.data;

  const [art, setArt] = useState<AssistentArt>("rechnung");
  const [grundlage, setGrundlage] = useState<"aufwand" | "angebot">("aufwand");
  const [gewaehlt, setGewaehlt] = useState<ReadonlySet<string>>(new Set());
  const [mehrGewaehlt, setMehrGewaehlt] = useState<ReadonlySet<string>>(new Set());
  const [stundensatz, setStundensatz] = useState("");
  const [abschlagModus, setAbschlagModus] = useState<"prozent" | "betrag">("prozent");
  const [abschlagWert, setAbschlagWert] = useState("30");
  const [bereit, setBereit] = useState(false);

  useEffect(() => {
    if (!a || bereit) return;
    const start = startAuswahl(a, vorwahl);
    setArt(start.art);
    setGewaehlt(start.einsaetze);
    setMehrGewaehlt(start.mehr);
    setBereit(true);
  }, [a, bereit, vorwahl]);

  const erstellen = useMutation({
    mutationFn: (body: RechnungAusAuftragCreate) => rechnungenApi.ausAuftrag(body),
    onSuccess: (rechnung) => {
      queryClient.invalidateQueries({ queryKey: ["rechnungen"] });
      queryClient.invalidateQueries({ queryKey: ["auftraege", auftragId] });
      navigate(`/rechnungen/${rechnung.id}`);
    },
  });
  useEscapeSchliesst(onClose, !erstellen.isPending);

  const arten = useMemo(() => (a ? rechnungsArten(a) : []), [a]);
  const angenommen = a?.angebot_status === "angenommen";
  const mehr = useMemo(() => (a ? mehraufwand(a) : []), [a]);
  const satz = zahl(stundensatz);
  const summe = auswahlSumme(a?.einsaetze ?? [], gewaehlt, satz);
  const wert = zahl(a?.auftragswert_netto);
  const abgerechnet = zahl(a?.abgerechnet_netto) + zahl(a?.entwurf_netto);
  const mehrSumme = mehr.filter((m) => mehrGewaehlt.has(postenSchluessel(m.einsatz.vorgang_id, m.posten))).reduce((n, m) => n + zahl(m.posten.netto), 0);
  const abschlaege = (a?.belege ?? [])
    .filter((b) => b.art === "rechnung" && b.rechnungsart === "abschlag" && b.status !== "storniert" && !b.ist_storno)
    .reduce((n, b) => n + zahl(b.netto), 0);

  const nachAngebot = art === "rechnung" && grundlage === "angebot";
  const netto =
    art === "abschlag"
      ? abschlagModus === "prozent"
        ? Math.round(wert * zahl(abschlagWert)) / 100
        : zahl(abschlagWert)
      : art === "schluss"
        ? wert - abschlaege + mehrSumme
        : nachAngebot
          ? wert
          : summe.netto;
  // Schlussrechnung rechnet die Abschläge an, die zählen schon in "abgerechnet".
  const danach = art === "schluss" ? abgerechnet - abschlaege + wert + mehrSumme : abgerechnet + netto;
  const basis = wert > 0 ? wert : abgerechnet + zahl(a?.offene_posten_netto) + summe.stunden * satz;

  const ohneSatz = (a?.einsaetze ?? []).filter((e) => gewaehlt.has(e.vorgang_id)).some((e) => zahl(e.stunden_ohne_satz) > 0);
  const gesperrt =
    !a ||
    erstellen.isPending ||
    !arten.find((x) => x.art === art)?.moeglich ||
    (art === "rechnung" && !nachAngebot && gewaehlt.size === 0) ||
    (art === "abschlag" && !(zahl(abschlagWert) > 0));

  const absenden = () => {
    const body: RechnungAusAuftragCreate = { auftrag_id: auftragId, rechnungsart: art };
    if (art === "abschlag") {
      if (abschlagModus === "prozent") body.abschlag_prozent = String(zahl(abschlagWert));
      else body.abschlag_netto = String(zahl(abschlagWert));
    } else if (art === "schluss") {
      body.auswahl = mehr
        .filter((m) => mehrGewaehlt.has(postenSchluessel(m.einsatz.vorgang_id, m.posten)))
        .map((m) => ({ vorgang_id: m.einsatz.vorgang_id, quelle: m.posten.quelle, lv_position_id: m.posten.lv_position_id, material_id: m.posten.material_id }));
      body.stundensatz = satz > 0 ? String(satz) : "0";
    } else if (nachAngebot) {
      body.grundlage = "angebot";
    } else {
      body.vorgang_ids = [...gewaehlt];
      body.stundensatz = satz > 0 ? String(satz) : "0";
    }
    erstellen.mutate(body);
  };

  const umschalten = (setze: typeof setGewaehlt, id: string) =>
    setze((alt) => {
      const neu = new Set(alt);
      if (neu.has(id)) neu.delete(id);
      else neu.add(id);
      return neu;
    });

  const kopf = auftrag.data;
  const empfaenger = kopf ? (kopf.rechnung_an?.name ?? kopf.kunde_name) : null;

  return createPortal(
    <div className="panel-scrim fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !erstellen.isPending && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-titel`}
        onClick={(e) => e.stopPropagation()}
        className="ap-sheet-surface office-flaechen flex max-h-[calc(100vh-2rem)] w-[min(1080px,100%)] flex-col overflow-hidden rounded-[var(--radius-ap-blatt)] bg-panel shadow-float"
      >
        <div className="flex items-start justify-between gap-3 border-b border-sep px-6 pt-5 pb-4">
          <div className="min-w-0">
            <h2 id={`${uid}-titel`} className="ap-heading text-zeile font-semibold text-label">
              Rechnung erstellen
            </h2>
            {kopf && (
              <p className="flex min-w-0 items-center gap-2 text-fliess text-label2">
                <span className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-ap-sm)] bg-fill px-1.5 py-0.5 text-meta font-medium tabular-nums">
                  <Layers size={12} strokeWidth={1.75} aria-hidden="true" />
                  {kopf.auftragsnummer}
                </span>
                <span className="truncate">
                  {kopf.titel}
                  {kopf.kunde_name ? ` · ${kopf.kunde_name}` : ""}
                </span>
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} disabled={erstellen.isPending} aria-label="Schließen" className="btn-ap-toolbar shrink-0">
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {!a ? (
          <p className="px-6 py-10 text-center text-fliess text-label2">
            {abrechnung.error ? "Die Abrechnung des Auftrags konnte nicht geladen werden." : "Lädt…"}
          </p>
        ) : (
          <div className="grid min-h-0 flex-1 overflow-hidden md:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-5 overflow-y-auto px-6 py-5">
              <fieldset>
                <legend className="mb-2 text-sekundaer font-semibold text-label2">Was für eine Rechnung?</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {arten.map((x) => {
                    const aktiv = x.art === art;
                    return (
                      <label
                        key={x.art}
                        className={`flex cursor-pointer flex-col gap-0.5 rounded-[var(--radius-ap-md)] border px-3.5 py-3 ${
                          aktiv ? "border-label bg-card shadow-card" : "border-sepstrong bg-card"
                        } ${x.moeglich ? "" : "cursor-not-allowed opacity-55"}`}
                      >
                        <span className="flex items-center gap-2 text-fliess font-semibold text-label">
                          <input
                            type="radio"
                            name={`${uid}-art`}
                            checked={aktiv}
                            disabled={!x.moeglich}
                            onChange={() => setArt(x.art)}
                          />
                          {ART_TEXT[x.art].titel}
                        </span>
                        <span className="text-sekundaer text-label2">{x.moeglich ? ART_TEXT[x.art].text : x.grund}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {art === "rechnung" && (
                <section aria-labelledby={`${uid}-was`}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 id={`${uid}-was`} className="text-sekundaer font-semibold text-label2">
                      Was wird abgerechnet?
                    </h3>
                    {angenommen && (
                      <SegmentedControl
                        ariaLabel="Grundlage"
                        optionen={[
                          { wert: "aufwand", label: "Nach Aufwand" },
                          { wert: "angebot", label: "Nach Angebot" },
                        ]}
                        wert={grundlage}
                        onChange={setGrundlage}
                      />
                    )}
                  </div>
                  {nachAngebot ? (
                    <p className="rounded-[var(--radius-ap-md)] bg-fill px-4 py-3 text-fliess text-label">
                      Alle Positionen aus Angebot {a.angebot_nummer} ({euroGenau(wert)} netto) werden übernommen.
                    </p>
                  ) : (
                    <div className="card-ap overflow-hidden">
                      <table className="w-full text-left text-fliess">
                        <thead>
                          <tr className="text-sekundaer text-label3">
                            <th scope="col" className="w-10" />
                            <th scope="col" className="py-2 font-medium">Einsatz</th>
                            <th scope="col" className="py-2 pl-3 text-right font-medium">Zeit</th>
                            <th scope="col" className="py-2 pl-3 text-right font-medium">Lohn</th>
                            <th scope="col" className="py-2 pl-3 text-right font-medium">Material</th>
                            <th scope="col" className="py-2 pr-4 pl-3 text-right font-medium">Netto</th>
                          </tr>
                        </thead>
                        <tbody>
                          {a.einsaetze.map((e) => {
                            const waehlbar = e.fertig && e.posten.length > 0;
                            const stunden = e.posten.filter((p) => p.einheit === "Std").reduce((n, p) => n + zahl(p.menge), 0);
                            return (
                              <tr key={e.vorgang_id} className={`border-t-[0.5px] border-sep ${waehlbar ? "" : "text-label3"}`}>
                                <td className="w-10 pr-3 pl-4 align-middle">
                                  <input
                                    type="checkbox"
                                    aria-label={`${e.vorgangsnummer} abrechnen`}
                                    disabled={!waehlbar}
                                    checked={gewaehlt.has(e.vorgang_id)}
                                    onChange={() => umschalten(setGewaehlt, e.vorgang_id)}
                                  />
                                </td>
                                <td className="w-full max-w-0 py-2.5 pr-3">
                                  <span className={`block truncate ${waehlbar ? "font-semibold text-label" : ""}`}>
                                    {e.vorgangsnummer} {e.titel}
                                  </span>
                                </td>
                                {waehlbar ? (
                                  <>
                                    <td className="py-2.5 pl-3 text-right whitespace-nowrap tabular-nums text-label2">{stunden > 0 ? formatMinuten(stunden * 60) : "–"}</td>
                                    <td className="py-2.5 pl-3 text-right whitespace-nowrap tabular-nums text-label2">
                                      {euroGenau(zahl(e.lohn_netto) + zahl(e.stunden_ohne_satz) * satz)}
                                    </td>
                                    <td className="py-2.5 pl-3 text-right whitespace-nowrap tabular-nums text-label2">{euroGenau(e.material_netto)}</td>
                                    <td className="py-2.5 pr-4 pl-3 text-right font-semibold whitespace-nowrap tabular-nums text-label">
                                      {euroGenau(zahl(e.netto) + zahl(e.stunden_ohne_satz) * satz)}
                                    </td>
                                  </>
                                ) : (
                                  <td colSpan={4} className="py-2.5 pr-4 text-right whitespace-nowrap text-sekundaer">
                                    {e.fertig ? "nichts offen" : "noch nicht fertig"}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {art === "abschlag" && (
                <section className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sekundaer font-semibold text-label2">Höhe des Abschlags</h3>
                    <SegmentedControl
                      ariaLabel="Abschlag als"
                      optionen={[
                        { wert: "prozent", label: "Prozent" },
                        { wert: "betrag", label: "Betrag" },
                      ]}
                      wert={abschlagModus}
                      onChange={(m) => {
                        setAbschlagModus(m);
                        setAbschlagWert(m === "prozent" ? "30" : "");
                      }}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-fliess text-label">
                    <input
                      type="number"
                      min="0"
                      step={abschlagModus === "prozent" ? "1" : "0.01"}
                      value={abschlagWert}
                      onChange={(e) => setAbschlagWert(e.target.value)}
                      aria-label={abschlagModus === "prozent" ? "Prozent vom Auftragswert" : "Betrag netto"}
                      className="field-ap !w-32 shrink-0"
                    />
                    {abschlagModus === "prozent" ? `% von ${euroGenau(wert)} (Angebot ${a.angebot_nummer})` : "€ netto"}
                  </label>
                </section>
              )}

              {art === "schluss" && (
                <section className="space-y-3">
                  <p className="rounded-[var(--radius-ap-md)] bg-fill px-4 py-3 text-fliess text-label">
                    Positionen aus Angebot {a.angebot_nummer} ({euroGenau(wert)} netto)
                    {abschlaege > 0 ? `, abzüglich ${euroGenau(abschlaege)} aus Abschlägen` : ""}.
                  </p>
                  {mehr.length > 0 && (
                    <div>
                      <h3 className="mb-1.5 text-sekundaer font-semibold text-label2">Erfasst, aber nicht im Angebot</h3>
                      <ul className="card-ap divide-y-[0.5px] divide-sep">
                        {mehr.map((m) => {
                          const k = postenSchluessel(m.einsatz.vorgang_id, m.posten);
                          return (
                            <li key={k}>
                              <label className="flex items-center gap-3 px-3 py-2.5 text-fliess">
                                <input type="checkbox" checked={mehrGewaehlt.has(k)} onChange={() => umschalten(setMehrGewaehlt, k)} />
                                <span className="min-w-0 flex-1 truncate text-label">{m.posten.beschreibung}</span>
                                <span className="text-sekundaer text-label3">{m.einsatz.vorgangsnummer}</span>
                                <span className="w-24 text-right tabular-nums text-label">{euroGenau(m.posten.netto)}</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </section>
              )}

              {((art === "rechnung" && !nachAngebot && ohneSatz) ||
                (art === "schluss" && mehr.some((m) => m.posten.quelle === "zeit" && mehrGewaehlt.has(postenSchluessel(m.einsatz.vorgang_id, m.posten))))) && (
                <label className="flex flex-wrap items-center gap-2 text-fliess text-label">
                  Stundensatz für Arbeitszeit ohne hinterlegten Satz
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={stundensatz}
                    onChange={(e) => setStundensatz(e.target.value)}
                    aria-label="Stundensatz in Euro"
                    className="field-ap !w-28"
                  />
                  <span className="text-label2">€/Std</span>
                </label>
              )}
            </div>

            <aside className="flex flex-col gap-4 overflow-y-auto border-t border-sep bg-fill/50 px-6 py-5 md:border-t-0 md:border-l">
              <div>
                <h3 className="mb-1 text-sekundaer font-semibold text-label2">Ergibt</h3>
                {art === "rechnung" && !nachAngebot && (
                  <>
                    <p className="text-fliess text-label">
                      {summe.einsaetze} {summe.einsaetze === 1 ? "Einsatz" : "Einsätze"}
                      {summe.stunden > 0 ? ` · ${formatMinuten(summe.stunden * 60)} Std.` : ""}
                    </p>
                    <dl className="mt-2 space-y-1 text-fliess">
                      <div className="flex justify-between">
                        <dt className="text-label2">Lohn</dt>
                        <dd className="tabular-nums text-label">{euroGenau(summe.lohn)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-label2">Material</dt>
                        <dd className="tabular-nums text-label">{euroGenau(summe.material)}</dd>
                      </div>
                    </dl>
                  </>
                )}
                <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-sep pt-3">
                  <span className="text-fliess font-semibold text-label">Netto</span>
                  <span className="text-titel-mobil font-semibold tabular-nums text-label">{euroGenau(netto)}</span>
                </div>
                <p className="mt-1 text-sekundaer text-label3">zzgl. Umsatzsteuer</p>
              </div>
              {basis > 0 && (
                <div>
                  <h3 className="mb-1 text-sekundaer font-semibold text-label2">Auftrag danach</h3>
                  <p className="flex justify-between text-fliess text-label2">
                    <span>abgerechnet</span>
                    <span className="tabular-nums text-label">
                      {euroGenau(danach)} von {wert > 0 ? "" : "ca. "}
                      {euroGenau(basis)}
                    </span>
                  </p>
                  <Balken anteil={Math.round((danach / basis) * 100)} klasse="bg-label" />
                </div>
              )}
              <p className="mt-auto text-sekundaer text-label2">
                Es entsteht ein Entwurf. Positionen, Texte und Preise kannst du danach noch ändern.
              </p>
            </aside>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sep px-6 py-4">
          <p className="min-w-0 truncate text-sekundaer text-label2">
            {empfaenger && `Empfänger: ${empfaenger}`}
            {kopf?.kunden_referenz ? ` · Ihr Zeichen ${kopf.kunden_referenz}` : ""}
          </p>
          <div className="flex items-center gap-2">
            {erstellen.isError && (
              <p role="alert" className="text-sekundaer text-st-fehlt">
                {erstellen.error instanceof ApiError ? erstellen.error.message : "Der Entwurf konnte nicht angelegt werden."}
              </p>
            )}
            <button type="button" onClick={onClose} disabled={erstellen.isPending} className="btn-ap">
              Abbrechen
            </button>
            <button type="button" onClick={absenden} disabled={gesperrt} className="btn-ap-primary disabled:opacity-50">
              Entwurf erstellen
              <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
