import {
  createColumnHelper,
  flexRender,
  useTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useMemo, useState, type MouseEvent } from "react";

import { PROJEKT_PHASEN, type ProjektListenKennzahlen } from "../../api/projektAkte";
import { Monogramm } from "../../components/apple/Monogramm";
import { StatusPille } from "../../components/apple/StatusPille";
import type { Projekt } from "../../types";
import { Karte } from "../OfficeUi";
import { tabellenFeatures } from "../tabellenFeatures";
import { PHASE_TOKEN, datumKurz, geldKurz } from "./akte/akteDarstellung";
import { type Achse, achsenAnteil, achsenText, brauchtDichDringend, fortschritt, tagMs, zeitachse } from "./projektListe";

const spalten = createColumnHelper<typeof tabellenFeatures, Projekt>();
const STRICH = <span className="text-label3">–</span>;

export function FortschrittBalken({ projekt }: { projekt: Projekt }) {
  const f = fortschritt(projekt);
  if (!f) return STRICH;
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <span aria-hidden="true" className="h-[5px] w-[56px] overflow-hidden rounded-[9px] bg-fill2">
        <span className={`block h-full rounded-[9px] ${f.prozent === 100 ? "bg-st-erledigt-dot" : "bg-tint-solid"}`} style={{ width: `${f.prozent}%` }} />
      </span>
      <span className="w-10 text-right tabular-nums text-label2" title={`${f.erledigt} von ${f.gesamt} Einsätzen erledigt`}>
        {f.prozent} %
      </span>
    </span>
  );
}

/** Zeitraum als schmaler Balken auf der gemeinsamen Achse; dunkel bis heute, roter Strich = heute. */
export function ZeitraumBalken({ projekt, achse, breit = false }: { projekt: Projekt; achse: Achse | null; breit?: boolean }) {
  if (!achse) return STRICH;
  const heute = achsenAnteil(achse.heute, achse) * 100;
  const start = projekt.start_am ? tagMs(projekt.start_am) : null;
  const ende = projekt.ende_am ? tagMs(projekt.ende_am) + 86_400_000 : null;
  const links = start != null ? achsenAnteil(start, achse) * 100 : null;
  const rechts = ende != null ? achsenAnteil(ende, achse) * 100 : null;
  const fertig = projekt.phase === "abgeschlossen";
  const text = projekt.start_am || projekt.ende_am ? `${datumKurz(projekt.start_am)} bis ${datumKurz(projekt.ende_am)}` : "kein Zeitraum";
  return (
    <span role="img" aria-label={`Zeitraum ${text}`} title={text} className={`relative block h-3 ${breit ? "w-full" : "w-[110px]"}`}>
      <span aria-hidden="true" className="absolute top-1/2 h-px w-full -translate-y-1/2 bg-sep" />
      {links != null && rechts != null && (
        <>
          <span aria-hidden="true" className="absolute top-0.5 h-2 rounded-[9px] bg-fill2" style={{ left: `${links}%`, width: `${Math.max(rechts - links, 1)}%` }} />
          <span
            aria-hidden="true"
            className={`absolute top-0.5 h-2 rounded-[9px] ${fertig ? "bg-st-erledigt-dot" : "bg-tint-solid"}`}
            style={{ left: `${links}%`, width: `${Math.max(Math.min(heute, rechts) - links, 0)}%` }}
          />
        </>
      )}
      <span aria-hidden="true" className="absolute top-[-2px] h-4 w-0.5 rounded-full bg-st-fehlt-dot" style={{ left: `${heute}%` }} />
    </span>
  );
}

function KostenZelle({ k }: { k: ProjektListenKennzahlen | undefined }) {
  if (!k?.budget) return STRICH;
  const ist = Number(k.budget.kosten_ist);
  const plan = Number(k.budget.kosten_plan);
  const anteil = plan > 0 ? Math.min(100, (ist / plan) * 100) : 0;
  return (
    <span className="block min-w-[170px]">
      <span className="whitespace-nowrap tabular-nums text-label">
        {geldKurz(ist)} / {plan > 0 ? `${geldKurz(plan)} €` : "kein Plan"}
        {k.budget.ueber_plan && <span className="font-medium text-st-fehlt"> · über Plan</span>}
      </span>
      <span aria-hidden="true" className="mt-1 block h-[3px] w-full overflow-hidden rounded-[9px] bg-fill2">
        <span className={`block h-full rounded-[9px] ${k.budget.ueber_plan ? "bg-st-fehlt-dot" : "bg-tint-solid"}`} style={{ width: `${anteil}%` }} />
      </span>
    </span>
  );
}

function BrauchtDichZelle({ k }: { k: ProjektListenKennzahlen | undefined }) {
  if (!k || k.braucht_dich.gesamt === 0) return STRICH;
  const dringend = brauchtDichDringend(k.braucht_dich);
  return (
    <span
      className={`inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-[6px] px-1.5 text-meta font-semibold tabular-nums ${
        dringend ? "bg-st-fehlt-bg text-st-fehlt" : "bg-fill text-label2"
      }`}
    >
      <span className="sr-only">Braucht dich: </span>
      {k.braucht_dich.gesamt}
    </span>
  );
}

/** Projektliste als Steuerpult (Konzept 6.1): je Zeile Leitung, Phase, Fortschritt, Zeitraum mit Heute-Strich,
 * Kosten gegen Plan (nur mit Budgetrecht), nächster Meilenstein und "Braucht dich". Zeilenklick öffnet die
 * Schnellansicht (Seite), Doppelklick die Akte. */
export function ProjekteTabelle({
  projekte,
  kennzahlen,
  onZeileKlick,
  onZeileDoppelklick,
  ausgewaehltId,
  hervorgehoben,
  zeigeBudget = false,
}: {
  projekte: Projekt[];
  kennzahlen?: Map<string, ProjektListenKennzahlen>;
  onZeileKlick: (projekt: Projekt, e: MouseEvent) => void;
  onZeileDoppelklick?: (projekt: Projekt) => void;
  ausgewaehltId?: string | null;
  /** Spalten-Ids, auf die gerade eine Filterbedingung wirkt. */
  hervorgehoben?: string[];
  zeigeBudget?: boolean;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const achse = useMemo(() => zeitachse(projekte), [projekte]);
  const kz = useMemo(() => kennzahlen ?? new Map<string, ProjektListenKennzahlen>(), [kennzahlen]);

  const columns = useMemo(
    () =>
      spalten.columns([
        spalten.accessor("name", {
          header: "Projekt",
          cell: (info) => {
            const p = info.row.original;
            return (
              <span className="flex w-[230px] items-center gap-3">
                {p.projektleiter_name ? <Monogramm name={p.projektleiter_name} groesse={30} /> : <span className="w-[30px] shrink-0" />}
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-label" title={p.name}>{p.name}</span>
                  <span className="block truncate text-sekundaer text-label2">
                    {[p.projektnummer, p.kunde_name].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </span>
            );
          },
        }),
        spalten.accessor((p) => PROJEKT_PHASEN.findIndex((x) => x.wert === (p.phase ?? "umsetzung")), {
          id: "phase",
          header: "Phase",
          cell: (info) => {
            const phase = PROJEKT_PHASEN.find((x) => x.wert === (info.row.original.phase ?? "umsetzung"));
            return phase ? <StatusPille status={PHASE_TOKEN[phase.wert]} label={phase.label} /> : STRICH;
          },
        }),
        spalten.accessor((p) => fortschritt(p)?.prozent ?? -1, {
          id: "fortschritt",
          header: "Fortschritt",
          cell: (info) => <FortschrittBalken projekt={info.row.original} />,
        }),
        spalten.accessor((p) => p.start_am ?? "", {
          id: "zeitraum",
          header: achse ? `Zeitraum ${achsenText(achse)}` : "Zeitraum",
          cell: (info) => <ZeitraumBalken projekt={info.row.original} achse={achse} />,
        }),
        ...(zeigeBudget
          ? [
              spalten.accessor(
                (p) => {
                  const b = kz.get(p.id)?.budget;
                  return b && Number(b.kosten_plan) > 0 ? Number(b.kosten_ist) / Number(b.kosten_plan) : -1;
                },
                { id: "kosten", header: "Kosten / Plan", cell: (info) => <KostenZelle k={kz.get(info.row.original.id)} /> },
              ),
            ]
          : []),
        spalten.accessor((p) => kz.get(p.id)?.naechster_meilenstein?.datum ?? "9999", {
          id: "meilenstein",
          header: "Nächster Meilenstein",
          cell: (info) => {
            const m = kz.get(info.row.original.id)?.naechster_meilenstein;
            if (!m) return STRICH;
            return (
              <span className="block max-w-[150px]">
                <span className="block truncate text-label" title={m.titel}>{m.titel}</span>
                <span className={`block text-sekundaer ${m.ueberfaellig ? "font-medium text-st-fehlt" : "text-label2"}`}>
                  {m.ueberfaellig ? "überfällig" : datumKurz(m.datum)}
                </span>
              </span>
            );
          },
        }),
        spalten.accessor((p) => kz.get(p.id)?.braucht_dich.gesamt ?? -1, {
          id: "braucht_dich",
          header: "Braucht dich",
          cell: (info) => <BrauchtDichZelle k={kz.get(info.row.original.id)} />,
        }),
      ]),
    [achse, kz, zeigeBudget],
  );

  const table = useTable({
    features: tabellenFeatures,
    data: projekte,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
  });

  return (
    <Karte className="overflow-x-auto">
      <table className="w-full border-collapse text-fliess">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id} className="border-b border-sepstrong">
              {headerGroup.headers.map((header) => {
                const sortiert = header.column.getIsSorted();
                return (
                  <th
                    key={header.id}
                    onClick={header.column.getToggleSortingHandler()}
                    className={`cursor-pointer px-2.5 py-2 text-left text-meta font-medium whitespace-nowrap select-none hover:text-label ${
                      hervorgehoben?.includes(header.column.id) ? "text-tint-text" : "text-label2"
                    }`}
                  >
                    <span className="flex items-center gap-1">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {sortiert === "asc" ? (
                        <ArrowUp size={12} strokeWidth={2.5} />
                      ) : sortiert === "desc" ? (
                        <ArrowDown size={12} strokeWidth={2.5} />
                      ) : (
                        <ArrowUpDown size={11} strokeWidth={2} className="text-label3" />
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => {
            const gewaehlt = row.original.id === ausgewaehltId;
            return (
              <tr
                key={row.id}
                aria-selected={gewaehlt}
                onClick={(e) => onZeileKlick(row.original, e)}
                onDoubleClick={() => onZeileDoppelklick?.(row.original)}
                className={`cursor-pointer border-b border-sep last:border-b-0 ${gewaehlt ? "bg-acc-soft" : "hover:bg-fill"}`}
              >
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className="px-2.5 py-2.5 align-middle text-label">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Karte>
  );
}
