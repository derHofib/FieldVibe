import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers, Plus, Receipt, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { kundenApi, rechnungenApi } from "../../api/endpoints";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { StatusPille } from "../../components/apple/StatusPille";
import type { StatusKey } from "../../components/apple/status";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { NeueRechnungForm } from "../../components/NeueRechnungForm";
import { kundenOptionen, rechnungFelder, rechnungServerParameter } from "../../components/rechnung/rechnungenFilter";
import { SkeletonList } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import type { BelegKennzahl, Rechnung, RechnungenFilter, RechnungStatus } from "../../types";
import { formatDatum } from "../../utils/format";
import { istModulAktiv } from "../../utils/module";
import { RECHNUNGSART_LABEL, rechnungsartVon } from "../../utils/rechnungsart";
import { auftragLink } from "../../utils/verknuepfung";
import { formatEuroBetrag } from "../beleg/belegZeilen";
import { SeitenKopf } from "../OfficeUi";
import { SortierbareTabelle, type Spalte } from "../SortierbareTabelle";
import { AbrechenbarBlock, NeueRechnungStart } from "./AbrechenbarBlock";
import { RechnungAusAuftragDialog } from "./RechnungAusAuftragDialog";
import { ErinnernDialog, ZahlungErfassenPopover } from "./RechnungZeilenAktionen";
import { type RechnungKachel, kachelAusParam, kachelFilter, monatsName, zeilenAktion } from "./rechnungListe";

const SEITENGROESSE = 50;

const STATUS_TON: Record<RechnungStatus, StatusKey> = {
  entwurf: "geplant",
  versendet: "neu",
  teilweise_bezahlt: "arbeit",
  bezahlt: "erledigt",
  storniert: "geplant",
};

const STATUS_LABEL: Record<RechnungStatus, string> = {
  entwurf: "Entwurf",
  versendet: "Versendet",
  teilweise_bezahlt: "Teilbezahlt",
  bezahlt: "Bezahlt",
  storniert: "Storniert",
};

function statusVon(r: Rechnung): { ton: StatusKey; label: string } {
  if (r.ist_ueberfaellig) return { ton: "fehlt", label: r.tage_ueberfaellig > 0 ? `${r.tage_ueberfaellig} ${r.tage_ueberfaellig === 1 ? "Tag" : "Tage"} überfällig` : "Überfällig" };
  return { ton: STATUS_TON[r.status], label: STATUS_LABEL[r.status] };
}

function Kachel({
  label,
  wert,
  text,
  punkt,
  aktiv,
  onClick,
}: {
  label: string;
  wert: string;
  text: string;
  punkt?: string;
  aktiv: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={aktiv}
      onClick={onClick}
      className={`card-ap min-w-0 px-[18px] py-3.5 text-left hover:bg-fill ${aktiv ? "outline-2 outline-acc" : ""}`}
    >
      <span className="flex items-center gap-1.5 truncate text-sekundaer font-medium text-label2">
        {punkt && <span className={`h-2 w-2 shrink-0 rounded-full ${punkt}`} aria-hidden="true" />}
        {label}
      </span>
      <span className="mt-1 block truncate text-[24px] leading-8 font-semibold tracking-[-0.02em] tabular-nums text-label">{wert}</span>
      <span className="block truncate text-sekundaer text-label2">{text}</span>
    </button>
  );
}

const anzahlText = (k: BelegKennzahl | undefined, einzahl: string, mehrzahl: string) =>
  k ? `${k.anzahl} ${k.anzahl === 1 ? einzahl : mehrzahl}` : "";

/** Rechnungen als Arbeitsliste (Konzept 5.3): Kacheln mit Zahlen über alle Rechnungen sind zugleich Filter, oben
 * "Fertig und noch nicht abgerechnet", je Zeile die Aktion, die der Stand verlangt. Angebote haben eine eigene Seite. */
export function OfficeRechnungenPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { currentUser, hatRecht } = useAuth();
  const darfAnlegen = hatRecht("abrechnung", "erstellen");
  const darfBearbeiten = hatRecht("abrechnung", "bearbeiten");
  const darfAuftraegeSehen = hatRecht("vorgaenge", "sehen") && istModulAktiv(currentUser, "abrechnung");
  const darfKundenSehen = hatRecht("kunden", "sehen");
  const [neu, setNeu] = useState<"start" | "ohne" | null>(null);
  const [assistentAuftrag, setAssistentAuftrag] = useState<string | null>(null);
  const [zahlung, setZahlung] = useState<{ rechnung: Rechnung; anker: HTMLElement } | null>(null);
  const [erinnern, setErinnern] = useState<Rechnung | null>(null);

  const kachel = kachelAusParam(params.get("kachel"));
  const setzeKachel = (k: RechnungKachel | null) => {
    const neuParams = new URLSearchParams(params);
    if (!k || k === kachel) neuParams.delete("kachel");
    else neuParams.set("kachel", k);
    setParams(neuParams, { replace: true });
  };

  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list(), enabled: darfKundenSehen });
  const kundenOpt = useMemo(() => kundenOptionen(kunden), [kunden]);
  const kundeVon = (id: string) => kunden?.find((k) => k.id === id);
  const felder = useMemo(() => rechnungFelder(kundenOpt), [kundenOpt]);
  const zustand = useFilterZustand({ felder });

  const kennzahlen = useQuery({ queryKey: ["rechnungen", "kennzahlen"], queryFn: () => rechnungenApi.kennzahlen() });
  const abrechenbar = useQuery({
    queryKey: ["rechnungen", "abrechenbare-auftraege"],
    queryFn: () => rechnungenApi.abrechenbareAuftraege(),
    enabled: darfAuftraegeSehen,
  });
  const abrechenbareAuftraege = abrechenbar.data ?? [];
  const abrechenbarSumme = abrechenbareAuftraege.reduce((n, a) => n + Number(a.netto), 0);

  // Die Kachel gewinnt über gleichartige Bedingungen der Filterleiste (Status, Überfällig).
  const filter: RechnungenFilter = {
    ...rechnungServerParameter(zustand.bedingungen),
    ...kachelFilter(kachel),
    q: zustand.sucheVerzoegert.trim() || undefined,
  };
  const nurAbrechenbar = kachel === "abrechenbar";
  const rechnungen = useInfiniteQuery({
    queryKey: ["rechnungen", "office-liste", filter],
    queryFn: ({ pageParam }) => rechnungenApi.list({ ...filter, limit: SEITENGROESSE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (letzte, seiten) => {
      const geladen = seiten.reduce((n, s) => n + s.eintraege.length, 0);
      return geladen < letzte.gesamt_anzahl ? geladen : undefined;
    },
    enabled: !nurAbrechenbar,
  });
  const zeilen = rechnungen.data?.pages.flatMap((s) => s.eintraege) ?? [];
  const k = kennzahlen.data;

  const spalten: Spalte<Rechnung>[] = [
    {
      key: "nummer",
      label: "Nummer",
      haupt: true,
      sortWert: (r) => r.rechnungsnummer,
      render: (r) => {
        const art = rechnungsartVon(r);
        return r.status === "entwurf" ? (
          <span className="whitespace-nowrap text-label2">
            Entwurf {art !== "rechnung" && <span className="text-meta">{RECHNUNGSART_LABEL[art]}</span>}
          </span>
        ) : (
          <span className="whitespace-nowrap tabular-nums">
            {r.rechnungsnummer}
            {art !== "rechnung" && <span className="ml-2 text-meta font-normal text-label3">{RECHNUNGSART_LABEL[art]}</span>}
          </span>
        );
      },
    },
    { key: "kunde", label: "Kunde", sortWert: (r) => kundeVon(r.kunde_id)?.name ?? "", render: (r) => kundeVon(r.kunde_id)?.name ?? "–" },
    {
      key: "auftrag",
      label: "Auftrag",
      sortWert: (r) => r.auftragsnummer ?? "",
      render: (r) =>
        r.auftrag_id && r.auftragsnummer ? (
          <Link
            to={auftragLink(r.auftrag_id)}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex h-[22px] items-center gap-1 rounded-[var(--radius-ap-pill)] bg-fill px-2 text-meta font-medium tabular-nums text-label2 hover:text-label"
          >
            <Layers size={12} strokeWidth={1.75} aria-hidden="true" />
            {r.auftragsnummer}
          </Link>
        ) : (
          <span className="text-label3">–</span>
        ),
    },
    {
      key: "faellig",
      label: "Fällig",
      sortWert: (r) => r.faellig_am ?? "",
      render: (r) => (
        <span className={`tabular-nums ${r.ist_ueberfaellig ? "font-medium text-st-fehlt" : "text-label2"}`}>{r.faellig_am ? formatDatum(r.faellig_am) : "–"}</span>
      ),
    },
    {
      key: "status",
      label: "Status",
      sortWert: (r) => statusVon(r).label,
      render: (r) => {
        const s = statusVon(r);
        return <StatusPille status={s.ton} label={s.label} />;
      },
    },
    {
      key: "brutto",
      label: "Brutto",
      align: "rechts",
      sortWert: (r) => Number(r.betrag_brutto),
      render: (r) => <span className={`font-semibold tabular-nums ${Number(r.betrag_brutto) < 0 ? "text-st-fehlt" : ""}`}>{formatEuroBetrag(r.betrag_brutto)}</span>,
    },
  ];

  const aktionZelle = (r: Rechnung) => {
    const aktion = zeilenAktion(r);
    if (aktion === "bearbeiten")
      return (
        <button type="button" onClick={() => navigate(`/rechnungen/${r.id}`)} className="btn-ap">
          Weiter bearbeiten
        </button>
      );
    if (!darfBearbeiten) return null;
    if (aktion === "zahlung")
      return (
        <button type="button" onClick={(e) => setZahlung({ rechnung: r, anker: e.currentTarget })} className="btn-ap-ghost" data-filter-anker>
          Zahlung erfassen
        </button>
      );
    if (aktion === "erinnern")
      return (
        <button type="button" onClick={() => setErinnern(r)} className="btn-ap-ghost">
          Erinnern
        </button>
      );
    return null;
  };

  const filterAktiv = zustand.aktiveAnzahl > 0 || zustand.suche.trim() !== "" || kachel !== null;
  const neuAngelegt = (id: string) => {
    setNeu(null);
    void queryClient.invalidateQueries({ queryKey: ["rechnungen"] });
    navigate(`/rechnungen/${id}`);
  };
  const assistentOeffnen = (auftragId: string) => {
    setNeu(null);
    setAssistentAuftrag(auftragId);
  };

  return (
    <div>
      <SeitenKopf titel="Rechnungen">
        {darfAnlegen && (
          <button onClick={() => setNeu(darfAuftraegeSehen ? "start" : "ohne")} className={NEU_BUTTON_KLASSE}>
            <Plus size={13} strokeWidth={2.5} aria-hidden="true" />
            Neue Rechnung
          </button>
        )}
      </SeitenKopf>

      <AnlegenPanel offen={neu !== null} titel="Neue Rechnung" onClose={() => setNeu(null)}>
        {neu === "start" ? (
          <NeueRechnungStart
            abrechenbar={abrechenbareAuftraege}
            onAuftrag={assistentOeffnen}
            onOhneAuftrag={() => setNeu("ohne")}
            onAbbrechen={() => setNeu(null)}
          />
        ) : (
          <NeueRechnungForm onAbbrechen={() => setNeu(null)} onErfolg={neuAngelegt} />
        )}
      </AnlegenPanel>

      <div role="group" aria-label="Kennzahlen" className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {darfAuftraegeSehen && (
          <Kachel
            label="Abrechenbar"
            wert={abrechenbar.data ? formatEuroBetrag(abrechenbarSumme) : "–"}
            text={abrechenbar.data ? `${abrechenbareAuftraege.length} ${abrechenbareAuftraege.length === 1 ? "Auftrag" : "Aufträge"} fertig` : ""}
            aktiv={kachel === "abrechenbar"}
            onClick={() => setzeKachel("abrechenbar")}
          />
        )}
        <Kachel
          label="Entwürfe"
          wert={k ? String(k.entwuerfe.anzahl) : "–"}
          text={k ? `${formatEuroBetrag(k.entwuerfe.betrag)} brutto` : ""}
          aktiv={kachel === "entwuerfe"}
          onClick={() => setzeKachel("entwuerfe")}
        />
        <Kachel
          label="Offen"
          wert={k ? formatEuroBetrag(k.offen.betrag) : "–"}
          text={anzahlText(k?.offen, "Rechnung", "Rechnungen")}
          aktiv={kachel === "offen"}
          onClick={() => setzeKachel("offen")}
        />
        <Kachel
          label="Überfällig"
          punkt="bg-st-fehlt-dot"
          wert={k ? formatEuroBetrag(k.ueberfaellig.betrag) : "–"}
          text={k ? `${anzahlText(k.ueberfaellig, "Rechnung", "Rechnungen")}${k.ueberfaellig.anzahl > 0 ? ` · älteste ${k.ueberfaellig_aelteste_tage} Tage` : ""}` : ""}
          aktiv={kachel === "ueberfaellig"}
          onClick={() => setzeKachel("ueberfaellig")}
        />
        <Kachel
          label={`Bezahlt im ${monatsName()}`}
          punkt="bg-st-erledigt-dot"
          wert={k ? formatEuroBetrag(k.bezahlt_monat.betrag) : "–"}
          text={anzahlText(k?.bezahlt_monat, "Rechnung", "Rechnungen")}
          aktiv={kachel === "bezahlt"}
          onClick={() => setzeKachel("bezahlt")}
        />
      </div>

      {darfAuftraegeSehen && (kachel === null || nurAbrechenbar) && (
        <div className="mb-4">
          {abrechenbar.error && !abrechenbar.data ? (
            <FehlerZustand fehler={abrechenbar.error} was="Die abrechenbaren Aufträge" onErneut={() => void abrechenbar.refetch()} />
          ) : (
            <AbrechenbarBlock
              auftraege={abrechenbareAuftraege}
              alle={nurAbrechenbar}
              darfErstellen={darfAnlegen}
              onAlle={() => setzeKachel("abrechenbar")}
              onRechnung={setAssistentAuftrag}
            />
          )}
        </div>
      )}

      {!nurAbrechenbar && (
        <>
          <FilterLeiste
            variante="office"
            felder={felder}
            zustand={zustand}
            suchPlatzhalter="Nummer oder Kunde"
            ansichten="rechnungen"
            alteVorlageUmrechnen={() => []}
            className="mb-4"
            schnellfilter={[
              { key: "alle", label: "Alle", aktiv: kachel === null, onClick: () => setzeKachel(null) },
              { key: "entwuerfe", label: "Entwürfe", anzahl: k?.entwuerfe.anzahl, aktiv: kachel === "entwuerfe", onClick: () => setzeKachel("entwuerfe") },
              { key: "offen", label: "Offen", anzahl: k?.offen.anzahl, aktiv: kachel === "offen", onClick: () => setzeKachel("offen") },
              { key: "ueberfaellig", label: "Überfällig", anzahl: k?.ueberfaellig.anzahl, aktiv: kachel === "ueberfaellig", onClick: () => setzeKachel("ueberfaellig") },
            ]}
          />

          {rechnungen.isLoading ? (
            <SkeletonList count={4} />
          ) : rechnungen.error && !rechnungen.data ? (
            <FehlerZustand fehler={rechnungen.error} was="Die Rechnungen" onErneut={() => void rechnungen.refetch()} />
          ) : zeilen.length === 0 ? (
            filterAktiv ? (
              <EmptyState
                icon={Search}
                text={zustand.suche.trim() && zustand.aktiveAnzahl === 0 && !kachel ? `Nichts gefunden für „${zustand.suche.trim()}“.` : "Keine Treffer für diese Filter."}
                action={
                  <button
                    type="button"
                    onClick={() => {
                      zustand.zuruecksetzen();
                      setzeKachel(null);
                    }}
                    className="btn-ap px-4 py-2 text-sekundaer"
                  >
                    Filter zurücksetzen
                  </button>
                }
              />
            ) : (
              <EmptyState
                icon={Receipt}
                text="Keine Rechnungen vorhanden. Rechnungen entstehen aus Aufträgen oder werden hier neu angelegt."
                action={
                  darfAnlegen ? (
                    <button type="button" onClick={() => setNeu(darfAuftraegeSehen ? "start" : "ohne")} className="btn-ap px-4 py-2 text-sekundaer">
                      Neue Rechnung
                    </button>
                  ) : undefined
                }
              />
            )
          ) : (
            <>
              <SortierbareTabelle
                zeilen={zeilen}
                spalten={spalten}
                zeilenKey={(r) => r.id}
                onWaehlen={(r) => navigate(`/rechnungen/${r.id}`)}
                zeilenAktionen={aktionZelle}
              />
              {rechnungen.hasNextPage && (
                <button
                  type="button"
                  onClick={() => void rechnungen.fetchNextPage()}
                  disabled={rechnungen.isFetchingNextPage}
                  className="btn-ap mt-3 px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
                >
                  {rechnungen.isFetchingNextPage ? "Lädt…" : "Weitere laden"}
                </button>
              )}
            </>
          )}
        </>
      )}

      {zahlung && <ZahlungErfassenPopover rechnung={zahlung.rechnung} anker={zahlung.anker} onClose={() => setZahlung(null)} />}
      {erinnern && <ErinnernDialog rechnung={erinnern} kunde={kundeVon(erinnern.kunde_id)} onClose={() => setErinnern(null)} />}
      {assistentAuftrag && <RechnungAusAuftragDialog auftragId={assistentAuftrag} onClose={() => setAssistentAuftrag(null)} />}
    </div>
  );
}
