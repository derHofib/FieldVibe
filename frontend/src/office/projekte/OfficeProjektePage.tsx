import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CircleDot, Columns3, FolderKanban, GanttChart, KanbanSquare, Plus, Search, Table2, UserRound } from "lucide-react";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { projekteApi } from "../../api/endpoints";
import { PROJEKT_PHASEN, projektAkteApi, type ProjektListenKennzahlen, type ProjektPhase } from "../../api/projektAkte";
import { Karte } from "../../components/apple/Karte";
import { SeitenPanel } from "../../components/apple/SeitenPanel";
import { StatusPille } from "../../components/apple/StatusPille";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { filterAnwenden, sucheAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import type { FilterBedingung, FilterFeld } from "../../components/filter/typen";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { SkeletonList } from "../../components/Skeleton";
import { PERSON_ICH } from "../../config/vorgaengeFilter";
import { useAuth } from "../../context/AuthContext";
import type { Projekt } from "../../types";
import { FilterKachel } from "../ListenBausteine";
import { AnsichtUmschalter, SeitenKopf } from "../OfficeUi";
import { BlaetternLeiste, usePfeilBlaettern } from "../Schnellansicht";
import { PHASE_TOKEN, geldKurz } from "./akte/akteDarstellung";
import { NeuesProjektPanel } from "./NeuesProjektPanel";
import { FortschrittBalken, ProjekteTabelle, ZeitraumBalken } from "./ProjekteTabelle";
import { ProjektSchnellansicht, schnellReiterAusParam, type SchnellReiter } from "./ProjektSchnellansicht";
import {
  type ProjektAnsicht,
  type ProjektKachel,
  achsenText,
  kachelAusParam,
  kachelPasst,
  kachelWerte,
  projektSchluessel,
  projektZuParam,
  zeitachse,
} from "./projektListe";

const ANSICHT_KEY = "fieldvibe-office-projekte-ansicht";
const UMSCHALTER = [
  { wert: "liste" as const, label: "Liste", icon: Table2 },
  { wert: "phasen" as const, label: "Phasen", icon: Columns3 },
  { wert: "zeitachse" as const, label: "Zeitachse", icon: GanttChart },
];

function gespeicherteAnsicht(): ProjektAnsicht {
  try {
    const wert = localStorage.getItem(ANSICHT_KEY);
    if (wert === "liste" || wert === "phasen" || wert === "zeitachse") return wert;
  } catch {
    // privater Modus -- dann eben jedes Mal die Liste
  }
  return "liste";
}

const wertListe = (b: FilterBedingung | undefined): string[] =>
  Array.isArray(b?.wert) ? b.wert : typeof b?.wert === "string" ? [b.wert] : [];

// Schlüssel = Spalten-Id der ProjekteTabelle (Kopf-Hervorhebung).
const FELDER: FilterFeld<Projekt>[] = [
  { key: "name", label: "Name", typ: "text", icon: FolderKanban, wert: (p) => p.name },
  {
    key: "phase",
    label: "Phase",
    typ: "auswahl",
    icon: CircleDot,
    wert: (p) => p.phase ?? "umsetzung",
    optionen: PROJEKT_PHASEN.map((p) => ({ wert: p.wert, label: p.label })),
  },
  {
    key: "projektleitung",
    label: "Projektleitung",
    typ: "person",
    icon: UserRound,
    wert: (p) => (p.projektleiter_id ? [p.projektleiter_id] : []),
    optionen: [{ wert: PERSON_ICH, label: "Ich" }],
    operatoren: ["ist"],
    einzelwert: true,
  },
  {
    key: "archiviert",
    label: "Archiviert",
    typ: "auswahl",
    icon: CircleDot,
    wert: (p) => (p.archiviert ? "archiviert" : "aktiv"),
    optionen: [
      { wert: "aktiv", label: "Aktiv" },
      { wert: "archiviert", label: "Archiviert" },
    ],
  },
  { key: "created_at", label: "Erstellt am", typ: "datum", icon: CalendarDays, wert: (p) => p.created_at },
];

function PhasenAnsicht({ projekte, kennzahlen, onWaehle }: { projekte: Projekt[]; kennzahlen?: Map<string, ProjektListenKennzahlen>; onWaehle: (p: Projekt, e: MouseEvent) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      {PROJEKT_PHASEN.map((phase) => {
        const spalte = projekte.filter((p) => (p.phase ?? "umsetzung") === phase.wert);
        return (
          <section key={phase.wert} aria-label={phase.label} className="min-w-0">
            <h2 className="mb-2 flex items-center gap-2 px-1 text-sekundaer font-semibold text-label2">
              <StatusPille status={PHASE_TOKEN[phase.wert as ProjektPhase]} label={phase.label} />
              <span className="tabular-nums">{spalte.length}</span>
            </h2>
            <ul className="space-y-2">
              {spalte.map((p) => {
                const braucht = kennzahlen?.get(p.id)?.braucht_dich.gesamt ?? 0;
                return (
                  <li key={p.id}>
                    <button type="button" onClick={(e) => onWaehle(p, e)} className="card-ap block w-full px-3.5 py-3 text-left hover:bg-fill">
                      <span className="block truncate font-semibold text-label">{p.name}</span>
                      <span className="block truncate text-sekundaer text-label2">{[p.projektnummer, p.kunde_name].filter(Boolean).join(" · ")}</span>
                      <span className="mt-2 flex items-center justify-between gap-2">
                        <FortschrittBalken projekt={p} />
                        {braucht > 0 && <span className="text-sekundaer font-medium text-st-fehlt">{braucht} braucht dich</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function ZeitachsenAnsicht({ projekte, onWaehle }: { projekte: Projekt[]; onWaehle: (p: Projekt, e: MouseEvent) => void }) {
  const achse = useMemo(() => zeitachse(projekte), [projekte]);
  if (!achse) return <EmptyState icon={GanttChart} text="Kein Projekt hat einen Zeitraum. Start und Ende stehen unter „Projekt bearbeiten“." />;
  return (
    <Karte titel={`Zeitachse ${achsenText(achse)}`}>
      <ul className="space-y-1.5 pb-1">
        {projekte.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={(e) => onWaehle(p, e)} className="grid w-full grid-cols-[minmax(180px,280px)_1fr] items-center gap-3 rounded-[8px] py-1 text-left hover:bg-fill">
              <span className="min-w-0">
                <span className="block truncate text-fliess text-label">{p.name}</span>
                <span className="block truncate text-meta text-label2">{p.projektnummer}</span>
              </span>
              <ZeitraumBalken projekt={p} achse={achse} breit />
            </button>
          </li>
        ))}
      </ul>
    </Karte>
  );
}

/** Projektliste als Steuerpult (Konzept 6.1): Kacheln als Filter, Liste, Phasen oder Zeitachse. Ein Klick öffnet die
 * Schnellansicht rechts (Auswahl und Reiter in der URL: `?projekt=P-0012&reiter=budget`), Doppelklick die Akte,
 * Strg/Cmd+Klick die Akte im neuen Tab. */
export function OfficeProjektePage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { currentUser, hatRecht } = useAuth();
  const darfAnlegen = hatRecht("projekte", "erstellen");
  const darfBudget = hatRecht("projekte", "budget_sehen");
  const zustand = useFilterZustand({ felder: FELDER });
  const [ansicht, setAnsicht] = useState<ProjektAnsicht>(gespeicherteAnsicht);
  const [neu, setNeu] = useState(false);

  const { data: projekte, isLoading, error, refetch } = useQuery({ queryKey: ["projekte"], queryFn: () => projekteApi.list() });
  const { data: kennzahlenListe } = useQuery({ queryKey: ["projekte", "kennzahlen"], queryFn: () => projektAkteApi.kennzahlen() });
  const kennzahlen = useMemo(() => new Map((kennzahlenListe ?? []).map((k) => [k.projekt_id, k])), [kennzahlenListe]);

  // Alte Deep-Links ?projekt=<id>&tab=zeitplan führen in den Reiter "Plan" der Akte.
  useEffect(() => {
    const id = params.get("projekt");
    if (id && params.get("tab") === "zeitplan") navigate(`/projekte/${id}/plan`, { replace: true });
  }, [params, navigate]);

  const kachel = kachelAusParam(params.get("kachel"));
  const setzeParam = (aenderung: Record<string, string | null>) => {
    const neuParams = new URLSearchParams(params);
    for (const [k, v] of Object.entries(aenderung)) {
      if (v === null) neuParams.delete(k);
      else neuParams.set(k, v);
    }
    setParams(neuParams, { replace: true });
  };
  const setzeKachel = (k: ProjektKachel) => setzeParam({ kachel: k === kachel ? null : k });

  const wechsleAnsicht = (a: ProjektAnsicht) => {
    setAnsicht(a);
    try {
      localStorage.setItem(ANSICHT_KEY, a);
    } catch {
      // privater Modus -- die Auswahl gilt dann nur für diese Sitzung
    }
  };

  const gefiltert = useMemo(() => {
    const ich = currentUser?.id;
    const bedingungen = zustand.bedingungen.map((b) =>
      b.feld === "projektleitung" && ich ? { ...b, wert: wertListe(b).map((w) => (w === PERSON_ICH ? ich : w)) } : b,
    );
    const liste = (projekte ?? []).filter((p) => !kachel || kachelPasst(kachel, p, kennzahlen.get(p.id)));
    return sucheAnwenden(filterAnwenden(liste, bedingungen, FELDER), zustand.sucheVerzoegert, (p) =>
      [p.name, p.projektnummer, p.kunde_name, p.projektleiter_name].filter(Boolean).join(" "),
    );
  }, [projekte, kachel, kennzahlen, zustand.bedingungen, zustand.sucheVerzoegert, currentUser?.id]);

  const werte = useMemo(() => kachelWerte(projekte ?? [], kennzahlen), [projekte, kennzahlen]);
  const meineAnzahl = (projekte ?? []).filter((p) => !!currentUser && p.projektleiter_id === currentUser.id).length;
  const hat = (feld: string, wert: string) => wertListe(zustand.bedingungen.find((b) => b.feld === feld)).includes(wert);
  const umschalten = (b: FilterBedingung, aktiv: boolean) => {
    const rest = zustand.bedingungen.filter((x) => x.feld !== b.feld);
    zustand.setBedingungen(aktiv ? rest : [...rest, b]);
  };

  const ausgewaehlt = projektZuParam(projekte ?? [], params.get("projekt"));
  const reiter = schnellReiterAusParam(params.get("reiter"), darfBudget);
  const index = ausgewaehlt ? gefiltert.findIndex((p) => p.id === ausgewaehlt.id) : -1;
  const waehle = (p: Projekt | undefined) => p && setzeParam({ projekt: projektSchluessel(p) });
  const blaettern = (richtung: -1 | 1) => waehle(gefiltert[index + richtung]);
  usePfeilBlaettern(!!ausgewaehlt, blaettern);
  const akteOeffnen = (p: Projekt) => navigate(`/projekte/${projektSchluessel(p)}`);
  const zeileKlick = (p: Projekt, e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      window.open(`/projekte/${projektSchluessel(p)}`, "_blank", "noopener");
      return;
    }
    waehle(p);
  };

  if (isLoading) return <SkeletonList count={4} />;
  if (error && !projekte) {
    return (
      <div>
        <SeitenKopf titel="Projekte" />
        <FehlerZustand fehler={error} was="Die Projekte" onErneut={() => void refetch()} />
      </div>
    );
  }

  const kachelText = (anzahl: number, einzahl: string, mehrzahl: string) => `${anzahl} ${anzahl === 1 ? einzahl : mehrzahl}`;

  return (
    <div>
      <SeitenKopf titel="Projekte" anzahl={projekte?.length ?? 0}>
        <AnsichtUmschalter wert={ansicht} optionen={UMSCHALTER} onWechsel={wechsleAnsicht} />
        {darfAnlegen && (
          <button onClick={() => setNeu(true)} className={NEU_BUTTON_KLASSE}>
            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
            Neues Projekt
          </button>
        )}
      </SeitenKopf>

      {projekte && projekte.length > 0 && (
        <div className={`mb-4 grid grid-cols-2 gap-3 ${werte.auftragswert !== null ? "xl:grid-cols-4" : ""}`}>
          <FilterKachel
            label="Laufende Projekte"
            wert={String(werte.laufend)}
            text={`${werte.planung} in Planung · ${werte.abnahme} in Abnahme`}
            aktiv={kachel === "laufend"}
            onClick={() => setzeKachel("laufend")}
          />
          <FilterKachel
            label="Braucht dich"
            punkt={werte.brauchtDich > 0 ? "bg-st-fehlt-dot" : undefined}
            wert={kennzahlenListe ? String(werte.brauchtDich) : "–"}
            text={
              [
                werte.behinderungen > 0 && kachelText(werte.behinderungen, "Behinderung", "Behinderungen"),
                werte.meilensteine > 0 && `${kachelText(werte.meilensteine, "Meilenstein", "Meilensteine")} überfällig`,
              ]
                .filter(Boolean)
                .join(" · ") || "keine Behinderungen, nichts überfällig"
            }
            aktiv={kachel === "braucht_dich"}
            onClick={() => setzeKachel("braucht_dich")}
          />
          {werte.auftragswert !== null && (
            <FilterKachel
              label="Auftragswert laufend"
              wert={`${geldKurz(werte.auftragswert)} €`}
              text={`davon ${geldKurz(werte.abgerechnet ?? 0)} € abgerechnet`}
            />
          )}
          {werte.ueberPlan !== null && (
            <FilterKachel
              label="Über Plan"
              punkt={werte.ueberPlan > 0 ? "bg-st-arbeit-dot" : undefined}
              wert={String(werte.ueberPlan)}
              text="Kosten laufen dem Fortschritt voraus"
              aktiv={kachel === "ueber_plan"}
              onClick={() => setzeKachel("ueber_plan")}
            />
          )}
        </div>
      )}

      <FilterLeiste
        felder={FELDER}
        zustand={zustand}
        variante="office"
        suchPlatzhalter="Projekt oder Kunde"
        className="mb-4"
        schnellfilter={[
          { key: "laufend", label: "Laufend", aktiv: kachel === "laufend", onClick: () => setzeKachel("laufend") },
          {
            key: "meine",
            label: "Meine",
            anzahl: meineAnzahl,
            aktiv: hat("projektleitung", PERSON_ICH),
            onClick: () => umschalten({ feld: "projektleitung", op: "ist", wert: [PERSON_ICH] }, hat("projektleitung", PERSON_ICH)),
          },
          {
            key: "abgeschlossen",
            label: "Abgeschlossen",
            aktiv: hat("phase", "abgeschlossen"),
            onClick: () => umschalten({ feld: "phase", op: "ist", wert: ["abgeschlossen"] }, hat("phase", "abgeschlossen")),
          },
        ]}
      />

      {neu && (
        <NeuesProjektPanel
          onClose={() => setNeu(false)}
          onAngelegt={(p) => {
            setNeu(false);
            akteOeffnen(p);
          }}
        />
      )}

      {!projekte || projekte.length === 0 ? (
        <EmptyState
          icon={KanbanSquare}
          text="Noch kein Projekt angelegt. Projekte gliedern Aufträge, Aufgaben, Dateien und Bautagebuch eines Vorhabens."
          action={
            darfAnlegen ? (
              <button type="button" onClick={() => setNeu(true)} className="btn-ap px-4 py-2 text-sekundaer">
                Neues Projekt
              </button>
            ) : undefined
          }
        />
      ) : gefiltert.length === 0 ? (
        <EmptyState
          icon={Search}
          text={zustand.sucheVerzoegert && zustand.bedingungen.length === 0 && !kachel ? `Nichts gefunden für „${zustand.sucheVerzoegert}“` : "Keine Treffer für diese Filter"}
          action={
            <button
              type="button"
              onClick={() => {
                zustand.zuruecksetzen();
                setzeParam({ kachel: null });
              }}
              className="btn-ap px-4 py-2 text-sekundaer"
            >
              Filter zurücksetzen
            </button>
          }
        />
      ) : ansicht === "phasen" ? (
        <PhasenAnsicht projekte={gefiltert} kennzahlen={kennzahlen} onWaehle={zeileKlick} />
      ) : ansicht === "zeitachse" ? (
        <ZeitachsenAnsicht projekte={gefiltert} onWaehle={zeileKlick} />
      ) : (
        <ProjekteTabelle
          projekte={gefiltert}
          kennzahlen={kennzahlen}
          zeigeBudget={darfBudget}
          ausgewaehltId={ausgewaehlt?.id}
          onZeileKlick={zeileKlick}
          onZeileDoppelklick={akteOeffnen}
          hervorgehoben={zustand.bedingungen.map((b) => b.feld)}
        />
      )}

      {ausgewaehlt && (
        <SeitenPanel
          offen
          onClose={() => setzeParam({ projekt: null, reiter: null })}
          titel={ausgewaehlt.projektnummer ?? "Projekt"}
          minBreite={560}
          nebenListe
          aktionen={
            <BlaetternLeiste
              index={index}
              anzahl={gefiltert.length}
              onBlaettern={blaettern}
              einheit={{ vorheriger: "Vorheriges Projekt", naechster: "Nächstes Projekt" }}
              oeffnenText="Projekt öffnen"
              onOeffnen={() => akteOeffnen(ausgewaehlt)}
            />
          }
        >
          <div className="flex min-h-full flex-col px-5 pt-4">
            <ProjektSchnellansicht
              projekt={ausgewaehlt}
              reiter={reiter}
              onReiter={(r: SchnellReiter) => setzeParam({ reiter: r === "ueberblick" ? null : r })}
            />
          </div>
        </SeitenPanel>
      )}
    </div>
  );
}
