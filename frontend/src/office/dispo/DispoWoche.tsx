import { CalendarOff } from "lucide-react";
import { useMemo, useState } from "react";

import { Monogramm } from "../../components/apple/Monogramm";
import { STATUS_PILLE_KLASSE } from "../../components/apple/status";
import type { AbwesenheitKalenderEintrag, Termin } from "../../types";
import { ABWESENHEIT_ART_LABEL } from "../../utils/abwesenheit";
import {
  ABWESENHEIT_STREIFEN,
  DRAG_TERMIN,
  TERMIN_KANTE,
  TERMIN_STATUS_TOKEN,
  formatUhrzeit,
  terminLaeuft,
} from "./dispoDarstellung";
import {
  abwesenheitAmTag,
  addTage,
  datumKey,
  formatStunden,
  geplanteStunden,
  terminBeschriftung,
  wochenBeginn,
} from "./dispoZeit";

const WOCHENTAG_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

export interface DispoTechniker {
  id: string;
  name: string;
}

export function AbwesenheitBlock({ art, halb }: { art: AbwesenheitKalenderEintrag["art"]; halb: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 rounded-[var(--radius-ap-md)] px-2 py-1.5 text-label3 ${ABWESENHEIT_STREIFEN}`}
    >
      <CalendarOff size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sekundaer font-medium text-label2">{ABWESENHEIT_ART_LABEL[art]}</span>
        <span className="block truncate text-meta">{halb ? "halber Tag" : "ganztägig"}</span>
      </span>
    </div>
  );
}

/** Wochenraster: Zeilen = Techniker, Spalten = Tage (Mo–Fr, Sa/So nur bei
 * Terminen am Wochenende). Drag&Drop per HTML5 -- ein Termin-Block wechselt
 * Zelle (Uhrzeit/Dauer bleiben), ein Vorgang aus "Ungeplant" legt einen
 * Termin 08:00-09:00 an. */
export function DispoWoche({
  tag,
  technikers,
  termine,
  abwesenheiten,
  sollStunden,
  onTerminKlick,
  onTerminVerschieben,
  onVorgangDrop,
}: {
  tag: Date;
  technikers: DispoTechniker[];
  termine: Termin[];
  abwesenheiten: AbwesenheitKalenderEintrag[] | undefined;
  /** Wochen-Soll je Techniker-ID; fehlt der Eintrag, wird nur die Ist-Zahl gezeigt. */
  sollStunden: Map<string, number | null>;
  onTerminKlick: (id: string) => void;
  onTerminVerschieben: (termin: Termin, technikerId: string, tag: Date) => void;
  onVorgangDrop: (vorgangId: string, titel: string, technikerId: string, tag: Date) => void;
}) {
  const montag = useMemo(() => wochenBeginn(tag), [tag]);
  const naechsterMontag = addTage(montag, 7);
  const [dropZiel, setDropZiel] = useState<string | null>(null);
  const heute = datumKey(new Date());

  const wochenendeBelegt = termine.some((t) => {
    const w = new Date(t.start_at).getDay();
    return (w === 0 || w === 6) && t.status !== "abgesagt";
  });
  const tage = Array.from({ length: wochenendeBelegt ? 7 : 5 }, (_, i) => addTage(montag, i));

  const termineNachZelle = useMemo(() => {
    const map = new Map<string, Termin[]>();
    for (const t of termine) {
      const key = `${t.techniker_id}|${datumKey(new Date(t.start_at))}`;
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    for (const liste of map.values()) liste.sort((a, b) => a.start_at.localeCompare(b.start_at));
    return map;
  }, [termine]);

  const handleDrop = (e: React.DragEvent, technikerId: string, zielTag: Date) => {
    e.preventDefault();
    setDropZiel(null);
    const terminId = e.dataTransfer.getData(DRAG_TERMIN);
    if (terminId) {
      const termin = termine.find((t) => t.id === terminId);
      if (termin) onTerminVerschieben(termin, technikerId, zielTag);
      return;
    }
    const vorgangId = e.dataTransfer.getData("text/plain");
    if (!vorgangId) return;
    onVorgangDrop(vorgangId, e.dataTransfer.getData("application/x-vorgang-titel") || "Termin", technikerId, zielTag);
  };

  return (
    <div className="overflow-x-auto">
      <div
        className="grid"
        style={{
          gridTemplateColumns: `160px repeat(${tage.length}, minmax(124px, 1fr))`,
          minWidth: 160 + tage.length * 124,
        }}
      >
        <div className="sticky left-0 z-10 border-b border-sep bg-card" />
        {tage.map((d) => {
          const istHeute = datumKey(d) === heute;
          return (
            <div
              key={datumKey(d)}
              className={`flex items-center gap-1.5 border-b border-l border-sep px-3 py-2 text-sekundaer font-medium text-label2 ${
                istHeute ? "bg-acc-soft" : ""
              }`}
            >
              {WOCHENTAG_KURZ[(d.getDay() + 6) % 7]}
              <span
                className={`tabular-nums ${
                  istHeute ? "rounded-full bg-tint-solid px-1.5 text-tint-on" : "font-semibold text-label"
                }`}
              >
                {d.getDate()}.
              </span>
            </div>
          );
        })}

        {technikers.map((t) => {
          const ist = geplanteStunden(termine, t.id, montag, naechsterMontag);
          const soll = sollStunden.get(t.id) ?? null;
          return (
            <Zeile key={t.id}>
              <div className="sticky left-0 z-10 flex min-h-[120px] items-start gap-2 border-b border-sep bg-card px-3 py-3">
                <Monogramm name={t.name} groesse={32} />
                <div className="min-w-0">
                  <p className="text-sekundaer font-semibold leading-tight text-label">{t.name}</p>
                  <p className="mt-1 text-meta tabular-nums text-label2">
                    {formatStunden(ist)}
                    {soll !== null ? ` / ${formatStunden(soll)} Std.` : " Std."}
                  </p>
                </div>
              </div>
              {tage.map((d) => {
                const key = datumKey(d);
                const zellKey = `${t.id}|${key}`;
                const abw = abwesenheitAmTag(abwesenheiten, t.id, d);
                return (
                  <div
                    key={zellKey}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropZiel(zellKey);
                    }}
                    onDragLeave={() => setDropZiel((z) => (z === zellKey ? null : z))}
                    onDrop={(e) => handleDrop(e, t.id, d)}
                    className={`min-h-[120px] space-y-1.5 border-b border-l border-sep p-1.5 ${
                      dropZiel === zellKey ? "bg-fill2" : key === heute ? "bg-acc-soft" : ""
                    }`}
                  >
                    {abw && <AbwesenheitBlock art={abw.art} halb={abw.halb} />}
                    {(termineNachZelle.get(zellKey) ?? []).map((termin) => (
                      <TerminBlock key={termin.id} termin={termin} onKlick={() => onTerminKlick(termin.id)} />
                    ))}
                  </div>
                );
              })}
            </Zeile>
          );
        })}
      </div>
    </div>
  );
}

function Zeile({ children }: { children: React.ReactNode }) {
  return <div className="contents">{children}</div>;
}

function TerminBlock({ termin, onKlick }: { termin: Termin; onKlick: () => void }) {
  const status = TERMIN_STATUS_TOKEN[termin.status];
  const abgesagt = termin.status === "abgesagt";
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TERMIN, termin.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={onKlick}
      title={terminBeschriftung(termin)}
      className={`relative flex w-full cursor-grab flex-col overflow-hidden rounded-[var(--radius-ap-md)] py-1.5 pr-2 pl-3.5 text-left text-sekundaer ${
        STATUS_PILLE_KLASSE[status]
      } ${abgesagt ? "line-through opacity-70" : ""}`}
    >
      <span aria-hidden="true" className={`absolute inset-y-1.5 left-1.5 w-[3px] rounded-full ${TERMIN_KANTE[status]}`} />
      <span className="truncate font-semibold">{terminBeschriftung(termin)}</span>
      <span className="truncate text-meta tabular-nums opacity-80">
        {formatUhrzeit(termin.start_at)}–{formatUhrzeit(termin.ende_at)}
        {terminLaeuft(termin) && " · läuft"}
      </span>
    </button>
  );
}
