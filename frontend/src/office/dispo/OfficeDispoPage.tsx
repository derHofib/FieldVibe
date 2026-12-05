import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  Car,
  ChevronLeft,
  ChevronRight,
  Coffee,
  ExternalLink,
  GripVertical,
  Inbox,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Rnd } from "react-rnd";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { abwesenheitenApi, arbeitszeitApi, projekteApi, termineApi, usersApi } from "../../api/endpoints";
import { AktionsMenue } from "../../components/AktionsMenue";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { istUeberfaellig, tageSeit } from "../../config/vorgangDarstellung";
import { useAlleSeitenLaden, useVorgangsListe } from "../../hooks/useVorgangsListe";
import type { FeedCard, Termin, TerminWarnung } from "../../types";
import { Karte, SeitenKopf } from "../OfficeUi";
import { useAuth } from "../../context/AuthContext";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { Select } from "../../components/apple/Select";
import { Monogramm } from "../../components/apple/Monogramm";
import { StatusPille } from "../../components/apple/StatusPille";
import { SegmentedControl } from "../../components/apple/SegmentedControl";
import { STATUS_PILLE_KLASSE } from "../../components/apple/status";
import { SkeletonList } from "../../components/Skeleton";
import { DispoMonat } from "./DispoMonat";
import { DispoWoche } from "./DispoWoche";
import { TERMIN_KANTE, TERMIN_STATUS_TOKEN, formatUhrzeit } from "./dispoDarstellung";
import {
  addTage,
  datumKey,
  monatsBeginn,
  terminBeschriftung,
  wochenBeginn,
  wochenSoll,
  zeitraumLabel,
  type DispoAnsicht,
} from "./dispoZeit";

const START_STUNDE = 7;
const ENDE_STUNDE = 19;
const STUNDEN = Array.from({ length: ENDE_STUNDE - START_STUNDE }, (_, i) => START_STUNDE + i);
const PX_PRO_STUNDE = 96;
const PX_PRO_MINUTE = PX_PRO_STUNDE / 60;
const ROW_HOEHE = 64;
const BAR_PAD = 8;
const LABEL_BREITE = 160;
const RASTER_MINUTEN = 15;

const GESAMT_MINUTEN = (ENDE_STUNDE - START_STUNDE) * 60;
const GESAMT_BREITE = (ENDE_STUNDE - START_STUNDE) * PX_PRO_STUNDE;

function tagsBeginn(tag: Date): Date {
  const d = new Date(tag);
  d.setHours(START_STUNDE, 0, 0, 0);
  return d;
}

function tagsEnde(tag: Date): Date {
  const d = new Date(tag);
  d.setHours(ENDE_STUNDE, 0, 0, 0);
  return d;
}

function istGleicherTag(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

function minutenSeitTagesbeginn(iso: string, beginn: Date): number {
  return (new Date(iso).getTime() - beginn.getTime()) / 60000;
}

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const ANSICHT_SPEICHER = "dispo.ansicht";

function ansichtLesen(): DispoAnsicht {
  try {
    const w = localStorage.getItem(ANSICHT_SPEICHER);
    if (w === "tag" || w === "woche" || w === "monat") return w;
  } catch {
    // Speicher gesperrt: Standardansicht
  }
  return "woche";
}

interface Techniker {
  id: string;
  name: string;
}

/** Gantt-Dispo: Zeilen = Techniker, Spalten = Tagesstunden. Bestehende
 * Termine sind per react-rnd verschieb-/verlaengerbar (dieselbe Bibliothek
 * wie ein freihaendiger Pointer-Handler -- volle Kontrolle, keine neue Abhaengigkeit).
 * Unbisponierte Vorgaenge (kein aktiver Termin, siehe app/models/termin.py)
 * sammeln sich links nach Faelligkeit sortiert und werden per natives
 * Drag&Drop (gleiche Technik wie DispoBoardPage.tsx) in die Zeitachse
 * gezogen. */
export function OfficeDispoPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tag, setTag] = useState(() => new Date());
  const [warnungen, setWarnungen] = useState<TerminWarnung[]>([]);
  const [fehler, setFehler] = useState<string | null>(null);
  const meldeFehler = (err: unknown) =>
    setFehler(err instanceof ApiError ? err.message : "Verbindung fehlgeschlagen — bitte erneut versuchen.");
  const [bearbeitenId, setBearbeitenId] = useState<string | null>(null);
  const [projektId, setProjektId] = useState("");
  const [planenOffen, setPlanenOffen] = useState(false);
  const [planenVorgang, setPlanenVorgang] = useState<FeedCard | null>(null);
  const [ansicht, setAnsicht] = useState<DispoAnsicht>(ansichtLesen);
  const gridRef = useRef<HTMLDivElement>(null);

  const wechsleAnsicht = (a: DispoAnsicht) => {
    setAnsicht(a);
    try {
      localStorage.setItem(ANSICHT_SPEICHER, a);
    } catch {
      // nur eine Komfortfunktion
    }
  };
  const blaettern = (richtung: -1 | 1) =>
    setTag((d) =>
      ansicht === "tag"
        ? addTage(d, richtung)
        : ansicht === "woche"
          ? addTage(d, 7 * richtung)
          : new Date(d.getFullYear(), d.getMonth() + richtung, 1),
    );

  const beginn = useMemo(() => tagsBeginn(tag), [tag]);
  const ende = useMemo(() => tagsEnde(tag), [tag]);
  const heute = istGleicherTag(tag, new Date());
  // Zeitraum der Terminabfrage: Tag = Stundenraster, sonst volle Tage [von, bis).
  const { von, bis } = useMemo(() => {
    if (ansicht === "tag") return { von: beginn, bis: ende };
    if (ansicht === "woche") {
      const mo = wochenBeginn(tag);
      return { von: mo, bis: addTage(mo, 7) };
    }
    const m = monatsBeginn(tag);
    return { von: m, bis: new Date(m.getFullYear(), m.getMonth() + 1, 1) };
  }, [ansicht, tag, beginn, ende]);

  const { hatRecht } = useAuth();
  const { data: technikerListe } = useQuery({ queryKey: ["users", "auswahl"], queryFn: usersApi.auswahl, enabled: hatRecht("mitarbeiterverwaltung", "sehen") });
  // Spiegelt app/api/routes/termine.py:_load_vorgang_and_techniker -- jeder
  // aktive mandant_admin/custom-Account kann als Techniker eingeplant werden.
  const technikers: Techniker[] = (technikerListe ?? []).filter(
    (u) => u.aktiv && (u.role === "mandant_admin" || u.role === "custom"),
  );

  const { data: projekte } = useQuery({ queryKey: ["projekte"], queryFn: () => projekteApi.list() });

  // Beide Rechte können fehlen (403): dann still ohne Abwesenheiten bzw. Soll weiterarbeiten.
  const zeigtAbwesenheit = ansicht !== "tag";
  const { data: abwesenheiten } = useQuery({
    queryKey: ["abwesenheiten", "kalender", datumKey(von), datumKey(addTage(bis, -1))],
    queryFn: () => abwesenheitenApi.kalender(datumKey(von), datumKey(addTage(bis, -1))),
    enabled: zeigtAbwesenheit,
    retry: false,
  });

  const { data: termine } = useQuery({
    queryKey: ["termine", ansicht, von.toISOString(), projektId],
    queryFn: () =>
      termineApi.list({
        von: von.toISOString(),
        bis: bis.toISOString(),
        ...(projektId ? { projekt_id: projektId } : {}),
      }),
  });

  // Ein Projekt-Filter grenzt neben der Zeitachse auch den "Nicht
  // disponiert"-Backlog links ein.
  const backlogFilter = useMemo(
    () => ({
      unbisponiert: "true",
      sort: "faelligkeit_am",
      ...(projektId ? { projekt_id: projektId } : {}),
    }),
    [projektId],
  );
  const {
    data: backlogData,
    fetchNextPage,
    hasNextPage,
    isLoading: backlogLaedt,
    error: backlogFehler,
    refetch: backlogNeuLaden,
  } = useVorgangsListe(backlogFilter);
  useAlleSeitenLaden(true, hasNextPage, fetchNextPage);
  const backlog: FeedCard[] = backlogData?.pages.flatMap((p) => p.items) ?? [];

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: termineApi.create,
    onSuccess: (result) => {
      setWarnungen(result.warnungen);
      setBearbeitenId(result.termin.id);
      queryClient.invalidateQueries({ queryKey: ["termine"] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
    onError: meldeFehler,
  });

  const updateMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: ({ id, body }: { id: string; body: Parameters<typeof termineApi.update>[1] }) =>
      termineApi.update(id, body),
    onSuccess: (result) => {
      setWarnungen(result.warnungen);
      queryClient.invalidateQueries({ queryKey: ["termine"] });
    },
    onError: meldeFehler,
  });

  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: termineApi.remove,
    onSuccess: () => {
      setBearbeitenId(null);
      queryClient.invalidateQueries({ queryKey: ["termine"] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
    onError: meldeFehler,
  });

  const sollQueries = useQueries({
    queries: technikers.map((t) => ({
      queryKey: ["arbeitszeit", "soll", t.id],
      queryFn: () => arbeitszeitApi.soll(t.id),
      enabled: ansicht === "woche",
      retry: false,
      staleTime: 5 * 60_000,
    })),
  });
  const sollStunden = new Map(
    technikers.map((t, i) => [t.id, wochenSoll(sollQueries[i]?.data, wochenBeginn(tag))] as const),
  );

  const technikerIndex = new Map(technikers.map((t, i) => [t.id, i]));
  const bearbeitenTermin = (termine ?? []).find((t) => t.id === bearbeitenId) ?? null;

  const positionAusPixel = (xPx: number, yPx: number) => {
    const rasterPx = RASTER_MINUTEN * PX_PRO_MINUTE;
    const startMin = Math.max(
      0,
      Math.min(GESAMT_MINUTEN - RASTER_MINUTEN, Math.round(xPx / rasterPx) * RASTER_MINUTEN),
    );
    const rowIndex = Math.max(0, Math.min(technikers.length - 1, Math.round(yPx / ROW_HOEHE)));
    return { startMin, rowIndex };
  };

  const handleDropAusBacklog = (e: React.DragEvent) => {
    e.preventDefault();
    const vorgangId = e.dataTransfer.getData("text/plain");
    const vorgangTitel = e.dataTransfer.getData("application/x-vorgang-titel") || "Termin";
    if (!vorgangId || !gridRef.current || technikers.length === 0) return;
    const rect = gridRef.current.getBoundingClientRect();
    const { startMin, rowIndex } = positionAusPixel(e.clientX - rect.left, e.clientY - rect.top);
    const start = new Date(beginn.getTime() + startMin * 60000);
    const endeTermin = new Date(start.getTime() + Math.min(60, GESAMT_MINUTEN - startMin) * 60000);
    createMutation.mutate({
      vorgang_id: vorgangId,
      techniker_id: technikers[rowIndex].id,
      titel: vorgangTitel,
      start_at: start.toISOString(),
      ende_at: endeTermin.toISOString(),
    });
  };

  const handleDragStop = (termin: Termin, xPx: number, yPx: number) => {
    const { startMin, rowIndex } = positionAusPixel(xPx, yPx);
    const dauerMs = new Date(termin.ende_at).getTime() - new Date(termin.start_at).getTime();
    const neuerStart = new Date(beginn.getTime() + startMin * 60000);
    const neuesEnde = new Date(neuerStart.getTime() + dauerMs);
    updateMutation.mutate({
      id: termin.id,
      body: {
        techniker_id: technikers[rowIndex].id,
        start_at: neuerStart.toISOString(),
        ende_at: neuesEnde.toISOString(),
      },
    });
  };

  const handleResizeStop = (termin: Termin, xPx: number, breitePx: number) => {
    const rasterPx = RASTER_MINUTEN * PX_PRO_MINUTE;
    const startMin = Math.max(0, Math.round(xPx / rasterPx) * RASTER_MINUTEN);
    const dauerMin = Math.max(RASTER_MINUTEN, Math.round(breitePx / rasterPx) * RASTER_MINUTEN);
    const neuerStart = new Date(beginn.getTime() + startMin * 60000);
    const neuesEnde = new Date(neuerStart.getTime() + dauerMin * 60000);
    updateMutation.mutate({
      id: termin.id,
      body: { start_at: neuerStart.toISOString(), ende_at: neuesEnde.toISOString() },
    });
  };

  const mitTag = (iso: string, ziel: Date) => {
    const d = new Date(iso);
    d.setFullYear(ziel.getFullYear(), ziel.getMonth(), ziel.getDate());
    return d;
  };

  const handleTerminVerschieben = (termin: Termin, technikerId: string, ziel: Date) => {
    const dauerMs = new Date(termin.ende_at).getTime() - new Date(termin.start_at).getTime();
    const neuerStart = mitTag(termin.start_at, ziel);
    if (technikerId === termin.techniker_id && neuerStart.getTime() === new Date(termin.start_at).getTime()) return;
    updateMutation.mutate({
      id: termin.id,
      body: {
        techniker_id: technikerId,
        start_at: neuerStart.toISOString(),
        ende_at: new Date(neuerStart.getTime() + dauerMs).toISOString(),
      },
    });
  };

  const handleVorgangInZelle = (vorgangId: string, titel: string, technikerId: string, ziel: Date) => {
    const start = new Date(ziel.getFullYear(), ziel.getMonth(), ziel.getDate(), 8);
    createMutation.mutate({
      vorgang_id: vorgangId,
      techniker_id: technikerId,
      titel,
      start_at: start.toISOString(),
      ende_at: new Date(start.getTime() + 60 * 60000).toISOString(),
    });
  };

  const jetztOffsetPx = heute
    ? Math.max(0, Math.min(GESAMT_BREITE, minutenSeitTagesbeginn(new Date().toISOString(), beginn) * PX_PRO_MINUTE))
    : null;

  return (
    <div>
      <SeitenKopf titel="Dispo">
        <div className="flex items-center gap-1">
          <button
            onClick={() => blaettern(-1)}
            className="btn-touch rounded-md p-1.5 text-label2 hover:bg-fill"
            aria-label="Zurück"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="flex h-8 items-center gap-2 rounded-[var(--radius-ap-input)] border border-sep bg-card px-3 text-sekundaer font-medium text-label tabular-nums">
            <CalendarDays size={14} strokeWidth={1.75} aria-hidden="true" className="text-label2" />
            {zeitraumLabel(ansicht, tag)}
          </span>
          <button
            onClick={() => blaettern(1)}
            className="btn-touch rounded-md p-1.5 text-label2 hover:bg-fill"
            aria-label="Weiter"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <button onClick={() => setTag(new Date())} className="px-2 text-sekundaer font-medium text-label2 hover:text-label">
          Heute
        </button>
        <SegmentedControl
          ariaLabel="Zeitraum"
          optionen={[
            { wert: "tag", label: "Tag" },
            { wert: "woche", label: "Woche" },
            { wert: "monat", label: "Monat" },
          ]}
          wert={ansicht}
          onChange={wechsleAnsicht}
        />
        <Select className="w-44" groesse="kompakt"
          value={projektId}
          onChange={(e) => setProjektId(e.target.value)}
          aria-label="Nach Projekt filtern"
        >
          <option value="">Alle Projekte</option>
          {(projekte ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <button
          onClick={() => setPlanenOffen(true)}
          disabled={backlog.length === 0 || technikers.length === 0}
          title={backlog.length === 0 ? "Keine ungeplanten Einsätze" : undefined}
          className="btn-ap-primary disabled:opacity-50"
        >
          <CalendarPlus size={14} strokeWidth={2} aria-hidden="true" />
          Termin planen
        </button>
      </SeitenKopf>

      {fehler && (
        <div className="mb-4 flex items-center justify-between gap-2 border rounded-[var(--radius-ap-md)] border-st-fehlt px-3 py-2 text-fliess text-st-fehlt">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={14} strokeWidth={1.5} /> {fehler}
          </span>
          <button onClick={() => setFehler(null)} className="text-sekundaer underline">
            Ausblenden
          </button>
        </div>
      )}

      {warnungen.length > 0 && (
        <div className="mb-4 border rounded-[var(--radius-ap-card)] border-st-arbeit p-3 text-fliess text-st-arbeit">
          {warnungen.map((w, i) => (
            <p key={i} className="flex items-center gap-1">
              <AlertTriangle size={13} strokeWidth={2} /> {w.meldung}
            </p>
          ))}
          <button onClick={() => setWarnungen([])} className="mt-1 text-sekundaer underline">
            Ausblenden
          </button>
        </div>
      )}

      <div className="flex items-start gap-4">
        <div className="w-[228px] shrink-0 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-meta font-semibold text-label2">
              Ungeplant
            </span>
            <span className="rounded-full bg-fill px-2 text-meta font-semibold text-label2 tabular-nums">
              {backlog.length}
            </span>
          </div>
          {backlogLaedt ? (
            <SkeletonList count={4} />
          ) : backlogFehler && !backlogData ? (
            <FehlerZustand fehler={backlogFehler} was="Die offenen Einsätze" onErneut={() => void backlogNeuLaden()} />
          ) : backlog.length === 0 ? (
            <EmptyState icon={Inbox} text="Alles disponiert." />
          ) : (
            <div className="max-h-[calc(100vh-220px)] space-y-2 overflow-y-auto p-0.5">
              {backlog.map((v) => {
                const ueberfaellig = istUeberfaellig(v.faelligkeit_am);
                return (
                  <div
                    key={v.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", v.id);
                      e.dataTransfer.setData("application/x-vorgang-titel", v.titel);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    className="card-ap card-interactive cursor-grab rounded-[12px] px-3 py-2.5"
                  >
                    {/* Als Button: per Drag&Drop auf die Zeitachse ziehen bleibt
                        der Hauptweg, aber per Tastatur/Screenreader ist die Karte
                        sonst nicht erreichbar -- Klick/Enter öffnet dieselbe
                        Terminplanung als Formular (BacklogPlanenPanel). */}
                    <button
                      type="button"
                      onClick={() => setPlanenVorgang(v)}
                      disabled={technikers.length === 0}
                      className="flex w-full items-start gap-1.5 text-left disabled:cursor-not-allowed"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center justify-between text-meta text-label3 tabular-nums">
                          {v.vorgangsnummer}
                          <GripVertical size={14} aria-hidden="true" />
                        </p>
                        <p className="truncate text-sekundaer font-semibold text-label">
                          {v.titel}
                        </p>
                        <p className="truncate text-meta text-label2">
                          {v.kunde_name}
                        </p>
                        {v.faelligkeit_am && (
                          <span className="mt-1.5 block">
                            <StatusPille
                              status={ueberfaellig ? "fehlt" : "geplant"}
                              label={
                                ueberfaellig
                                  ? `${tageSeit(v.faelligkeit_am)} Tage überfällig`
                                  : `fällig ${new Date(v.faelligkeit_am).toLocaleDateString("de-DE")}`
                              }
                            />
                          </span>
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {backlog.length > 0 && (
            <p className="pt-1 text-center text-meta text-label3">Einsatz in den Plan ziehen</p>
          )}
        </div>

        <Karte className="min-w-0 flex-1 overflow-hidden">
          {technikers.length === 0 ? (
            <EmptyState icon={Inbox} text="Kein einplanbarer Techniker vorhanden." />
          ) : ansicht === "woche" ? (
            <DispoWoche
              tag={tag}
              technikers={technikers}
              termine={termine ?? []}
              abwesenheiten={abwesenheiten}
              sollStunden={sollStunden}
              onTerminKlick={setBearbeitenId}
              onTerminVerschieben={handleTerminVerschieben}
              onVorgangDrop={handleVorgangInZelle}
            />
          ) : ansicht === "monat" ? (
            <DispoMonat
              tag={tag}
              technikers={technikers}
              termine={termine ?? []}
              abwesenheiten={abwesenheiten}
              onTagWaehlen={(d) => {
                setTag(d);
                wechsleAnsicht("tag");
              }}
            />
          ) : (
            <div className="overflow-x-auto">
              <div style={{ width: LABEL_BREITE + GESAMT_BREITE }}>
                <div className="flex border-b border-sep">
                  <div
                    className="sticky left-0 z-10 shrink-0 bg-card"
                    style={{ width: LABEL_BREITE }}
                  />
                  {STUNDEN.map((h) => (
                    <div
                      key={h}
                      className="shrink-0 border-l border-sep py-1.5 pl-1.5 text-meta font-medium text-label2"
                      style={{ width: PX_PRO_STUNDE }}
                    >
                      {h}:00
                    </div>
                  ))}
                </div>

                <div className="relative" style={{ height: technikers.length * ROW_HOEHE }}>
                  <div
                    className="sticky left-0 z-10 shrink-0 bg-card"
                    style={{ width: LABEL_BREITE }}
                  >
                    {technikers.map((t, i) => (
                      <div
                        key={t.id}
                        className="absolute inset-x-0 flex items-center border-b border-sep px-2 text-sekundaer font-medium text-label "
                        style={{ top: i * ROW_HOEHE, height: ROW_HOEHE }}
                      >
                        <Monogramm name={t.name} groesse={32} />
                        <span className="ml-2 truncate">{t.name}</span>
                      </div>
                    ))}
                  </div>

                  <div
                    ref={gridRef}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDropAusBacklog}
                    className="absolute top-0"
                    style={{
                      left: LABEL_BREITE,
                      width: GESAMT_BREITE,
                      height: technikers.length * ROW_HOEHE,
                    }}
                  >
                    {technikers.map((_, i) => (
                      <div
                        key={i}
                        className="absolute inset-x-0 border-b border-sep "
                        style={{ top: (i + 1) * ROW_HOEHE - 1 }}
                      />
                    ))}
                    {STUNDEN.map((h, i) => (
                      <div
                        key={h}
                        className="absolute inset-y-0 border-l border-sep "
                        style={{ left: i * PX_PRO_STUNDE }}
                      />
                    ))}
                    {jetztOffsetPx !== null && (
                      <div
                        className="absolute inset-y-0 z-20 w-0.5 bg-acc-line"
                        style={{ left: jetztOffsetPx }}
                      />
                    )}

                    {(termine ?? []).map((termin) => {
                      const rowIndex = technikerIndex.get(termin.techniker_id);
                      if (rowIndex === undefined) return null;
                      const startMin = minutenSeitTagesbeginn(termin.start_at, beginn);
                      const dauerMin =
                        (new Date(termin.ende_at).getTime() - new Date(termin.start_at).getTime()) / 60000;
                      const abgesagt = termin.status === "abgesagt";

                      return (
                        <div key={termin.id}>
                          {!!termin.fahrzeit_minuten && (
                            <div
                              title={`${termin.fahrzeit_minuten} Min. Fahrzeit`}
                              className="absolute flex items-center justify-center rounded-l-md bg-fill2 text-label2"
                              style={{
                                left: (startMin - termin.fahrzeit_minuten) * PX_PRO_MINUTE,
                                top: rowIndex * ROW_HOEHE + BAR_PAD,
                                width: termin.fahrzeit_minuten * PX_PRO_MINUTE,
                                height: ROW_HOEHE - BAR_PAD * 2,
                              }}
                            >
                              <Car size={12} strokeWidth={2} />
                            </div>
                          )}
                          {!!termin.pause_minuten && (
                            <div
                              title={`${termin.pause_minuten} Min. Pause`}
                              className="absolute flex items-center justify-center rounded-r-md bg-fill2 text-label2"
                              style={{
                                left: (startMin + dauerMin) * PX_PRO_MINUTE,
                                top: rowIndex * ROW_HOEHE + BAR_PAD,
                                width: termin.pause_minuten * PX_PRO_MINUTE,
                                height: ROW_HOEHE - BAR_PAD * 2,
                              }}
                            >
                              <Coffee size={12} strokeWidth={2} />
                            </div>
                          )}
                          <Rnd
                            bounds="parent"
                            dragGrid={[RASTER_MINUTEN * PX_PRO_MINUTE, ROW_HOEHE]}
                            resizeGrid={[RASTER_MINUTEN * PX_PRO_MINUTE, ROW_HOEHE]}
                            minWidth={RASTER_MINUTEN * PX_PRO_MINUTE}
                            enableResizing={{ left: true, right: true }}
                            position={{ x: startMin * PX_PRO_MINUTE, y: rowIndex * ROW_HOEHE + BAR_PAD }}
                            size={{ width: dauerMin * PX_PRO_MINUTE, height: ROW_HOEHE - BAR_PAD * 2 }}
                            onDragStop={(_e, d) => handleDragStop(termin, d.x, d.y)}
                            onResizeStop={(_e, _dir, ref, _delta, position) =>
                              handleResizeStop(termin, position.x, ref.offsetWidth)
                            }
                          >
                            <button
                              onClick={() => setBearbeitenId(termin.id)}
                              title={terminBeschriftung(termin)}
                              className={`btn-touch relative flex h-full w-full flex-col justify-center overflow-hidden rounded-[var(--radius-ap-md)] py-0 pr-2 pl-3.5 text-left text-sekundaer ${
                                STATUS_PILLE_KLASSE[TERMIN_STATUS_TOKEN[termin.status]]
                              } ${abgesagt ? "line-through opacity-70" : ""}`}
                            >
                              <span
                                aria-hidden="true"
                                className={`absolute inset-y-1.5 left-1.5 w-[3px] rounded-full ${TERMIN_KANTE[TERMIN_STATUS_TOKEN[termin.status]]}`}
                              />
                              <span className="truncate font-semibold">{terminBeschriftung(termin)}</span>
                              <span className="truncate text-meta tabular-nums opacity-80">
                                {formatUhrzeit(termin.start_at)}–{formatUhrzeit(termin.ende_at)}
                              </span>
                            </button>
                          </Rnd>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Karte>
      </div>

      {bearbeitenTermin && (
        <TerminBearbeitenPanel
          termin={bearbeitenTermin}
          technikers={technikers}
          onClose={() => setBearbeitenId(null)}
          onSave={(body) => updateMutation.mutate({ id: bearbeitenTermin.id, body })}
          onDelete={() => deleteMutation.mutate(bearbeitenTermin.id)}
          onZumVorgang={() => navigate(`/vorgaenge/${bearbeitenTermin.vorgang_id}/vollbild`)}
        />
      )}

      {(planenVorgang || planenOffen) && (
        <BacklogPlanenPanel
          vorgang={planenVorgang}
          backlog={backlog}
          technikers={technikers}
          beginn={beginn}
          onClose={() => {
            setPlanenVorgang(null);
            setPlanenOffen(false);
          }}
          onErstellen={(vorgang, body) => {
            createMutation.mutate({
              vorgang_id: vorgang.id,
              titel: vorgang.titel,
              ...body,
            });
            setPlanenVorgang(null);
            setPlanenOffen(false);
          }}
        />
      )}
    </div>
  );
}

function TerminBearbeitenPanel({
  termin,
  technikers,
  onClose,
  onSave,
  onDelete,
  onZumVorgang,
}: {
  termin: Termin;
  technikers: Techniker[];
  onClose: () => void;
  onSave: (body: Parameters<typeof termineApi.update>[1]) => void;
  onDelete: () => void;
  onZumVorgang: () => void;
}) {
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const [titel, setTitel] = useState(termin.titel);
  const [technikerId, setTechnikerId] = useState(termin.techniker_id);
  const [start, setStart] = useState(toLocalInputValue(new Date(termin.start_at)));
  const [endeWert, setEndeWert] = useState(toLocalInputValue(new Date(termin.ende_at)));
  const [fahrzeit, setFahrzeit] = useState(termin.fahrzeit_minuten?.toString() ?? "");
  const [pause, setPause] = useState(termin.pause_minuten?.toString() ?? "");
  const [notiz, setNotiz] = useState(termin.notiz ?? "");
  const titelRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const speichern = () => {
    onSave({
      titel,
      techniker_id: technikerId,
      start_at: new Date(start).toISOString(),
      ende_at: new Date(endeWert).toISOString(),
      // Math.max statt einer eigenen Fehlermeldung -- ein negativer Wert ist
      // hier so gut wie immer ein Vertipper (Minus statt Loeschen), kein
      // absichtlicher Eingabewert, den man dem Nutzer erst erklaeren muesste.
      fahrzeit_minuten: fahrzeit === "" ? null : Math.max(0, Number(fahrzeit)),
      pause_minuten: pause === "" ? null : Math.max(0, Number(pause)),
      notiz: notiz === "" ? null : notiz,
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Termin bearbeiten"
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-sm space-y-3 overflow-y-auto bg-card p-4 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-fliess font-bold text-label">Termin bearbeiten</h2>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-label2 hover:bg-fill"
          >
            <X size={16} />
          </button>
        </div>

        <button
          onClick={onZumVorgang}
          className="flex items-center gap-1 text-sekundaer text-label underline-offset-2 hover:underline"
        >
          Zum Vorgang <ExternalLink size={12} />
        </button>

        <div>
          <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label2">Titel *</label>
          <input id={`${uid}-0`}
            ref={titelRef}
            value={titel}
            onChange={(e) => setTitel(e.target.value)}
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
        </div>

        <div>
          <label htmlFor={`${uid}-1`} className="mb-1 block text-sekundaer font-medium text-label2">Techniker</label>
          <Select id={`${uid}-1`}
            value={technikerId}
            onChange={(e) => setTechnikerId(e.target.value)}
          >
            {technikers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex gap-3">
          <div className="flex-1">
            <label htmlFor={`${uid}-2`} className="mb-1 block text-sekundaer font-medium text-label2">Start</label>
            <input id={`${uid}-2`}
              type="datetime-local"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div className="flex-1">
            <label htmlFor={`${uid}-3`} className="mb-1 block text-sekundaer font-medium text-label2">Ende</label>
            <input id={`${uid}-3`}
              type="datetime-local"
              value={endeWert}
              onChange={(e) => setEndeWert(e.target.value)}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
        </div>

        <div className="flex gap-3">
          <div className="flex-1">
            <label htmlFor={`${uid}-4`} className="mb-1 flex items-center gap-1 text-meta font-medium text-label2">
              <Car size={12} /> Fahrzeit (Min.)
            </label>
            <input id={`${uid}-4`}
              type="number"
              min={0}
              value={fahrzeit}
              onChange={(e) => setFahrzeit(e.target.value)}
              placeholder="0"
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div className="flex-1">
            <label htmlFor={`${uid}-5`} className="mb-1 flex items-center gap-1 text-sekundaer font-medium text-label2">
              <Coffee size={12} /> Pause danach (Min.)
            </label>
            <input id={`${uid}-5`}
              type="number"
              min={0}
              value={pause}
              onChange={(e) => setPause(e.target.value)}
              placeholder="0"
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${uid}-6`} className="mb-1 block text-sekundaer font-medium text-label2">Notiz</label>
          <textarea id={`${uid}-6`}
            value={notiz}
            onChange={(e) => setNotiz(e.target.value)}
            rows={2}
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          <AktionsMenue
            label="Weitere Termin-Aktionen"
            richtung="oben"
            eintraege={[
              {
                label: "Löschen",
                icon: Trash2,
                destruktiv: true,
                onClick: async () => {
                  if (await bestaetigen({ titel: "Termin löschen?", bestaetigenLabel: "Löschen" })) onDelete();
                },
              },
            ]}
          />
          <button
            onClick={speichern}
            disabled={!titel.trim()}
            className="btn-touch rounded-md btn-ap-primary px-4 py-1.5 text-sekundaer font-medium disabled:opacity-50"
          >
            Speichern
          </button>
        </div>
      </div>
    </div>
  );
}

/** Tastatur-/Screenreader-Alternative zum Drag&Drop eines Backlog-Vorgangs
 * auf die Zeitachse (siehe Klick-Handler an der Backlog-Karte oben) -- selbe
 * Felder wie TerminBearbeitenPanel, aber fuer die Neuanlage aus dem Backlog. */
function BacklogPlanenPanel({
  vorgang: vorgegeben,
  backlog,
  technikers,
  beginn,
  onClose,
  onErstellen,
}: {
  /** null: Vorgang wird im Panel aus dem Backlog gewählt ("Termin planen" im Kopf). */
  vorgang: FeedCard | null;
  backlog: FeedCard[];
  technikers: Techniker[];
  beginn: Date;
  onClose: () => void;
  onErstellen: (vorgang: FeedCard, body: { techniker_id: string; start_at: string; ende_at: string }) => void;
}) {
  const uid = useId();
  const [gewaehlteId, setGewaehlteId] = useState(backlog[0]?.id ?? "");
  const vorgang = vorgegeben ?? backlog.find((v) => v.id === gewaehlteId) ?? null;
  const [technikerId, setTechnikerId] = useState(technikers[0]?.id ?? "");
  const [start, setStart] = useState(toLocalInputValue(beginn));
  const [endeWert, setEndeWert] = useState(toLocalInputValue(new Date(beginn.getTime() + 60 * 60000)));
  const technikerRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    technikerRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={vorgang ? `Termin für ${vorgang.titel} planen` : "Termin planen"}
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-sm space-y-3 overflow-y-auto bg-card p-4 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-fliess font-bold text-label">Termin planen</h2>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-label2 hover:bg-fill"
          >
            <X size={16} />
          </button>
        </div>

        {vorgegeben ? (
          <p className="text-meta text-label2">
            {vorgegeben.vorgangsnummer} — {vorgegeben.titel}
          </p>
        ) : (
          <div>
            <label htmlFor={`${uid}-v`} className="mb-1 block text-sekundaer font-medium text-label2">Einsatz</label>
            <Select id={`${uid}-v`} value={gewaehlteId} onChange={(e) => setGewaehlteId(e.target.value)}>
              {backlog.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.vorgangsnummer} — {v.titel}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div>
          <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label2">Techniker</label>
          <Select id={`${uid}-0`}
            ref={technikerRef}
            value={technikerId}
            onChange={(e) => setTechnikerId(e.target.value)}
          >
            {technikers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex gap-3">
          <div className="flex-1">
            <label htmlFor={`${uid}-1`} className="mb-1 block text-sekundaer font-medium text-label2">Start</label>
            <input id={`${uid}-1`}
              type="datetime-local"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div className="flex-1">
            <label htmlFor={`${uid}-2`} className="mb-1 block text-sekundaer font-medium text-label2">Ende</label>
            <input id={`${uid}-2`}
              type="datetime-local"
              value={endeWert}
              onChange={(e) => setEndeWert(e.target.value)}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            onClick={() =>
              vorgang &&
              onErstellen(vorgang, {
                techniker_id: technikerId,
                start_at: new Date(start).toISOString(),
                ende_at: new Date(endeWert).toISOString(),
              })
            }
            disabled={!technikerId || !vorgang}
            className="btn-touch rounded-md btn-ap-primary px-4 py-1.5 text-sekundaer font-medium disabled:opacity-50"
          >
            Termin anlegen
          </button>
        </div>
      </div>
    </div>
  );
}
