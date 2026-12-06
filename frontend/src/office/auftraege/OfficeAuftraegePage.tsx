import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { CalendarClock, CircleDot, Columns3, FolderKanban, Inbox, LayoutGrid, List, Plus, Rss, UserRound, Users, CalendarX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { auftraegeApi, kundenApi, projekteApi } from "../../api/endpoints";
import { SeitenPanel } from "../../components/apple/SeitenPanel";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { filterAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import { GruppierenMenue } from "../../components/filter/GruppierenMenue";
import type { FilterBedingung, FilterFeld } from "../../components/filter/typen";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { SkeletonList } from "../../components/Skeleton";
import { PERSON_ICH } from "../../config/vorgaengeFilter";
import { useAuth } from "../../context/AuthContext";
import { useAlleSeitenLaden } from "../../hooks/useVorgangsListe";
import type { Auftrag } from "../../types";
import { AUFTRAG_STATUS_LABEL } from "../../utils/verknuepfung";
import { AnsichtUmschalter, SeitenKopf } from "../OfficeUi";
import { AuftraegeFeed } from "./AuftraegeFeed";
import { AuftraegeKanban } from "./AuftraegeKanban";
import { AuftraegeRaster } from "./AuftraegeRaster";
import { AuftragSchnellansicht, SchnellansichtNavigation } from "./AuftragSchnellansicht";
import { AuftraegeTabelle } from "./AuftraegeTabelle";
import {
  AUFTRAG_GRUPPIERUNGEN,
  type AuftragGruppierung,
  gruppiereAuftraege,
  istAuftragOffen,
} from "./auftragDarstellung";

type Ansicht = "liste" | "kanban" | "raster" | "tabelle";

const ANSICHT_KEY = "fieldvibe-office-auftraege-ansicht";
const SEITENGROESSE = 100;

const UMSCHALTER = [
  { wert: "liste" as const, label: "Feed", icon: Rss },
  { wert: "kanban" as const, label: "Kanban", icon: Columns3 },
  { wert: "raster" as const, label: "Raster", icon: LayoutGrid },
  { wert: "tabelle" as const, label: "Liste", icon: List },
];

function gespeicherteAnsicht(): Ansicht {
  try {
    const wert = localStorage.getItem(ANSICHT_KEY);
    if (wert === "liste" || wert === "kanban" || wert === "raster" || wert === "tabelle") return wert;
  } catch {
    // privater Modus -- dann eben jedes Mal die Standardansicht
  }
  return "liste";
}

const wertListe = (b: FilterBedingung | undefined): string[] =>
  Array.isArray(b?.wert) ? b.wert : typeof b?.wert === "string" ? [b.wert] : [];

/** Hauptseite des Office: alle Aufträge als Feed, Kanban, Raster oder Liste mit Schnellfiltern, Suche und Gruppierung.
 * Filter wirken auf die geladene Liste; den Status und die Suche bekommt zusätzlich der Server mit, damit große
 * Bestände nicht komplett geladen werden müssen. */
export function OfficeAuftraegePage() {
  const navigate = useNavigate();
  const { currentUser, hatRecht } = useAuth();
  const darfAnlegen = hatRecht("vorgaenge", "erstellen");
  const [ansicht, setAnsicht] = useState<Ansicht>(gespeicherteAnsicht);
  const [gruppierung, setGruppierung] = useState<AuftragGruppierung>("faelligkeit");
  const [schnellId, setSchnellId] = useState<string | null>(null);

  const wechsleAnsicht = (neu: Ansicht) => {
    setAnsicht(neu);
    try {
      localStorage.setItem(ANSICHT_KEY, neu);
    } catch {
      // privater Modus -- die Auswahl gilt dann nur für diese Sitzung
    }
  };

  const darfProjekte = hatRecht("projekte", "sehen");
  const { data: projekte } = useQuery({ queryKey: ["projekte"], queryFn: () => projekteApi.list(), enabled: darfProjekte });

  const darfKunden = hatRecht("kunden", "sehen");
  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list(), enabled: darfKunden });
  const felder = useMemo<FilterFeld<Auftrag>[]>(
    () => [
      {
        key: "status",
        label: "Status",
        typ: "auswahl",
        icon: CircleDot,
        wert: (a) => a.status,
        optionen: Object.entries(AUFTRAG_STATUS_LABEL).map(([wert, label]) => ({ wert, label })),
        operatoren: ["ist", "ist_nicht"],
      },
      {
        key: "kunde",
        label: "Kunde",
        typ: "verknuepfung",
        icon: Users,
        wert: (a) => a.kunde_id,
        optionen: (kunden ?? []).map((k) => ({ wert: k.id, label: k.name })),
        operatoren: ["ist"],
        einzelwert: true,
      },
      ...(darfProjekte
        ? [
            {
              key: "projekt",
              label: "Projekt",
              typ: "verknuepfung" as const,
              icon: FolderKanban,
              wert: (a: Auftrag) => a.projekt_id,
              optionen: (projekte ?? []).map((p) => ({ wert: p.id, label: p.name })),
              operatoren: ["ist" as const],
              einzelwert: true,
            },
          ]
        : []),
      {
        key: "faellig",
        label: "Fällig",
        typ: "datum",
        icon: CalendarClock,
        wert: (a) => a.faelligkeit_am,
        operatoren: ["vor", "nach", "am", "zwischen", "relativ"],
      },
      {
        key: "zugewiesen",
        label: "Zuständig",
        typ: "person",
        icon: UserRound,
        wert: (a) => (a.zustaendige ?? []).map((z) => z.user_id),
        optionen: [{ wert: PERSON_ICH, label: "Ich" }],
        operatoren: ["ist"],
        einzelwert: true,
      },
      {
        key: "planung",
        label: "Einsatzplanung",
        typ: "auswahl",
        icon: CalendarX,
        // Ohne Planung = offener Auftrag ohne kommenden Termin.
        wert: (a) => (istAuftragOffen(a.status) && !a.naechster_termin ? "ohne" : "geplant"),
        optionen: [{ wert: "ohne", label: "Ohne Einsatzplanung" }],
        operatoren: ["ist"],
        einzelwert: true,
      },
    ],
    [darfProjekte, projekte, kunden],
  );
  const zustand = useFilterZustand({ felder });
  const suchtext = zustand.sucheVerzoegert.trim();

  const hat = (feld: string) => zustand.bedingungen.some((b) => b.feld === feld);
  const hatWert = (feld: string, wert: string) => wertListe(zustand.bedingungen.find((b) => b.feld === feld)).includes(wert);
  // Schnellfilter setzen genau eine Bedingung und ersetzen gleichartige, nicht die übrigen Filter der Zeile.
  const umschalten = (b: FilterBedingung, aktiv: boolean) => {
    const rest = zustand.bedingungen.filter((x) => x.feld !== b.feld);
    zustand.setBedingungen(aktiv ? rest : [...rest, b]);
  };

  const statusBedingung = zustand.bedingungen.find((b) => b.feld === "status" && b.op === "ist");
  const statusServer = wertListe(statusBedingung);
  const nurOffen = !hat("status");
  const kundeId = wertListe(zustand.bedingungen.find((b) => b.feld === "kunde"))[0];
  const projektId = wertListe(zustand.bedingungen.find((b) => b.feld === "projekt"))[0];
  const serverParameter = {
    ...(nurOffen ? { nur_offen: true } : {}),
    ...(statusServer.length === 1 ? { status: statusServer[0] } : {}),
    ...(hatWert("zugewiesen", PERSON_ICH) ? { mir_zugewiesen: true } : {}),
    ...(kundeId ? { kunde_id: kundeId } : {}),
    ...(projektId ? { projekt_id: projektId } : {}),
    ...(suchtext ? { q: suchtext } : {}),
  };

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading, error: ladeFehler, refetch: neuLaden } = useInfiniteQuery({
    queryKey: ["auftraege", "liste", serverParameter],
    queryFn: ({ pageParam }: { pageParam: number }) => auftraegeApi.list({ ...serverParameter, limit: SEITENGROESSE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (letzte, alle) => (letzte.length >= SEITENGROESSE ? alle.length * SEITENGROESSE : undefined),
  });
  // Kanban, Raster und Liste zeigen alle Treffer nebeneinander; der Feed lädt seitenweise nach.
  useAlleSeitenLaden(ansicht !== "liste", hasNextPage, fetchNextPage);

  const projektNamen = useMemo(() => new Map((projekte ?? []).map((p) => [p.id, p.name])), [projekte]);
  const geladen = useMemo(() => data?.pages.flat() ?? [], [data]);

  const auftraege = useMemo(() => {
    const ich = currentUser?.id;
    const bedingungen = zustand.bedingungen.map((b) =>
      b.feld === "zugewiesen" && ich ? { ...b, wert: wertListe(b).map((w) => (w === PERSON_ICH ? ich : w)) } : b,
    );
    return filterAnwenden(geladen, bedingungen, felder);
  }, [geladen, zustand.bedingungen, felder, currentUser?.id]);

  const gruppen = useMemo(() => gruppiereAuftraege(auftraege, gruppierung), [auftraege, gruppierung]);
  const ueberfaelligAnzahl = !hasNextPage
    ? geladen.filter((a) => istAuftragOffen(a.status) && a.faelligkeit_am && a.faelligkeit_am.slice(0, 10) < new Date().toLocaleDateString("sv-SE")).length
    : undefined;

  const schnellfilter = [
    { key: "alle", label: "Alle offenen", aktiv: zustand.bedingungen.length === 0, onClick: () => zustand.setBedingungen([]) },
    {
      key: "meine",
      label: "Meine",
      aktiv: hatWert("zugewiesen", PERSON_ICH),
      onClick: () => umschalten({ feld: "zugewiesen", op: "ist", wert: [PERSON_ICH] }, hatWert("zugewiesen", PERSON_ICH)),
    },
    {
      key: "ueberfaellig",
      label: "Überfällig",
      anzahl: ueberfaelligAnzahl,
      aktiv: hat("faellig"),
      onClick: () => umschalten({ feld: "faellig", op: "relativ", wert: { relativ: "ueberfaellig" } }, hat("faellig")),
    },
    {
      key: "ohne_planung",
      label: "Ohne Einsatzplanung",
      aktiv: hat("planung"),
      onClick: () => umschalten({ feld: "planung", op: "ist", wert: ["ohne"] }, hat("planung")),
    },
    {
      key: "abrechenbar",
      label: "Abrechenbar",
      aktiv: hatWert("status", "abgeschlossen"),
      onClick: () => umschalten({ feld: "status", op: "ist", wert: ["abgeschlossen"] }, hatWert("status", "abgeschlossen")),
    },
  ];

  const neuerAuftrag = () => navigate("/neu");

  const schnellIndex = schnellId ? auftraege.findIndex((a) => a.id === schnellId) : -1;
  const schnellBlaettern = (richtung: -1 | 1) => {
    const ziel = auftraege[schnellIndex + richtung];
    if (ziel) setSchnellId(ziel.id);
  };
  useEffect(() => {
    if (!schnellId || ansicht !== "tabelle") return;
    function aufTaste(e: KeyboardEvent) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const el = e.target as HTMLElement | null;
      if (el?.tagName === "INPUT" || el?.tagName === "TEXTAREA" || el?.tagName === "SELECT" || el?.isContentEditable) return;
      e.preventDefault();
      const ziel = auftraege[schnellIndex + (e.key === "ArrowDown" ? 1 : -1)];
      if (ziel) setSchnellId(ziel.id);
    }
    document.addEventListener("keydown", aufTaste);
    return () => document.removeEventListener("keydown", aufTaste);
  }, [schnellId, schnellIndex, auftraege, ansicht]);

  return (
    <div>
      <SeitenKopf titel="Aufträge" zusatz={`${auftraege.length} ${zustand.bedingungen.length === 0 && !suchtext ? "offen" : "Treffer"}`}>
        <AnsichtUmschalter wert={ansicht} optionen={UMSCHALTER} onWechsel={wechsleAnsicht} />
        {darfAnlegen && (
          <button onClick={neuerAuftrag} className="btn-ap-primary">
            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
            Neuer Auftrag
          </button>
        )}
      </SeitenKopf>

      <FilterLeiste
        felder={felder}
        zustand={zustand}
        suchPlatzhalter="Auftrag, Kunde, Einsatz…"
        variante="office"
        schnellfilter={schnellfilter}
        className="mb-3"
        hinten={
          <GruppierenMenue
            wert={gruppierung}
            optionen={AUFTRAG_GRUPPIERUNGEN}
            keinWert="keine"
            onWechsel={setGruppierung}
          />
        }
      />

      {isLoading ? (
        <SkeletonList count={4} />
      ) : ladeFehler && !data ? (
        <FehlerZustand fehler={ladeFehler} was="Die Aufträge" onErneut={() => void neuLaden()} />
      ) : auftraege.length === 0 ? (
        <EmptyState
          icon={Inbox}
          text={suchtext ? `Nichts gefunden für ‚${suchtext}‘` : zustand.aktiveAnzahl > 0 ? "Keine Treffer für diese Filter" : "Keine Aufträge gefunden."}
          action={
            (suchtext || zustand.aktiveAnzahl > 0) && (
              <button onClick={zustand.zuruecksetzen} className="btn-ap mt-1 text-sekundaer">
                Filter zurücksetzen
              </button>
            )
          }
        />
      ) : ansicht === "liste" ? (
        <AuftraegeFeed gruppen={gruppen} hasNextPage={!!hasNextPage} isFetchingNextPage={isFetchingNextPage} onMehr={() => void fetchNextPage()} />
      ) : ansicht === "kanban" ? (
        <AuftraegeKanban auftraege={auftraege} />
      ) : ansicht === "tabelle" ? (
        <AuftraegeTabelle
          auftraege={auftraege}
          onZeileKlick={(a) => setSchnellId(a.id)}
          hervorgehoben={zustand.bedingungen.map((b) => b.feld)}
          projektNamen={projektNamen}
        />
      ) : (
        <AuftraegeRaster auftraege={auftraege} />
      )}

      {schnellId && ansicht === "tabelle" && (
        <SeitenPanel
          offen
          onClose={() => setSchnellId(null)}
          titel={auftraege[schnellIndex]?.auftragsnummer ?? "Auftrag"}
          minBreite={560}
          aktionen={<SchnellansichtNavigation auftragId={schnellId} index={schnellIndex} anzahl={auftraege.length} onBlaettern={schnellBlaettern} />}
        >
          <div className="px-5 pt-4">
            <AuftragSchnellansicht auftragId={schnellId} />
          </div>
        </SeitenPanel>
      )}
    </div>
  );
}
