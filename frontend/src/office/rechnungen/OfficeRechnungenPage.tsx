import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileCheck2, Plus, Receipt, Search } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { angeboteApi, kundenApi, rechnungenApi } from "../../api/endpoints";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { useAuth } from "../../context/AuthContext";
import { NeueRechnungForm } from "../../components/NeueRechnungForm";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import { filterAnwenden, sucheAnwenden } from "../../components/filter/auswerten";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { angebotFelder, kundenOptionen, rechnungFelder, rechnungServerParameter } from "../../components/rechnung/rechnungenFilter";
import { SearchableSelect } from "../../components/SearchableSelect";
import { EmptyState } from "../../components/EmptyState";
import { AngebotDetailPage } from "../../pages/feld/AngebotDetailPage";
import { RechnungDetailPage } from "../../pages/feld/RechnungDetailPage";
import { KpiKachel } from "../../components/apple/KpiKachel";
import { StatusPille } from "../../components/apple/StatusPille";
import type { StatusKey } from "../../components/apple/status";
import type { AngebotStatus, RechnungenFilter, Rechnungsart, RechnungStatus } from "../../types";
import {
  RECHNUNGSART_LABEL,
  rechnungsartVon,
} from "../../utils/rechnungsart";
import { ListeMitPanel } from "../ListeMitPanel";
import { AnsichtUmschalter, SeitenKopf } from "../OfficeUi";
import { SortierbareTabelle, type Spalte } from "../SortierbareTabelle";
import { FehlerZustand } from "../../components/FehlerZustand";
import { SkeletonList } from "../../components/Skeleton";

type Bereich = "rechnungen" | "angebote";

const SEITENGROESSE = 50;

const UMSCHALTER = [
  { wert: "rechnungen" as const, label: "Rechnungen", icon: Receipt },
  { wert: "angebote" as const, label: "Angebote", icon: FileCheck2 },
];

const RECHNUNG_STATUS_TON: Record<RechnungStatus, StatusKey> = {
  entwurf: "geplant",
  versendet: "neu",
  teilweise_bezahlt: "arbeit",
  bezahlt: "erledigt",
  storniert: "geplant",
};

const RECHNUNG_STATUS_LABEL: Record<RechnungStatus, string> = {
  entwurf: "Entwurf",
  versendet: "Versendet",
  teilweise_bezahlt: "Teilweise bezahlt",
  bezahlt: "Bezahlt",
  storniert: "Storniert",
};

const ANGEBOT_STATUS_TON: Record<AngebotStatus, StatusKey> = {
  entwurf: "geplant",
  versendet: "neu",
  angenommen: "erledigt",
  abgelehnt: "fehlt",
  widerrufen: "arbeit",
};

const ANGEBOT_STATUS_LABEL: Record<AngebotStatus, string> = {
  entwurf: "Entwurf",
  versendet: "Versendet",
  angenommen: "Angenommen",
  abgelehnt: "Abgelehnt",
  widerrufen: "Widerrufen",
};

function NeuesAngebotForm({ onAbbrechen, onErfolg }: { onAbbrechen: () => void; onErfolg: (id: string) => void }) {
  const uid = useId();
  const [kundeId, setKundeId] = useState("");
  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list() });

  const erstellen = useMutation({
    mutationFn: () => angeboteApi.create({ kunde_id: kundeId }),
    onSuccess: (angebot) => onErfolg(angebot.id),
  });

  return (
    <div className="space-y-3 p-4">
      <div>
        <label htmlFor={`${uid}-0`} className="mb-1 block text-fliess font-medium text-label">Kunde</label>
        <SearchableSelect id={`${uid}-0`}
          value={kundeId}
          onChange={setKundeId}
          placeholder="Kunde wählen…"
          options={(kunden ?? []).map((k) => ({ value: k.id, label: `${k.name} (${k.kundennummer})` }))}
        />
      </div>
      {erstellen.isError && (
        <p role="alert" className="text-sekundaer text-st-fehlt">Das Angebot konnte nicht angelegt werden.</p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onAbbrechen} className="btn-touch btn-ap px-4">
          Abbrechen
        </button>
        <button
          disabled={!kundeId || erstellen.isPending}
          onClick={() => erstellen.mutate()}
          className={NEU_BUTTON_KLASSE}
        >
          Angebot anlegen
        </button>
      </div>
    </div>
  );
}

function euro(betrag: string): string {
  const zahl = Number(betrag);
  if (Number.isNaN(zahl)) return betrag;
  return zahl.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

interface ZeilenEintrag {
  id: string;
  nummer: string;
  kunde: string;
  datum: string;
  faellig: string | null;
  warnung: boolean;
  negativ: boolean;
  art: Rechnungsart | null;
  ton: StatusKey;
  label: string;
  netto: number;
  brutto: number;
}

const deDatum = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join(".") : "–");

const spalten: Spalte<ZeilenEintrag>[] = [
  {
    key: "nummer",
    label: "Nummer",
    haupt: true,
    sortWert: (e) => e.nummer,
    render: (e) => (
      <span className="whitespace-nowrap tabular-nums">
        {e.nummer}
        {e.art && <span className="ml-2 text-meta font-normal text-label3">{RECHNUNGSART_LABEL[e.art]}</span>}
      </span>
    ),
  },
  { key: "kunde", label: "Kunde", sortWert: (e) => e.kunde, render: (e) => e.kunde },
  { key: "datum", label: "Datum", sortWert: (e) => e.datum, render: (e) => <span className="text-label2 tabular-nums">{deDatum(e.datum)}</span> },
  {
    key: "faellig",
    label: "Fällig",
    sortWert: (e) => e.faellig ?? "",
    render: (e) => <span className={`tabular-nums ${e.warnung ? "font-medium text-st-fehlt" : "text-label2"}`}>{deDatum(e.faellig)}</span>,
  },
  { key: "status", label: "Status", sortWert: (e) => e.label, render: (e) => <StatusPille status={e.ton} label={e.label} /> },
  {
    key: "netto",
    label: "Netto",
    align: "rechts",
    sortWert: (e) => e.netto,
    render: (e) => <span className="text-label2">{euro(String(e.netto))}</span>,
  },
  {
    key: "brutto",
    label: "Brutto",
    align: "rechts",
    sortWert: (e) => e.brutto,
    render: (e) => <span className={`font-semibold ${e.negativ ? "text-st-fehlt" : ""}`}>{euro(String(e.brutto))}</span>,
  },
];

/** Liste links, bestehende Detailseite rechts -- dasselbe Muster wie bei den
 * Vorgaengen, damit Rechnungen und Angebote nicht in einer zweiten Fassung
 * gepflegt werden muessen. */
export function OfficeRechnungenPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [bereich, setBereich] = useState<Bereich>("rechnungen");
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [zeigeNeu, setZeigeNeu] = useState(false);
  const { hatRecht } = useAuth();
  const darfAnlegen = hatRecht("abrechnung", "erstellen");
  const darfKundenSehen = hatRecht("kunden", "sehen");

  const { data: kunden } = useQuery({
    queryKey: ["kunden"],
    queryFn: () => kundenApi.list(),
    enabled: darfKundenSehen,
  });
  const kundenOpt = useMemo(() => kundenOptionen(kunden), [kunden]);
  const rFelder = useMemo(() => rechnungFelder(kundenOpt), [kundenOpt]);
  const aFelder = useMemo(() => angebotFelder(kundenOpt), [kundenOpt]);
  const rechnungsZustand = useFilterZustand({ felder: rFelder });
  const angebotsZustand = useFilterZustand({ felder: aFelder, praefix: "a" });
  const zustand = bereich === "rechnungen" ? rechnungsZustand : angebotsZustand;

  // Suche und Filter laufen serverseitig und seitenweise: die Liste kann länger sein als eine Seite.
  const rechnungsFilter: RechnungenFilter = {
    ...rechnungServerParameter(rechnungsZustand.bedingungen),
    q: rechnungsZustand.sucheVerzoegert.trim() || undefined,
  };
  const rechnungen = useInfiniteQuery({
    queryKey: ["rechnungen", "office-liste", rechnungsFilter],
    queryFn: ({ pageParam }) => rechnungenApi.list({ ...rechnungsFilter, limit: SEITENGROESSE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (letzte, seiten) => {
      const geladen = seiten.reduce((n, s) => n + s.eintraege.length, 0);
      return geladen < letzte.gesamt_anzahl ? geladen : undefined;
    },
    enabled: bereich === "rechnungen",
  });
  const rechnungsSeiten = rechnungen.data?.pages ?? [];
  const erstSeite = rechnungsSeiten[0];
  const geladeneRechnungen = rechnungsSeiten.flatMap((x) => x.eintraege);
  const ueberfaellige = geladeneRechnungen.filter((r) => r.ist_ueberfaellig);
  const entwuerfe = geladeneRechnungen.filter((r) => r.status === "entwurf");
  const angebote = useQuery({
    queryKey: ["angebote"],
    queryFn: () => angeboteApi.list(),
    enabled: bereich === "angebote",
  });

  const wechsle = (neu: Bereich) => {
    setBereich(neu);
    setGewaehlt(null);
    setZeigeNeu(false);
  };

  const neuAngelegt = (id: string) => {
    setZeigeNeu(false);
    setGewaehlt(id);
    queryClient.invalidateQueries({ queryKey: [bereich === "rechnungen" ? "rechnungen" : "angebote"] });
  };

  const angebotGefiltert = useMemo(
    () =>
      sucheAnwenden(
        filterAnwenden(angebote.data ?? [], angebotsZustand.bedingungen, aFelder),
        angebotsZustand.sucheVerzoegert,
        (a) =>
          `${a.angebotsnummer} ${kunden?.find((k) => k.id === a.kunde_id)?.name ?? ""} ${ANGEBOT_STATUS_LABEL[a.status]} ${a.gesamt_brutto}`,
      ),
    [angebote.data, angebotsZustand.bedingungen, angebotsZustand.sucheVerzoegert, aFelder, kunden],
  );

  const eintraege: ZeilenEintrag[] =
    bereich === "rechnungen"
      ? rechnungsSeiten.flatMap((r) =>
          r.eintraege.map((r): ZeilenEintrag => {
            const art = rechnungsartVon(r) !== "rechnung" ? rechnungsartVon(r) : null;
            return {
              id: r.id,
              nummer: r.rechnungsnummer,
              kunde: kunden?.find((k) => k.id === r.kunde_id)?.name ?? "–",
              datum: r.created_at.slice(0, 10),
              faellig: r.faellig_am,
              warnung: r.ist_ueberfaellig,
              negativ: Number(r.betrag_brutto) < 0,
              art,
              ton: r.ist_ueberfaellig ? "fehlt" : RECHNUNG_STATUS_TON[r.status],
              label: r.ist_ueberfaellig ? "Überfällig" : RECHNUNG_STATUS_LABEL[r.status],
              netto: Number(r.betrag_netto),
              brutto: Number(r.betrag_brutto),
            };
          }),
        )
      : angebotGefiltert.map(
          (a): ZeilenEintrag => ({
            id: a.id,
            nummer: a.angebotsnummer,
            kunde: kunden?.find((k) => k.id === a.kunde_id)?.name ?? "–",
            datum: a.created_at.slice(0, 10),
            faellig: a.gueltig_bis,
            warnung: false,
            negativ: false,
            art: null,
            ton: ANGEBOT_STATUS_TON[a.status],
            label: ANGEBOT_STATUS_LABEL[a.status],
            netto: Number(a.gesamt_netto),
            brutto: Number(a.gesamt_brutto),
          }),
        );

  const aktuelleAbfrage = bereich === "rechnungen" ? rechnungen : angebote;
  const laedt = aktuelleAbfrage.isLoading;
  const filterAktiv = zustand.aktiveAnzahl > 0 || zustand.suche.trim() !== "";
  const aktiv = gewaehlt && eintraege.some((e) => e.id === gewaehlt) ? gewaehlt : null;

  return (
    <div>
      <SeitenKopf titel={bereich === "rechnungen" ? "Rechnungen" : "Angebote"} anzahl={bereich === "rechnungen" ? erstSeite?.gesamt_anzahl : eintraege.length}>
        <AnsichtUmschalter wert={bereich} optionen={UMSCHALTER} onWechsel={wechsle} />
        {darfAnlegen && (
          <button onClick={() => setZeigeNeu(true)} className={NEU_BUTTON_KLASSE}>
            <Plus size={13} strokeWidth={2.5} aria-hidden="true" />
            {bereich === "rechnungen" ? "Neue Rechnung" : "Neues Angebot"}
          </button>
        )}
      </SeitenKopf>

      <AnlegenPanel
        offen={zeigeNeu}
        titel={bereich === "rechnungen" ? "Neue Rechnung" : "Neues Angebot"}
        onClose={() => setZeigeNeu(false)}
      >
        {bereich === "rechnungen" ? (
          <NeueRechnungForm onAbbrechen={() => setZeigeNeu(false)} onErfolg={neuAngelegt} />
        ) : (
          <NeuesAngebotForm onAbbrechen={() => setZeigeNeu(false)} onErfolg={neuAngelegt} />
        )}
      </AnlegenPanel>

      {bereich === "rechnungen" ? (
        <FilterLeiste
          key="rechnungen"
          variante="office"
          felder={rFelder}
          zustand={rechnungsZustand}
          suchPlatzhalter="Nummer oder Kunde suchen…"
          ansichten="rechnungen"
          alteVorlageUmrechnen={() => []}
          className="mb-4"
        />
      ) : (
        <FilterLeiste
          key="angebote"
          variante="office"
          felder={aFelder}
          zustand={angebotsZustand}
          suchPlatzhalter="Nummer oder Kunde suchen…"
          className="mb-4"
        />
      )}

      {erstSeite && bereich === "rechnungen" && (
        <div className="mb-4 grid grid-cols-3 gap-3">
          <KpiKachel label="Offen" wert={euro(erstSeite.summe_offen)} trendText={`von ${euro(erstSeite.summe_brutto)} brutto`} />
          <KpiKachel
            label="Überfällig"
            wert={euro(String(ueberfaellige.reduce((n, r) => n + Number(r.offener_betrag), 0)))}
            trendText={`${ueberfaellige.length} Rechnungen${
              ueberfaellige.length > 0 ? ` · älteste ${Math.max(...ueberfaellige.map((r) => r.tage_ueberfaellig))} Tage` : ""
            }${rechnungen.hasNextPage ? " (geladene Seiten)" : ""}`}
          />
          <KpiKachel
            label="Entwürfe"
            wert={String(entwuerfe.length)}
            trendText={`${euro(String(entwuerfe.reduce((n, r) => n + Number(r.betrag_netto), 0)))} netto${
              rechnungen.hasNextPage ? " (geladene Seiten)" : ""
            }`}
          />
        </div>
      )}

      {laedt ? (
        <SkeletonList count={4} />
      ) : aktuelleAbfrage.error && !aktuelleAbfrage.data ? (
        <FehlerZustand
          fehler={aktuelleAbfrage.error}
          was={bereich === "rechnungen" ? "Die Rechnungen" : "Die Angebote"}
          onErneut={() => void aktuelleAbfrage.refetch()}
        />
      ) : eintraege.length === 0 ? (
        filterAktiv ? (
          <EmptyState
            icon={Search}
            text={zustand.suche.trim() && zustand.aktiveAnzahl === 0 ? `Nichts gefunden für „${zustand.suche.trim()}“.` : "Keine Treffer für diese Filter."}
            action={
              <button type="button" onClick={zustand.zuruecksetzen} className="btn-ap px-4 py-2 text-sekundaer">
                Filter zurücksetzen
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={bereich === "rechnungen" ? Receipt : FileCheck2}
            text={
              bereich === "rechnungen"
                ? "Keine Rechnungen vorhanden. Rechnungen entstehen aus Einsätzen oder werden hier neu angelegt."
                : "Keine Angebote vorhanden. Angebote entstehen aus Mängeln oder werden hier neu angelegt."
            }
            action={
              darfAnlegen ? (
                <button type="button" onClick={() => setZeigeNeu(true)} className="btn-ap px-4 py-2 text-sekundaer">
                  {bereich === "rechnungen" ? "Neue Rechnung" : "Neues Angebot"}
                </button>
              ) : undefined
            }
          />
        )
      ) : (
        <ListeMitPanel
          panelTitel={bereich === "rechnungen" ? "Rechnung" : "Angebot"}
          onSchliessen={() => setGewaehlt(null)}
          kopfAktionen={
            aktiv ? (
              <button
                onClick={() => navigate(bereich === "rechnungen" ? `/rechnungen/${aktiv}` : `/angebote/${aktiv}`)}
                className="btn-ap-ghost flex items-center gap-1.5 text-meta"
              >
                <ExternalLink size={13} strokeWidth={2} aria-hidden="true" />
                Ganze Seite
              </button>
            ) : undefined
          }
          panel={
            aktiv ? (
              bereich === "rechnungen" ? (
                <RechnungDetailPage id={aktiv} />
              ) : (
                <AngebotDetailPage id={aktiv} />
              )
            ) : null
          }
          liste={
            <>
              <SortierbareTabelle
                zeilen={eintraege}
                spalten={spalten.filter((sp) => !aktiv || !["datum", "netto"].includes(sp.key))}
                zeilenKey={(e) => e.id}
                gewaehlt={aktiv}
                onWaehlen={(e) => setGewaehlt(e.id)}
              />
              {bereich === "rechnungen" && rechnungen.hasNextPage && (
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
          }
        />
      )}
    </div>
  );
}
