// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VorgangWeiche } from "./VorgangWeiche";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../api/endpoints", () => ({ vorgaengeApi: { get: (...a: unknown[]) => mocks.get(...a) } }));
vi.mock("../pages/feld/VorgangDetailPage", () => ({ VorgangDetailPage: ({ id }: { id: string }) => <p>Vorgang-Seite {id}</p> }));

function Ort() {
  const l = useLocation();
  return <p data-testid="ort">{l.pathname}</p>;
}

function rendern(pfad: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[pfad]}>
        <Routes>
          <Route path="/vorgaenge/:id" element={<VorgangWeiche />} />
          <Route path="/vorgaenge/:id/vollbild" element={<VorgangWeiche />} />
          <Route path="*" element={<Ort />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => mocks.get.mockReset());
afterEach(cleanup);

describe("VorgangWeiche", () => {
  it("/vorgaenge/:id führt über auftrag_id zum Einsatz im Auftrag", async () => {
    mocks.get.mockResolvedValue({ id: "v2", auftrag_id: "a1", auftrag_einsaetze_gesamt: 3 });
    rendern("/vorgaenge/v2");
    expect(await screen.findByTestId("ort")).toHaveTextContent("/auftraege/a1/einsaetze/v2");
  });

  it("/vollbild führt ebenfalls dorthin", async () => {
    mocks.get.mockResolvedValue({ id: "v2", auftrag_id: "a1", auftrag_einsaetze_gesamt: 3 });
    rendern("/vorgaenge/v2/vollbild");
    expect(await screen.findByTestId("ort")).toHaveTextContent("/auftraege/a1/einsaetze/v2");
  });

  it("Ein-Einsatz-Auftrag (z. B. frisch angelegt) landet auf der Auftragsseite", async () => {
    mocks.get.mockResolvedValue({ id: "v1", auftrag_id: "a9", auftrag_einsaetze_gesamt: 1 });
    rendern("/vorgaenge/v1");
    expect(await screen.findByTestId("ort")).toHaveTextContent(/^\/auftraege\/a9$/);
  });

  it("Einsatz ohne sichtbaren Auftrag bleibt als eigene Seite erreichbar", async () => {
    mocks.get.mockResolvedValue({ id: "v5", auftrag_id: null });
    rendern("/vorgaenge/v5");
    expect(await screen.findByText("Vorgang-Seite v5")).toBeInTheDocument();
  });
});
