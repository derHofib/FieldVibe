import {
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
} from "@tanstack/react-table";

// Nur Sortierung genutzt. Alle vier Vergleichsfunktionen, die v8 bei sortFn "auto"
// je nach Werttyp wählte, sind registriert, damit die Sortierreihenfolge gleich bleibt.
export const tabellenFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    datetime: sortFn_datetime,
    text: sortFn_text,
    basic: sortFn_basic,
  },
});
