import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

import type { Projekt } from "../../../types";

export const PROJEKT = {
  id: "p1",
  name: "Modernisierung Wohnanlage Rheinallee 12",
  beschreibung: null,
  archiviert: false,
  vertrag_id: null,
  erstellt_von: "u1",
  created_at: "2026-11-02T00:00:00Z",
  updated_at: "2026-11-02T00:00:00Z",
  projektnummer: "P-0012",
  phase: "umsetzung",
  projektleiter_id: "u2",
  projektleiter_name: "Jens Krause",
  projektart: "Sanierung",
  start_am: "2026-11-02",
  ende_am: "2027-01-29",
  kunde_id: "k1",
  kunde_name: "Hausverwaltung Rheinblick GmbH",
  standort_bezeichnung: "Rheinallee 12, Köln",
} as Projekt;

function Ort() {
  const l = useLocation();
  return <p data-testid="ort">{l.pathname + l.search}</p>;
}

/** Rendert eine Komponente mit Query-Client und Router; `ort` zeigt die aktuelle URL für Navigationsprüfungen. */
export function rendernMitRouter(ui: ReactElement, pfad = "/") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[pfad]}>
        <Routes>
          <Route path="*" element={<>{ui}<Ort /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
