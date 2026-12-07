import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Clock, FileText, Package, Plus, Receipt } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { rechnungenApi } from "../../api/endpoints";
import { Karte } from "../../components/apple/Karte";
import { StatusPille } from "../../components/apple/StatusPille";
import type { StatusKey } from "../../components/apple/status";
import { SymbolKachel } from "../../components/apple/SymbolKachel";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useAuth } from "../../context/AuthContext";
import type { AuftragAbrechnung, AuftragBeleg, AuftragDetail } from "../../types";
import { formatDatum } from "../../utils/format";
import { RECHNUNGSART_LABEL } from "../../utils/rechnungsart";
import { RechnungAnAbschnitt } from "./RechnungAnAbschnitt";
import { useAuftragAktualisieren } from "./useAuftragAktualisieren";
import {
  type AssistentArt,
  abrechnungsSchritte,
  euroGenau,
  mehraufwand,
  postenSchluessel,
  rechnungsArten,
} from "./auftragAbrechnung";
import { formatMinuten } from "./auftragDarstellung";

const kurzDatum = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) : "";

function belegStatus(b: AuftragBeleg): { ton: StatusKey; text: string } {
  if (b.ist_storno || b.status === "storniert") return { ton: "geplant", text: "Storniert" };
  if (b.art === "angebot") {
    if (b.status === "angenommen") return { ton: "erledigt", text: `Angenommen${b.erledigt_am ? ` am ${kurzDatum(b.erledigt_am)}` : ""}` };
    if (b.status === "versendet") return { ton: "neu", text: `Versendet${b.versendet_am ? ` am ${kurzDatum(b.versendet_am)}` : ""}` };
    if (b.status === "abgelehnt") return { ton: "fehlt", text: "Abgelehnt" };
    if (b.status === "widerrufen") return { ton: "arbeit", text: "Widerrufen" };
    return { ton: "geplant", text: "Entwurf" };
  }
  if (b.status === "bezahlt") return { ton: "erledigt", text: `Bezahlt${b.erledigt_am ? ` am ${kurzDatum(b.erledigt_am)}` : ""}` };
  if (b.ist_ueberfaellig) return { ton: "fehlt", text: "Überfällig" };
  if (b.status === "teilweise_bezahlt") return { ton: "arbeit", text: "Teilbezahlt" };
  if (b.status === "versendet") return { ton: "neu", text: `Versendet${b.versendet_am ? ` am ${kurzDatum(b.versendet_am)}` : ""}` };
  return { ton: "geplant", text: "Entwurf" };
}

const belegPfad = (b: AuftragBeleg) => (b.art === "angebot" ? `/angebote/${b.id}` : `/rechnungen/${b.id}`);
const belegArt = (b: AuftragBeleg) => (b.art === "angebot" ? "Angebot" : RECHNUNGSART_LABEL[b.rechnungsart ?? "rechnung"]);

function Abrechnungsstand({ a, kompakt = false }: { a: AuftragAbrechnung; kompakt?: boolean }) {
  const wert = Number(a.auftragswert_netto ?? 0);
  const abgerechnet = Number(a.abgerechnet_netto);
  const bezahlt = Number(a.bezahlt_netto);
  const offenePosten = Number(a.offene_posten_netto);
  const mehr = mehraufwand(a).reduce((n, m) => n + Number(m.posten.netto), 0);
  const basis = wert > 0 ? Math.max(wert, abgerechnet) : abgerechnet + offenePosten;
  const anteil = (x: number) => (basis > 0 ? Math.max(0, Math.min(100, (x / basis) * 100)) : 0);
  const rechnungen = a.belege.filter((b) => b.art === "rechnung" && b.status !== "entwurf" && b.status !== "storniert" && !b.ist_storno);
  const abschlaege = rechnungen.filter((b) => b.rechnungsart === "abschlag").length;
  const letzteZahlung = rechnungen.map((b) => b.erledigt_am).filter((d): d is string => !!d).sort().at(-1);

  const spalte = (label: string, betrag: string, zusatz: ReactNode) => (
    <div className="min-w-0">
      <div className="text-sekundaer text-label2">{label}</div>
      <div className="mt-0.5 text-[22px] leading-7 font-semibold tabular-nums text-label">{betrag}</div>
      <div className="text-sekundaer text-label3">{zusatz}</div>
    </div>
  );

  return (
    <Karte titel="Abrechnungsstand" aktion={<span className="text-sekundaer text-label3">alle Beträge netto</span>}>
      <div className={`grid grid-cols-2 gap-4 ${kompakt ? "" : "lg:grid-cols-4"}`}>
        {spalte("Auftragswert", a.auftragswert_netto != null ? euroGenau(wert) : "–", a.angebot_nummer ? `Angebot ${a.angebot_nummer}` : "kein Angebot")}
        {spalte(
          "Abgerechnet",
          euroGenau(abgerechnet),
          [wert > 0 ? `${Math.round((abgerechnet / wert) * 100)} %` : null, abschlaege > 0 ? `${abschlaege} ${abschlaege === 1 ? "Abschlag" : "Abschläge"}` : null]
            .filter(Boolean)
            .join(" · ") || (Number(a.entwurf_netto) > 0 ? `${euroGenau(a.entwurf_netto)} im Entwurf` : "noch nichts"),
        )}
        {spalte("Bezahlt", euroGenau(bezahlt), letzteZahlung ? `am ${formatDatum(letzteZahlung)}` : "–")}
        {spalte(
          "Noch abzurechnen",
          a.noch_abzurechnen_netto != null ? euroGenau(a.noch_abzurechnen_netto) : euroGenau(offenePosten),
          mehr > 0 ? (
            <span className="text-st-arbeit">plus {euroGenau(mehr)} Mehraufwand</span>
          ) : a.noch_abzurechnen_netto == null && Number(a.offene_stunden_ohne_satz) > 0 ? (
            `plus ${formatMinuten(Number(a.offene_stunden_ohne_satz) * 60)} Std. ohne Satz`
          ) : (
            ""
          ),
        )}
      </div>
      <div aria-hidden="true" className="mt-4 flex h-2 overflow-hidden rounded-full bg-fill2">
        <div className="h-full bg-st-erledigt-dot" style={{ width: `${anteil(bezahlt)}%` }} />
        <div className="h-full bg-label" style={{ width: `${anteil(abgerechnet - bezahlt)}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-sekundaer text-label2">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-st-erledigt-dot" />bezahlt</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-label" />abgerechnet, offen</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-fill2" />noch abzurechnen</span>
      </div>
    </Karte>
  );
}

function Belege({
  a,
  darfErstellen,
  onAssistent,
  kompakt = false,
}: {
  a: AuftragAbrechnung;
  darfErstellen: boolean;
  onAssistent: (art: AssistentArt) => void;
  kompakt?: boolean;
}) {
  const navigate = useNavigate();
  const abschlagMoeglich = rechnungsArten(a).find((x) => x.art === "abschlag")?.moeglich;
  return (
    <Karte
      titel="Belege"
      innen={false}
      aktion={
        darfErstellen &&
        abschlagMoeglich && (
          <button type="button" onClick={() => onAssistent("abschlag")} className="btn-ap-ghost">
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
            Abschlag
          </button>
        )
      }
    >
      {a.belege.length === 0 ? (
        <p className="px-4 pb-4 text-fliess text-label2">Noch kein Angebot und keine Rechnung.</p>
      ) : (
        <ul>
          {a.belege.map((b) => {
            const st = belegStatus(b);
            return (
              <li key={`${b.art}-${b.id}`} className="flex items-center gap-3 border-t-[0.5px] border-sep px-4 py-2.5">
                {!kompakt && <SymbolKachel icon={b.art === "angebot" ? FileText : Receipt} groesse={30} />}
                <button type="button" onClick={() => navigate(belegPfad(b))} className="min-w-0 flex-1 truncate text-left text-fliess">
                  <span className="font-semibold text-label">{belegArt(b)}</span>{" "}
                  <span className="text-label2 tabular-nums">{b.status === "entwurf" && b.art === "rechnung" ? "Entwurf" : b.nummer}</span>
                </button>
                <StatusPille status={st.ton} label={st.text} />
                <span className={`${kompakt ? "" : "w-24"} shrink-0 text-right font-semibold tabular-nums text-label`}>{euroGenau(b.netto)}</span>
                {!kompakt && (
                  <span className="w-32 shrink-0 text-right">
                    {b.status === "entwurf" ? (
                      <button type="button" onClick={() => navigate(belegPfad(b))} className="btn-ap">
                        Weiter bearbeiten
                      </button>
                    ) : b.art === "rechnung" && Number(b.offen ?? 0) > 0 && !b.ist_storno ? (
                      <span className="text-sekundaer text-label2">{euroGenau(b.offen ?? 0)} offen</span>
                    ) : null}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Karte>
  );
}

function Mehraufwand({ a, darfErstellen, onAssistent }: { a: AuftragAbrechnung; darfErstellen: boolean; onAssistent: (art: AssistentArt) => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const posten = mehraufwand(a);
  const [gewaehlt, setGewaehlt] = useState<ReadonlySet<string>>(() => new Set(posten.map((m) => postenSchluessel(m.einsatz.vorgang_id, m.posten))));
  const uebernehmen = useMutation({
    // In den vorhandenen Schluss-Entwurf je Einsatz über die bestehende Übernahme; der Server sperrt dabei die Posten.
    mutationFn: async () => {
      const je = new Map<string, { quelle: (typeof posten)[number]["posten"]["quelle"]; lv_position_id: string | null; material_id: string | null }[]>();
      for (const m of posten) {
        if (!gewaehlt.has(postenSchluessel(m.einsatz.vorgang_id, m.posten))) continue;
        const liste = je.get(m.einsatz.vorgang_id) ?? [];
        liste.push({ quelle: m.posten.quelle, lv_position_id: m.posten.lv_position_id ?? null, material_id: m.posten.material_id ?? null });
        je.set(m.einsatz.vorgang_id, liste);
      }
      for (const [vorgangId, auswahl] of je) {
        await rechnungenApi.vorgangUebernehmen(a.schluss_entwurf_id!, { vorgang_id: vorgangId, stundensatz: "0", auswahl });
      }
      return a.schluss_entwurf_id!;
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ["rechnungen"] });
      navigate(`/rechnungen/${id}`);
    },
  });
  if (posten.length === 0) return null;
  const summe = posten.reduce((n, m) => n + Number(m.posten.netto), 0);
  const schlussMoeglich = rechnungsArten(a).find((x) => x.art === "schluss");

  return (
    <Karte
      titel={
        <span className="flex items-center gap-2">
          Erfasst, aber nicht im Angebot
          <span className="rounded-[var(--radius-ap-pill)] bg-st-arbeit-bg px-2 text-sekundaer font-medium text-st-arbeit tabular-nums">{euroGenau(summe)}</span>
        </span>
      }
      innen={false}
      aktion={
        darfErstellen &&
        (a.schluss_entwurf_id ? (
          <button type="button" disabled={gewaehlt.size === 0 || uebernehmen.isPending} onClick={() => uebernehmen.mutate()} className="btn-ap disabled:opacity-50">
            In Schlussrechnung übernehmen
          </button>
        ) : (
          <button
            type="button"
            disabled={!schlussMoeglich?.moeglich}
            title={schlussMoeglich?.moeglich ? undefined : schlussMoeglich?.grund}
            onClick={() => onAssistent("schluss")}
            className="btn-ap disabled:opacity-50"
          >
            In Schlussrechnung übernehmen
          </button>
        ))
      }
    >
      {uebernehmen.isError && (
        <p role="alert" className="px-4 pb-2 text-sekundaer text-st-fehlt">
          {uebernehmen.error instanceof ApiError ? uebernehmen.error.message : "Die Posten konnten nicht übernommen werden."}
        </p>
      )}
      <ul>
        {posten.map((m) => {
          const k = postenSchluessel(m.einsatz.vorgang_id, m.posten);
          const Icon = m.posten.quelle === "material" ? Package : Clock;
          return (
            <li key={k} className="border-t-[0.5px] border-sep">
              <label className="flex items-center gap-3 px-4 py-2.5 text-fliess">
                {a.schluss_entwurf_id && darfErstellen && (
                  <input
                    type="checkbox"
                    checked={gewaehlt.has(k)}
                    onChange={() =>
                      setGewaehlt((alt) => {
                        const neu = new Set(alt);
                        if (neu.has(k)) neu.delete(k);
                        else neu.add(k);
                        return neu;
                      })
                    }
                  />
                )}
                <Icon size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-label3" />
                <span className="min-w-0 flex-1 truncate text-label">{m.posten.beschreibung}</span>
                <span className="rounded-[var(--radius-ap-sm)] bg-fill px-1.5 py-0.5 text-meta font-medium text-label2">{m.einsatz.vorgangsnummer}</span>
                <span className="w-24 text-right text-label2 tabular-nums">
                  {Number(m.posten.menge).toLocaleString("de-DE")} {m.posten.einheit}
                </span>
                <span className="w-24 text-right font-semibold tabular-nums text-label">
                  {Number(m.posten.netto) > 0 ? euroGenau(m.posten.netto) : "ohne Satz"}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </Karte>
  );
}

function NochNichtAbgerechnet({ a, darfErstellen, onAssistent }: { a: AuftragAbrechnung; darfErstellen: boolean; onAssistent: (art: AssistentArt) => void }) {
  const offen = a.einsaetze.filter((e) => e.posten.length > 0);
  if (offen.length === 0 || a.angebot_status === "angenommen") return null;
  return (
    <Karte
      titel="Erfasst, noch nicht abgerechnet"
      innen={false}
      aktion={
        darfErstellen && (
          <button type="button" onClick={() => onAssistent("rechnung")} className="btn-ap">
            Rechnung erstellen
          </button>
        )
      }
    >
      <ul>
        {offen.map((e) => (
          <li key={e.vorgang_id} className="flex items-center gap-3 border-t-[0.5px] border-sep px-4 py-2.5 text-fliess">
            <span className="shrink-0 text-sekundaer text-label3 tabular-nums">{e.vorgangsnummer}</span>
            <span className="min-w-0 flex-1 truncate font-semibold text-label">{e.titel}</span>
            {!e.fertig && <span className="text-sekundaer text-label3">noch nicht fertig</span>}
            {Number(e.stunden_ohne_satz) > 0 && (
              <span className="text-sekundaer text-label2 tabular-nums">{formatMinuten(Number(e.stunden_ohne_satz) * 60)} Std. ohne Satz</span>
            )}
            <span className="w-28 text-right font-semibold tabular-nums text-label">{euroGenau(e.netto)}</span>
          </li>
        ))}
      </ul>
    </Karte>
  );
}

function ErgebnisKarte({ a }: { a: AuftragAbrechnung }) {
  const e = a.ergebnis;
  if (!e) return null;
  const zeile = (label: string, wert: string, stark = false) => (
    <div className={`flex justify-between gap-3 ${stark ? "border-t border-sep pt-2 font-semibold text-label" : "text-label2"}`}>
      <span>{label}</span>
      <span className="tabular-nums text-label">{wert}</span>
    </div>
  );
  return (
    <Karte titel="Ergebnis bisher">
      <div className="space-y-1.5 text-fliess">
        {zeile(a.auftragswert_netto != null ? "Erlös (Auftragswert)" : "Erlös (abgerechnet)", euroGenau(e.erloes_netto))}
        {zeile("Material und Fremdleistung", euroGenau(-Number(e.material_kosten)))}
        {zeile(`Lohn ${formatMinuten(e.lohn_minuten)} Std.`, euroGenau(-Number(e.lohn_kosten)))}
        {zeile("Deckungsbeitrag", `${euroGenau(e.deckungsbeitrag)}${e.prozent != null ? ` · ${Math.round(e.prozent)} %` : ""}`, true)}
      </div>
      <p className="mt-2 text-sekundaer text-label3">
        {e.kostensatz_fehlt ? "Ohne hinterlegten Kostensatz je Stunde ist der Lohn mit 0 € gerechnet. " : ""}
        Sichtbar nur mit Recht „Budget sehen“.
      </p>
    </Karte>
  );
}

function Schritte({ a }: { a: AuftragAbrechnung }) {
  return (
    <Karte titel="Abrechnung in Schritten">
      <ol className="space-y-2 text-fliess">
        {abrechnungsSchritte(a).map((s) => (
          <li key={s.text} className="flex items-center gap-2.5">
            {s.erledigt ? (
              <CheckCircle2 size={17} strokeWidth={1.75} className="shrink-0 text-st-erledigt" aria-hidden="true" />
            ) : (
              <Circle size={17} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />
            )}
            <span className={`min-w-0 flex-1 ${s.erledigt ? "text-label" : "font-medium text-label"}`}>
              {s.text}
              <span className="sr-only">{s.erledigt ? " (erledigt)" : " (offen)"}</span>
            </span>
            {s.datum && <span className="text-sekundaer text-label3 tabular-nums">{kurzDatum(s.datum)}</span>}
          </li>
        ))}
      </ol>
    </Karte>
  );
}

/** Reiter "Abrechnung" (Konzept 5.2, ersetzt "Positionen"): Stand, Belege in zeitlicher Folge, was über das Angebot
 * hinaus erfasst ist, rechts Ergebnis, Empfänger und Schritte. */
export function AuftragAbrechnungReiter({
  auftrag,
  abrechnung,
  fehler,
  onErneut,
  onAssistent,
  kompakt = false,
}: {
  auftrag: AuftragDetail;
  abrechnung: AuftragAbrechnung | undefined;
  fehler: unknown;
  onErneut: () => void;
  onAssistent: (art: AssistentArt) => void;
  /** Schmale Schnellansicht: nur Stand, Belege und offene Posten untereinander. */
  kompakt?: boolean;
}) {
  const { hatRecht } = useAuth();
  const aktualisieren = useAuftragAktualisieren(auftrag.id);
  const darfErstellen = hatRecht("abrechnung", "erstellen") && !!auftrag.kunde_id;
  if (fehler && !abrechnung) return <FehlerZustand fehler={fehler} was="Die Abrechnung" onErneut={onErneut} />;
  if (!abrechnung) return <p className="py-10 text-center text-fliess text-label2">Lädt…</p>;
  if (kompakt) {
    return (
      <div className="space-y-4">
        <Abrechnungsstand a={abrechnung} kompakt />
        <Belege a={abrechnung} darfErstellen={darfErstellen} onAssistent={onAssistent} kompakt />
        <NochNichtAbgerechnet a={abrechnung} darfErstellen={darfErstellen} onAssistent={onAssistent} />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
      <div className="min-w-0 space-y-4">
        <Abrechnungsstand a={abrechnung} />
        <Belege a={abrechnung} darfErstellen={darfErstellen} onAssistent={onAssistent} />
        <Mehraufwand key={abrechnung.schluss_entwurf_id ?? "neu"} a={abrechnung} darfErstellen={darfErstellen} onAssistent={onAssistent} />
        <NochNichtAbgerechnet a={abrechnung} darfErstellen={darfErstellen} onAssistent={onAssistent} />
      </div>
      <div className="min-w-0 space-y-4 xl:sticky xl:top-5">
        <ErgebnisKarte a={abrechnung} />
        <Karte titel="Rechnung geht an">
          <RechnungAnAbschnitt
            auftraggeberId={auftrag.kunde_id}
            auftraggeberName={auftrag.kunde_name}
            rechnungAn={auftrag.rechnung_an}
            laeuft={aktualisieren.isPending}
            speichern={(rechnungAnKundeId, onFertig) =>
              aktualisieren.mutate({ rechnung_an_kunde_id: rechnungAnKundeId }, { onSuccess: onFertig })
            }
          />
          {!auftrag.kunde_id && <p className="text-fliess text-label2">Der Auftrag hat noch keinen Auftraggeber.</p>}
        </Karte>
        <Schritte a={abrechnung} />
      </div>
    </div>
  );
}
