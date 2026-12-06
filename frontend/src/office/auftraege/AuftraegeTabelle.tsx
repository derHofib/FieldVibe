import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useMemo, useState } from "react";

import type { Auftrag } from "../../types";
import { istUeberfaellig } from "../../config/vorgangDarstellung";
import { formatDatum } from "../../utils/format";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken, projektLink } from "../../utils/verknuepfung";
import { ZustaendigeAvatare } from "./AuftragBausteine";
import { einsaetzeErledigt, einsaetzeGesamt } from "./auftragDarstellung";
import { Karte } from "../OfficeUi";
import { StatusPille } from "../../components/apple/StatusPille";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";

// "Industry"-Design (siehe docs/DESIGN.md): Rahmen-Tag statt gefuellter
// Pastell-Pille, gleiches Prinzip wie STATUS_BADGE in config/
// vorgangDarstellung.ts -- hier lokal, da Auftrag-Status nirgends sonst
// gebraucht wird.
export { AUFTRAG_STATUS_LABEL };

const spalten = createColumnHelper<Auftrag>();

// Projektname bevorzugt vom Server (projekt_name), sonst aus der Projektliste der Seite.
function baueSpalten(projektNamen: Map<string, string> | undefined) {
  const projektName = (a: Auftrag) => a.projekt_name ?? (a.projekt_id ? projektNamen?.get(a.projekt_id) : undefined) ?? null;
  return [
    spalten.accessor((a) => a.auftragsnummer ?? "", {
      id: "nummer",
      header: "Nummer",
      cell: (info) => <span className="tabular-nums text-label2">{info.getValue() || "—"}</span>,
    }),
    spalten.accessor("titel", { header: "Titel" }),
    spalten.accessor((a) => a.kunde_name ?? "—", {
      id: "kunde",
      header: "Kunde",
      cell: (info) => {
        const a = info.row.original;
        // Leistungsort unter dem Auftraggeber, damit sich viele Aufträge eines Kunden unterscheiden lassen.
        const ort = [a.standort?.bezeichnung, a.einheit].filter(Boolean).join(" · ");
        return (
          <>
            {info.getValue()}
            {ort && <span className="block text-sekundaer text-label2">{ort}</span>}
          </>
        );
      },
    }),
    spalten.accessor((a) => projektName(a) ?? "", {
      id: "projekt",
      header: "Projekt",
      cell: (info) => {
        const a = info.row.original;
        const name = projektName(a);
        if (!name || !a.projekt_id) return "—";
        return (
          // Zeilenklick öffnet den Auftrag, der Link darf es nicht mitauslösen.
          <VerknuepfungsLink to={projektLink(a.projekt_id)} onClick={(e) => e.stopPropagation()}>
            {name}
          </VerknuepfungsLink>
        );
      },
    }),
    spalten.accessor("status", {
      header: "Status",
      cell: (info) => (
        <StatusPille status={auftragStatusZuToken(info.getValue())} label={AUFTRAG_STATUS_LABEL[info.getValue()]} />
      ),
    }),
    spalten.accessor((a) => a.faelligkeit_am ?? "", {
      id: "faellig",
      header: "Fällig",
      cell: (info) => {
        const iso = info.getValue();
        return iso ? <span className={istUeberfaellig(iso) ? "font-medium text-st-fehlt" : ""}>{formatDatum(iso)}</span> : "—";
      },
    }),
    spalten.accessor((a) => einsaetzeGesamt(a), {
      id: "einsaetze",
      header: "Einsätze",
      cell: (info) => (info.getValue() ? `${einsaetzeErledigt(info.row.original)} / ${info.getValue()}` : "—"),
    }),
    spalten.accessor((a) => (a.zustaendige ?? []).map((z) => z.name).join(", "), {
      id: "zustaendige",
      header: "Zuständig",
      cell: (info) => (info.row.original.zustaendige?.length ? <ZustaendigeAvatare auftrag={info.row.original} /> : "—"),
    }),
  ];
}

/** Sortierbare Tabellen-Ansicht aller Auftraege -- gleiches Muster wie
 * VorgaengeTabelle.tsx. Zeilenklick oeffnet die Auftrag-Seite (siehe
 * OfficeAuftraegePage.tsx), noch keine serverseitigen Filter -- die Liste
 * ist bei der erwarteten Groessenordnung (deutlich weniger Auftraege als
 * Vorgaenge) bewusst ungefiltert. */
export function AuftraegeTabelle({
  auftraege,
  onZeileKlick,
  hervorgehoben,
  projektNamen,
}: {
  auftraege: Auftrag[];
  onZeileKlick: (auftrag: Auftrag) => void;
  /** Spalten-Ids, auf die gerade eine Filterbedingung wirkt. */
  hervorgehoben?: string[];
  /** Ersatz für projekt_name, solange der Server es nicht liefert. */
  projektNamen?: Map<string, string>;
}) {
  const SPALTEN = useMemo(() => baueSpalten(projektNamen), [projektNamen]);
  const [sorting, setSorting] = useState<SortingState>([]);

  const table = useReactTable({
    data: auftraege,
    columns: SPALTEN,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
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
              {row.getVisibleCells().map((cell) => (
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
