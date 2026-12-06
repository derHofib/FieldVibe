import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCheck2, Layers, Plus, Search } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { angeboteApi, kundenApi } from "../../api/endpoints";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { StatusPille } from "../../components/apple/StatusPille";
import type { StatusKey } from "../../components/apple/status";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import type { FilterBedingung } from "../../components/filter/typen";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { angebotFelder, kundenOptionen } from "../../components/rechnung/rechnungenFilter";
import { SearchableSelect } from "../../components/SearchableSelect";
import { SkeletonList } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import type { Angebot, AngebotStatus } from "../../types";
import { formatDatum } from "../../utils/format";
import { auftragLink } from "../../utils/verknuepfung";
import { formatEuroBetrag } from "../beleg/belegZeilen";
import { SeitenKopf } from "../OfficeUi";
import { SortierbareTabelle, type Spalte } from "../SortierbareTabelle";
import { type AngebotKachel, angebotKachelAusParam, angebotListenParameter, angebotZeilenAktion } from "./angebotListe";

const SEITENGROESSE = 50;

const STATUS_TON: Record<AngebotStatus, StatusKey> = {
  entwurf: "geplant",
  versendet: "neu",
  angenommen: "erledigt",
  abgelehnt: "fehlt",
  widerrufen: "arbeit",
};

const STATUS_LABEL: Record<AngebotStatus, string> = {
  entwurf: "Entwurf",
  versendet: "Versendet",
  angenommen: "Angenommen",
  abgelehnt: "Abgelehnt",
  widerrufen: "Widerrufen",
};

const wertListe = (b: FilterBedingung | undefined): string[] =>
  Array.isArray(b?.wert) ? b.wert : typeof b?.wert === "string" ? [b.wert] : [];

function tageSeit(iso: string | null): number | null {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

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
        <label htmlFor={`${uid}-kunde`} className="mb-1 block text-fliess font-medium text-label">
          Kunde
        </label>
        <SearchableSelect
          id={`${uid}-kunde`}
          value={kundeId}
          onChange={setKundeId}
          placeholder="Kunde wählen…"
          options={(kunden ?? []).map((k) => ({ value: k.id, label: `${k.name} (${k.kundennummer})` }))}
        />
      </div>
      {erstellen.isError && (
        <p role="alert" className="text-sekundaer text-st-fehlt">
          Das Angebot konnte nicht angelegt werden.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onAbbrechen} className="btn-touch btn-ap px-4">
          Abbrechen
        </button>
        <button disabled={!kundeId || erstellen.isPending} onClick={() => erstellen.mutate()} className={NEU_BUTTON_KLASSE}>
          Angebot anlegen
        </button>
      </div>
    </div>
  );
}

function Kachel({ label, wert, text, aktiv, onClick }: { label: string; wert: string; text: string; aktiv: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={aktiv}
      onClick={onClick}
      className={`card-ap min-w-0 px-[18px] py-3.5 text-left hover:bg-fill ${aktiv ? "outline-2 outline-acc" : ""}`}
    >
      <span className="block truncate text-sekundaer font-medium text-label2">{label}</span>
      <span className="mt-1 block truncate text-[24px] leading-8 font-semibold tracking-[-0.02em] tabular-nums text-label">{wert}</span>
      <span className="block truncate text-sekundaer text-label2">{text}</span>
    </button>
  );
}

/** Angebote als eigene Liste (Konzept 5.3, früher Umschalter in den Rechnungen): Kacheln über alle Angebote als
 * Filter, Suche und Seiten vom Server, je Zeile Nachfassen bzw. zum Auftrag. */
export function OfficeAngebotePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { hatRecht } = useAuth();
  const darfAnlegen = hatRecht("abrechnung", "erstellen");
  const darfKundenSehen = hatRecht("kunden", "sehen");
  const [neu, setNeu] = useState(false);

  const kachel = angebotKachelAusParam(params.get("kachel"));
  const setzeKachel = (k: AngebotKachel | null) => {
    const neuParams = new URLSearchParams(params);
    if (!k || k === kachel) neuParams.delete("kachel");
    else neuParams.set("kachel", k);
    setParams(neuParams, { replace: true });
  };

  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list(), enabled: darfKundenSehen });
  const kundenOpt = useMemo(() => kundenOptionen(kunden), [kunden]);
  const kundeName = (id: string) => kunden?.find((k) => k.id === id)?.name ?? "–";
  // Nur was der Server filtern kann, damit die Seiten vollständig bleiben.
  const felder = useMemo(() => angebotFelder(kundenOpt).filter((f) => f.key === "kunde" || f.key === "status"), [kundenOpt]);
  const zustand = useFilterZustand({ felder, praefix: "a" });

  const statusBedingung = zustand.bedingungen.find((b) => b.feld === "status" && b.op === "ist");
  const listenParameter = angebotListenParameter({
    kachel,
    status: wertListe(statusBedingung) as AngebotStatus[],
    kundeId: wertListe(zustand.bedingungen.find((b) => b.feld === "kunde"))[0],
    q: zustand.sucheVerzoegert,
  });

  const kennzahlen = useQuery({ queryKey: ["angebote", "kennzahlen"], queryFn: () => angeboteApi.kennzahlen() });
  const angebote = useInfiniteQuery({
    queryKey: ["angebote", "office-liste", listenParameter],
    queryFn: ({ pageParam }) => angeboteApi.list({ ...listenParameter, limit: String(SEITENGROESSE), offset: String(pageParam) }),
    initialPageParam: 0,
    getNextPageParam: (letzte, seiten) => (letzte.length >= SEITENGROESSE ? seiten.length * SEITENGROESSE : undefined),
  });
  const zeilen = angebote.data?.pages.flat() ?? [];
  const k = kennzahlen.data;

  const spalten: Spalte<Angebot>[] = [
    {
      key: "nummer",
      label: "Nummer",
      haupt: true,
      sortWert: (a) => a.angebotsnummer,
      render: (a) => <span className="whitespace-nowrap tabular-nums">{a.angebotsnummer}</span>,
    },
    { key: "kunde", label: "Kunde", sortWert: (a) => kundeName(a.kunde_id), render: (a) => kundeName(a.kunde_id) },
    {
      key: "auftrag",
      label: "Auftrag",
      render: (a) =>
        a.auftrag_id ? (
          <Link
            to={auftragLink(a.auftrag_id)}
            onClick={(e) => e.stopPropagation()}
            aria-label="Auftrag öffnen"
            className="inline-flex h-[22px] items-center gap-1 rounded-[var(--radius-ap-pill)] bg-fill px-2 text-meta font-medium text-label2 hover:text-label"
          >
            <Layers size={12} strokeWidth={1.75} aria-hidden="true" />
            Auftrag
          </Link>
        ) : (
          <span className="text-label3">–</span>
        ),
    },
    {
      key: "datum",
      label: "Datum",
      sortWert: (a) => a.versendet_am ?? a.created_at,
      render: (a) => <span className="tabular-nums text-label2">{formatDatum(a.versendet_am ?? a.created_at)}</span>,
    },
    {
      key: "status",
      label: "Status",
      sortWert: (a) => STATUS_LABEL[a.status],
      render: (a) => {
        const tage = a.status === "versendet" ? tageSeit(a.versendet_am) : null;
        return (
          <StatusPille
            status={a.ist_abgelaufen ? "fehlt" : STATUS_TON[a.status]}
            label={a.ist_abgelaufen ? "Abgelaufen" : tage != null && tage >= 1 ? `${STATUS_LABEL[a.status]} · ${tage} ${tage === 1 ? "Tag" : "Tage"}` : STATUS_LABEL[a.status]}
          />
        );
      },
    },
    {
      key: "netto",
      label: "Netto",
      align: "rechts",
      sortWert: (a) => Number(a.gesamt_netto),
      render: (a) => <span className="font-semibold tabular-nums">{formatEuroBetrag(a.gesamt_netto)}</span>,
    },
  ];

  const aktionZelle = (a: Angebot) => {
    const aktion = angebotZeilenAktion(a);
    if (aktion === "bearbeiten")
      return (
        <button type="button" onClick={() => navigate(`/angebote/${a.id}`)} className="btn-ap">
          Weiter bearbeiten
        </button>
      );
    if (aktion === "nachfassen")
      return (
        <button type="button" onClick={() => navigate(`/angebote/${a.id}`)} className="btn-ap-ghost">
          Nachfassen
        </button>
      );
    if (aktion === "auftrag")
      return (
        <button type="button" onClick={() => navigate(auftragLink(a.auftrag_id!))} className="btn-ap-ghost">
          Auftrag öffnen
        </button>
      );
    return null;
  };

  const filterAktiv = zustand.aktiveAnzahl > 0 || zustand.suche.trim() !== "" || kachel !== null;
  const neuAngelegt = (id: string) => {
    setNeu(false);
    void queryClient.invalidateQueries({ queryKey: ["angebote"] });
    navigate(`/angebote/${id}`);
  };

  return (
    <div>
      <SeitenKopf titel="Angebote">
        {darfAnlegen && (
          <button onClick={() => setNeu(true)} className={NEU_BUTTON_KLASSE}>
            <Plus size={13} strokeWidth={2.5} aria-hidden="true" />
            Neues Angebot
          </button>
        )}
      </SeitenKopf>

      <AnlegenPanel offen={neu} titel="Neues Angebot" onClose={() => setNeu(false)}>
        <NeuesAngebotForm onAbbrechen={() => setNeu(false)} onErfolg={neuAngelegt} />
      </AnlegenPanel>

      <div role="group" aria-label="Kennzahlen" className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kachel
          label="Entwürfe"
          wert={k ? String(k.entwuerfe.anzahl) : "–"}
          text={k ? `${formatEuroBetrag(k.entwuerfe.netto)} netto` : ""}
          aktiv={kachel === "entwuerfe"}
          onClick={() => setzeKachel("entwuerfe")}
        />
        <Kachel
          label="Versendet"
          wert={k ? formatEuroBetrag(k.versendet.netto) : "–"}
          text={k ? `${k.versendet.anzahl} ${k.versendet.anzahl === 1 ? "Angebot" : "Angebote"} offen` : ""}
          aktiv={kachel === "versendet"}
          onClick={() => setzeKachel("versendet")}
        />
        <Kachel
          label="Seit 5 Tagen ohne Antwort"
          wert={k ? String(k.ohne_antwort.anzahl) : "–"}
          text={k ? `${formatEuroBetrag(k.ohne_antwort.netto)} netto` : ""}
          aktiv={kachel === "ohne_antwort"}
          onClick={() => setzeKachel("ohne_antwort")}
        />
        <Kachel
          label="Angenommen"
          wert={k ? formatEuroBetrag(k.angenommen.netto) : "–"}
          text={k ? `${k.angenommen.anzahl} ${k.angenommen.anzahl === 1 ? "Angebot" : "Angebote"}` : ""}
          aktiv={kachel === "angenommen"}
          onClick={() => setzeKachel("angenommen")}
        />
      </div>

      <FilterLeiste variante="office" felder={felder} zustand={zustand} suchPlatzhalter="Nummer oder Kunde" className="mb-4" />

      {angebote.isLoading ? (
        <SkeletonList count={4} />
      ) : angebote.error && !angebote.data ? (
        <FehlerZustand fehler={angebote.error} was="Die Angebote" onErneut={() => void angebote.refetch()} />
      ) : zeilen.length === 0 ? (
        filterAktiv ? (
          <EmptyState
            icon={Search}
            text="Keine Treffer für diese Filter."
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
            icon={FileCheck2}
            text="Keine Angebote vorhanden. Angebote entstehen aus Aufträgen und Mängeln oder werden hier neu angelegt."
            action={
              darfAnlegen ? (
                <button type="button" onClick={() => setNeu(true)} className="btn-ap px-4 py-2 text-sekundaer">
                  Neues Angebot
                </button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <SortierbareTabelle zeilen={zeilen} spalten={spalten} zeilenKey={(a) => a.id} onWaehlen={(a) => navigate(`/angebote/${a.id}`)} zeilenAktionen={aktionZelle} />
          {angebote.hasNextPage && (
            <button
              type="button"
              onClick={() => void angebote.fetchNextPage()}
              disabled={angebote.isFetchingNextPage}
              className="btn-ap mt-3 px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
            >
              {angebote.isFetchingNextPage ? "Lädt…" : "Weitere laden"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
