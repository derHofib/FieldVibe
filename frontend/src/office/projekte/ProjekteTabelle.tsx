import {
  createColumnHelper,
  flexRender,
  useTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useState } from "react";

import { PROJEKT_PHASEN } from "../../api/projektAkte";
import { StatusPille } from "../../components/apple/StatusPille";
import type { Projekt } from "../../types";
import { Karte } from "../OfficeUi";
import { tabellenFeatures } from "../tabellenFeatures";
import { PHASE_TOKEN } from "./akte/akteDarstellung";

const spalten = createColumnHelper<typeof tabellenFeatures, Projekt>();

const SPALTEN = spalten.columns([
  spalten.accessor((p) => p.projektnummer ?? "", {
    id: "projektnummer",
    header: "Nr.",
    cell: (info) => <span className="tabular-nums text-label2">{info.getValue() || "–"}</span>,
  }),
  spalten.accessor("name", { header: "Name" }),
  spalten.accessor((p) => p.phase ?? "", {
    id: "phase",
    header: "Phase",
    cell: (info) => {
      const phase = PROJEKT_PHASEN.find((x) => x.wert === info.getValue());
      return phase ? <StatusPille status={PHASE_TOKEN[phase.wert]} label={phase.label} /> : <span className="text-label2">–</span>;
    },
  }),
  spalten.accessor((p) => p.projektleiter_name ?? "", {
    id: "projektleitung",
    header: "Projektleitung",
    cell: (info) => info.getValue() || <span className="text-label2">–</span>,
  }),
  spalten.accessor("archiviert", {
    header: "Status",
    cell: (info) =>
      info.getValue() ? (
        <StatusPille status="geplant" label="Archiviert" />
      ) : (
        <StatusPille status="neu" label="Aktiv" />
      ),
  }),
  spalten.accessor((p) => p.anzahl_vorgaenge ?? -1, {
    id: "umfang",
    header: "Umfang",
    cell: (info) => {
      const p = info.row.original;
      if (p.anzahl_auftraege === undefined || p.anzahl_vorgaenge === undefined) return <span className="text-label2">—</span>;
      return `${p.anzahl_auftraege} ${p.anzahl_auftraege === 1 ? "Auftrag" : "Aufträge"} · ${p.anzahl_vorgaenge} ${p.anzahl_vorgaenge === 1 ? "Einsatz" : "Einsätze"}`;
    },
  }),
  spalten.accessor((p) => p.anzahl_offen ?? -1, {
    id: "offen",
    header: "Offen",
    cell: (info) => {
      const p = info.row.original;
      if (p.anzahl_offen === undefined) return <span className="text-label2">—</span>;
      return p.anzahl_offen > 0 ? (
        <StatusPille status="arbeit" label={`${p.anzahl_offen} offen`} />
      ) : (
        <StatusPille status="erledigt" label="alle erledigt" />
      );
    },
  }),
  spalten.accessor("created_at", {
    header: "Erstellt am",
    cell: (info) => new Date(info.getValue()).toLocaleDateString("de-DE"),
  }),
]);

/** Sortierbare Tabellen-Ansicht aller Projekte -- neuer Standard-Einstieg
 * in OfficeProjektePage.tsx (siehe dort): Zeilenklick oeffnet die
 * Projektakte (akte/ProjektAktePage.tsx). Gleiches Muster wie
 * AuftraegeTabelle.tsx. */
export function ProjekteTabelle({
  projekte,
  onZeileKlick,
  hervorgehoben,
}: {
  projekte: Projekt[];
  onZeileKlick: (projekt: Projekt) => void;
  /** Spalten-Ids, auf die gerade eine Filterbedingung wirkt. */
  hervorgehoben?: string[];
}) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const table = useTable({
    features: tabellenFeatures,
    data: projekte,
    columns: SPALTEN,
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
                    className={`cursor-pointer px-3 py-2 text-left text-meta font-medium select-none hover:text-label ${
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
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              onClick={() => onZeileKlick(row.original)}
              className="cursor-pointer border-b border-sep last:border-b-0 hover:bg-fill"
            >
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className="px-3 py-2 text-label">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Karte>
  );
}
