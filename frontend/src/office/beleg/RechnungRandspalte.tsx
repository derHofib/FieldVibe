import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Box, CheckCircle2, Clock } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "../../api/client";
import { angeboteApi, rechnungenApi } from "../../api/endpoints";
import { Karte } from "../../components/apple/Karte";
import { Select } from "../../components/apple/Select";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { FehlerMeldung } from "../../components/Hinweiskasten";
import { VorgangHinzufuegen } from "../../components/rechnung/VorgangHinzufuegen";
import { useAuth } from "../../context/AuthContext";
import type { BelegPruefpunkt, Rechnung, RechnungPruefung, RechnungZahlungsart } from "../../types";
import { heuteIso } from "../../utils/format";
import { formatStunden } from "../../utils/rechnungAbrechnung";
import { offenAnzeige, offenLabel, rechnungsartVon } from "../../utils/rechnungsart";
import { steuergruppeLabel } from "../../utils/steuer";
import { formatEuroBetrag } from "./belegZeilen";

export function SummenZeile({ label, wert, stark = false }: { label: ReactNode; wert: string; stark?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${stark ? "font-semibold text-label" : "text-label2"}`}>
      <span>{label}</span>
      <span className="tabular-nums text-label">{wert}</span>
    </div>
  );
}

export function GrosserBetrag({ label, wert }: { label: string; wert: string }) {
  return (
    <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-sep pt-3">
      <span className="text-fliess font-semibold text-label">{label}</span>
      <span className="text-titel-mobil font-semibold tabular-nums text-label">{wert}</span>
    </div>
  );
}

function RechnungSumme({ rechnung }: { rechnung: Rechnung }) {
  const gruppen = rechnung.steuergruppen ?? [];
  const abzug = rechnung.positionen
    .filter((p) => !!p.abschlag_rechnung_id)
    .reduce((n, p) => n + Number(p.gesamt), 0);
  const entwurf = rechnung.status === "entwurf";
  const gutschrift = rechnungsartVon(rechnung) === "gutschrift";
  return (
    <Karte titel="Summe">
      <div className="space-y-1 text-fliess">
        <SummenZeile label="Netto" wert={formatEuroBetrag(rechnung.betrag_netto)} />
        {gruppen.map((g) => (
          <SummenZeile key={`${g.kategorie}-${g.satz}`} label={steuergruppeLabel(g)} wert={formatEuroBetrag(g.steuer)} />
        ))}
        {abzug !== 0 && (
          <p className="text-sekundaer text-label3">darin angerechnete Abschläge {formatEuroBetrag(abzug)} netto</p>
        )}
        {entwurf || rechnung.status === "storniert" ? (
          <GrosserBetrag label={gutschrift ? "Gutschrift" : "Zu zahlen"} wert={formatEuroBetrag(rechnung.betrag_brutto)} />
        ) : (
          <>
            <div className="mt-2 space-y-1 border-t border-sep pt-2">
              <SummenZeile label="Brutto" wert={formatEuroBetrag(rechnung.betrag_brutto)} stark />
              {!gutschrift && <SummenZeile label="Bezahlt" wert={formatEuroBetrag(rechnung.bezahlter_betrag)} />}
            </div>
            <GrosserBetrag label={gutschrift ? "Guthaben" : offenLabel(rechnung.offener_betrag)} wert={formatEuroBetrag(offenAnzeige(rechnung.offener_betrag))} />
          </>
        )}
      </div>
    </Karte>
  );
}

function PruefIcon({ punkt }: { punkt: BelegPruefpunkt }) {
  if (punkt.ok) return <CheckCircle2 size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-st-erledigt" aria-hidden="true" />;
  return (
    <AlertTriangle
      size={16}
      strokeWidth={1.75}
      className={`mt-0.5 shrink-0 ${punkt.pflicht ? "text-st-fehlt" : "text-st-arbeit"}`}
      aria-hidden="true"
    />
  );
}

/** Prüfliste „Bereit zum Senden“ (Konzept 3.5): steht die ganze Zeit neben dem
 * Beleg, jede Warnung mit Sprung zur Korrektur. */
export function Pruefliste({
  punkte,
  sonstige = [],
  aktion,
}: {
  punkte: BelegPruefpunkt[];
  sonstige?: string[];
  aktion: (punkt: BelegPruefpunkt) => ReactNode;
}) {
  const ok = punkte.filter((p) => p.ok).length;
  return (
    <Karte titel="Bereit zum Senden" aktion={<span className="text-sekundaer text-label2">{ok} von {punkte.length}</span>}>
      <ul className="space-y-2 text-fliess">
        {punkte.map((p) => (
          <li key={p.schluessel} className="flex items-start gap-2">
            <PruefIcon punkt={p} />
            <div className="min-w-0 flex-1">
              <div className={`flex items-baseline justify-between gap-2 ${p.ok ? "text-label" : "font-semibold text-label"}`}>
                <span>
                  {p.titel}
                  <span className="sr-only">{p.ok ? " (erfüllt)" : p.pflicht ? " (fehlt, sperrt den Versand)" : " (Hinweis)"}</span>
                </span>
                {!p.ok && aktion(p)}
              </div>
              {!p.ok &&
                p.meldungen.map((m) => (
                  <p key={m} className="text-sekundaer text-label2">
                    {m}
                  </p>
                ))}
            </div>
          </li>
        ))}
        {sonstige.map((m) => (
          <li key={m} className="flex items-start gap-2">
            <AlertTriangle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-st-fehlt" aria-hidden="true" />
            <span className="text-sekundaer text-label">{m}</span>
          </li>
        ))}
      </ul>
    </Karte>
  );
}

function Abrechenbar({ rechnung }: { rechnung: Rechnung }) {
  const [offen, setOffen] = useState<string | null | undefined>(undefined);
  const imAuftrag = !!rechnung.auftrag_id;
  const { data: vorgaenge = [] } = useQuery({
    queryKey: ["rechnungen", "abrechenbare-vorgaenge", imAuftrag ? `auftrag-${rechnung.auftrag_id}` : rechnung.kunde_id],
    queryFn: () =>
      imAuftrag
        ? rechnungenApi.abrechenbareVorgaengeImAuftrag(rechnung.auftrag_id!)
        : rechnungenApi.abrechenbareVorgaenge(rechnung.kunde_id),
  });
  if (vorgaenge.length === 0) return null;
  const stunden = vorgaenge.reduce((n, v) => n + Number(v.stunden_mit_svs) + Number(v.stunden_ohne_svs), 0);
  const material = vorgaenge.reduce((n, v) => n + v.material_offen, 0);
  return (
    <Karte titel={imAuftrag ? "Im Auftrag noch nicht abgerechnet" : "Beim Kunden noch nicht abgerechnet"}>
      <ul className="space-y-1.5 text-fliess">
        {stunden > 0 && (
          <li className="flex items-center gap-2 text-label">
            <Clock size={14} strokeWidth={1.75} className="text-label3" aria-hidden="true" />
            {formatStunden(stunden)} Arbeitszeit
          </li>
        )}
        {material > 0 && (
          <li className="flex items-center gap-2 text-label">
            <Box size={14} strokeWidth={1.75} className="text-label3" aria-hidden="true" />
            {material} {material === 1 ? "Material" : "Materialien"}
          </li>
        )}
        <li className="text-sekundaer text-label2">
          aus {vorgaenge.map((v) => v.vorgangsnummer).join(", ")}
        </li>
      </ul>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setOffen(vorgaenge.length === 1 ? vorgaenge[0].vorgang_id : null)} className="btn-ap flex-1">
          Übernehmen
        </button>
      </div>
      <VorgangHinzufuegen
        rechnungId={rechnung.id}
        kundeId={rechnung.kunde_id}
        offen={offen !== undefined}
        vorgangVorwahl={offen ?? null}
        onClose={() => setOffen(undefined)}
      />
    </Karte>
  );
}

export const ZAHLUNGSARTEN: { value: RechnungZahlungsart; label: string }[] = [
  { value: "ueberweisung", label: "Überweisung" },
  { value: "bar", label: "Bar" },
  { value: "karte", label: "Karte" },
  { value: "lastschrift", label: "Lastschrift" },
  { value: "sonstiges", label: "Sonstiges" },
];

function Zahlungen({ rechnung }: { rechnung: Rechnung }) {
  const queryClient = useQueryClient();
  const bestaetigen = useBestaetigung();
  const [form, setForm] = useState(false);
  const [betrag, setBetrag] = useState("");
  const [datum, setDatum] = useState(heuteIso());
  const [art, setArt] = useState<RechnungZahlungsart | "">("");
  const aktualisieren = (neu: Rechnung) => {
    queryClient.setQueryData(["rechnung", rechnung.id], neu);
    queryClient.invalidateQueries({ queryKey: ["rechnungen"] });
  };
  const erfassen = useMutation({
    meta: { erfolg: "Zahlung erfasst" },
    mutationFn: () => rechnungenApi.addZahlung(rechnung.id, { betrag, datum, zahlungsart: art || undefined }),
    onSuccess: (neu) => {
      aktualisieren(neu);
      setForm(false);
    },
  });
  const storno = useMutation({
    meta: { erfolg: "Zahlung storniert" },
    mutationFn: (zahlungId: string) => rechnungenApi.stornoZahlung(rechnung.id, zahlungId),
    onSuccess: aktualisieren,
  });
  const offenBar = rechnung.status === "versendet" || rechnung.status === "teilweise_bezahlt";
  const storniert = new Set(rechnung.zahlungen.map((z) => z.storniert_zahlung_id).filter(Boolean));
  return (
    <Karte
      titel="Zahlungen"
      aktion={
        offenBar && !form ? (
          <button
            type="button"
            onClick={() => {
              setBetrag(rechnung.offener_betrag);
              setForm(true);
            }}
            className="btn-ap-ghost px-2"
          >
            + Zahlung
          </button>
        ) : undefined
      }
    >
      {form && (
        <div className="mb-3 space-y-2">
          <div className="flex gap-2">
            <input type="number" step="0.01" value={betrag} onChange={(e) => setBetrag(e.target.value)} aria-label="Betrag" className="field-ap flex-1" />
            <input type="date" value={datum} max={heuteIso()} onChange={(e) => setDatum(e.target.value)} aria-label="Datum" className="field-ap w-36" />
          </div>
          <Select value={art} onChange={(e) => setArt(e.target.value as RechnungZahlungsart | "")} aria-label="Zahlungsart">
            <option value="">Zahlungsart (optional)</option>
            {ZAHLUNGSARTEN.map((z) => (
              <option key={z.value} value={z.value}>
                {z.label}
              </option>
            ))}
          </Select>
          {erfassen.isError && (
            <FehlerMeldung meldung={erfassen.error instanceof ApiError ? erfassen.error.message : "Zahlung konnte nicht erfasst werden"} />
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setForm(false)} className="btn-ap px-3">
              Abbrechen
            </button>
            <button type="button" disabled={!betrag || erfassen.isPending} onClick={() => erfassen.mutate()} className="btn-ap-primary px-3 disabled:opacity-50">
              Erfassen
            </button>
          </div>
        </div>
      )}
      {rechnung.zahlungen.length === 0 ? (
        <p className="text-sekundaer text-label2">Noch keine Zahlung erfasst.</p>
      ) : (
        <ul className="divide-y divide-sep text-fliess">
          {rechnung.zahlungen.map((z) => (
            <li key={z.id} className="flex items-center justify-between gap-2 py-1.5">
              <span className="text-label2">
                {new Date(z.datum).toLocaleDateString("de-DE")}
                {z.zahlungsart && ` · ${ZAHLUNGSARTEN.find((a) => a.value === z.zahlungsart)?.label ?? z.zahlungsart}`}
              </span>
              <span className="flex items-center gap-2">
                <span className={`font-medium tabular-nums ${Number(z.betrag) < 0 ? "text-st-fehlt" : "text-label"}`}>
                  {formatEuroBetrag(z.betrag)}
                </span>
                {Number(z.betrag) > 0 && rechnung.status !== "storniert" && !storniert.has(z.id) && (
                  <button
                    type="button"
                    disabled={storno.isPending}
                    onClick={async () => {
                      if (await bestaetigen({ titel: "Diese Zahlung stornieren?", bestaetigenLabel: "Stornieren" })) storno.mutate(z.id);
                    }}
                    className="text-sekundaer text-label2 hover:underline"
                  >
                    Storno
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Karte>
  );
}

function Verknuepfungen({ rechnung }: { rechnung: Rechnung }) {
  const eintraege: { id: string; text: string; wert: string }[] = [
    ...(rechnung.angerechnete_abschlaege ?? []).map((a) => ({
      id: a.rechnung_id,
      text: `Abschlag ${a.rechnungsnummer}`,
      wert: `${formatEuroBetrag(a.netto)} netto`,
    })),
    ...(rechnung.gutschriften ?? []).map((g) => ({ id: g.rechnung_id, text: `Gutschrift ${g.rechnungsnummer}`, wert: formatEuroBetrag(g.brutto) })),
  ];
  if (rechnung.storniert_rechnung_id) eintraege.push({ id: rechnung.storniert_rechnung_id, text: "Stornierte Rechnung", wert: "" });
  if (rechnung.bezug_rechnung_id) eintraege.push({ id: rechnung.bezug_rechnung_id, text: "Ursprungsrechnung", wert: "" });
  if (eintraege.length === 0) return null;
  return (
    <Karte titel="Zugehörige Belege">
      <ul className="space-y-1 text-fliess">
        {eintraege.map((e) => (
          <li key={e.id} className="flex items-baseline justify-between gap-2">
            <Link to={`/rechnungen/${e.id}`} className="link-fein text-label">
              {e.text}
            </Link>
            <span className="tabular-nums text-label2">{e.wert}</span>
          </li>
        ))}
      </ul>
    </Karte>
  );
}

/** Rechte Spalte des Rechnungs-Editors: im Entwurf Summe, Prüfliste und
 * Abrechenbares; danach Summe mit Zahlungen statt Prüfliste. */
export function RechnungRandspalte({
  rechnung,
  pruefung,
  onPositionenFokus,
}: {
  rechnung: Rechnung;
  pruefung: RechnungPruefung | undefined;
  onPositionenFokus: () => void;
}) {
  const { hatRecht } = useAuth();
  const queryClient = useQueryClient();
  const entwurf = rechnung.status === "entwurf";
  const art = rechnungsartVon(rechnung);
  const anrechenbarPruefen = entwurf && !!rechnung.angebot_id && (art === "rechnung" || art === "schluss");
  const { data: angebot } = useQuery({
    queryKey: ["angebot", rechnung.angebot_id],
    queryFn: () => angeboteApi.get(rechnung.angebot_id!),
    enabled: anrechenbarPruefen,
    retry: false,
  });
  const angerechnet = new Set((rechnung.angerechnete_abschlaege ?? []).map((a) => a.rechnung_id));
  const hatAnrechenbare =
    !!angebot &&
    (!angebot.schlussrechnung_id || angebot.schlussrechnung_id === rechnung.id) &&
    (angebot.abschlaege ?? []).some((a) => a.status !== "entwurf" && !angerechnet.has(a.rechnung_id));
  const anrechnen = useMutation({
    mutationFn: () => rechnungenApi.abschlaegeAnrechnen(rechnung.id),
    onSuccess: (neu) => {
      queryClient.setQueryData(["rechnung", rechnung.id], neu);
      queryClient.invalidateQueries({ queryKey: ["rechnung-pruefung", rechnung.id] });
      queryClient.invalidateQueries({ queryKey: ["angebot", neu.angebot_id] });
    },
  });

  const punkte: BelegPruefpunkt[] = [...(pruefung?.punkte ?? [])];
  if (hatAnrechenbare && !punkte.some((p) => p.schluessel === "abschlaege")) {
    punkte.push({ schluessel: "abschlaege", titel: "Abschlag noch nicht angerechnet", ok: false, pflicht: false, meldungen: [] });
  }

  const sprung = (p: BelegPruefpunkt) => {
    if (p.schluessel === "positionen") {
      return (
        <button type="button" onClick={onPositionenFokus} className="link-fein shrink-0 text-sekundaer font-medium text-label">
          Ergänzen
        </button>
      );
    }
    if (p.schluessel === "abschlaege" && hatAnrechenbare && hatRecht("abrechnung", "erstellen")) {
      return (
        <button type="button" disabled={anrechnen.isPending} onClick={() => anrechnen.mutate()} className="link-fein shrink-0 text-sekundaer font-medium text-label">
          Anrechnen
        </button>
      );
    }
    if (p.schluessel === "empfaenger" || p.schluessel === "leitweg_id") {
      return (
        <Link to={`/kunden/${rechnung.kunde_id}`} className="link-fein shrink-0 text-sekundaer font-medium text-label">
          Ergänzen
        </Link>
      );
    }
    return null;
  };

  return (
    <div className="space-y-4">
      <RechnungSumme rechnung={rechnung} />
      {entwurf ? (
        <>
          {pruefung && <Pruefliste punkte={punkte} sonstige={pruefung.sonstige} aktion={sprung} />}
          {anrechnen.isError && (
            <FehlerMeldung alsKasten meldung={anrechnen.error instanceof ApiError ? anrechnen.error.message : "Abschläge konnten nicht angerechnet werden"} />
          )}
          {hatRecht("abrechnung", "erstellen") && <Abrechenbar rechnung={rechnung} />}
        </>
      ) : (
        art !== "gutschrift" && rechnung.status !== "storniert" && <Zahlungen rechnung={rechnung} />
      )}
      <Verknuepfungen rechnung={rechnung} />
    </div>
  );
}
