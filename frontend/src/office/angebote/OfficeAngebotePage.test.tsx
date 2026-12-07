// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Angebot } from "../../types";
import { angebotListenParameter, angebotZeilenAktion } from "./angebotListe";
import { OfficeAngebotePage } from "./OfficeAngebotePage";

const mocks = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("../SeitenKopfSymbole", () => ({ SeitenKopfSymbole: () => null }));
vi.mock("../../api/endpoints", () => ({
  angeboteApi: {
    list: (...a: unknown[]) => mocks.list(...a),
    kennzahlen: () =>
      Promise.resolve({
        entwuerfe: { anzahl: 2, netto: "1000" },
        versendet: { anzahl: 4, netto: "20000" },
        ohne_antwort: { anzahl: 1, netto: "5000" },
        angenommen: { anzahl: 7, netto: "80000" },
      }),
    create: vi.fn(),
  },
  kundenApi: { list: () => Promise.resolve([{ id: "k1", name: "Café Sonnenschein", kundennummer: "K-1", ansprechpartner: [] }]) },
  gespeicherteFilterApi: { list: () => Promise.resolve([]) },
}));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: () => true }) }));

const angebot = (id: string, nr: string, extra: Partial<Angebot> = {}): Angebot =>
  ({
    id,
    angebotsnummer: nr,
    kunde_id: "k1",
    vorgang_id: null,
    auftrag_id: null,
    status: "versendet",
    versendet_am: null,
    created_at: "2026-11-01T00:00:00Z",
    gesamt_netto: "1000.00",
    gesamt_brutto: "1190.00",
    ist_abgelaufen: false,
    positionen: [],
    ...extra,
  }) as Angebot;

function Ort() {
  const l = useLocation();
  return <p data-testid="ort">{l.pathname + l.search}</p>;
}

function rendern(pfad = "/angebote") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[pfad]}>
        <Routes>
          <Route
            path="/angebote"
            element={
              <>
                <OfficeAngebotePage />
                <Ort />
              </>
            }
          />
          <Route path="*" element={<Ort />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.list.mockReset().mockResolvedValue([
    angebot("an1", "AN-1", { status: "entwurf" }),
    angebot("an2", "AN-2"),
    angebot("an3", "AN-3", { status: "angenommen", auftrag_id: "a7" }),
  ]);
});
afterEach(cleanup);

describe("angebotListe", () => {
  it("Kachel gewinnt über den Status der Filterleiste", () => {
    expect(angebotListenParameter({ kachel: "ohne_antwort", status: ["entwurf"], q: " AN " })).toEqual({ ohne_antwort: "true", q: "AN" });
    expect(angebotListenParameter({ kachel: null, status: ["entwurf", "versendet"], kundeId: "k1" })).toEqual({ status: "entwurf,versendet", kunde_id: "k1" });
    expect(angebotListenParameter({ kachel: "angenommen", status: [] })).toEqual({ status: "angenommen" });
  });

  it("Zeilenaktion je Status", () => {
    expect(angebotZeilenAktion({ status: "entwurf", auftrag_id: null })).toBe("bearbeiten");
    expect(angebotZeilenAktion({ status: "versendet", auftrag_id: null })).toBe("nachfassen");
    expect(angebotZeilenAktion({ status: "angenommen", auftrag_id: "a1" })).toBe("auftrag");
    expect(angebotZeilenAktion({ status: "angenommen", auftrag_id: null })).toBeNull();
    expect(angebotZeilenAktion({ status: "abgelehnt", auftrag_id: null })).toBeNull();
  });
});

describe("OfficeAngebotePage", () => {
  it("lädt seitenweise, Kacheln filtern über den Server", async () => {
    rendern();
    expect(await screen.findByText("AN-2")).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledWith({ limit: "50", offset: "0" });
    const kacheln = within(screen.getByRole("group", { name: "Kennzahlen" }));
    fireEvent.click(await kacheln.findByRole("button", { name: /Seit 5 Tagen ohne Antwort.*1/ }));
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith({ ohne_antwort: "true", limit: "50", offset: "0" }));
    expect(screen.getByTestId("ort")).toHaveTextContent("kachel=ohne_antwort");
  });

  it("Zeilenaktionen: Weiter bearbeiten, Nachfassen, Auftrag öffnen", async () => {
    rendern();
    await screen.findByText("AN-2");
    const zeile = (t: string) => screen.getByText(t).closest("tr")!;
    expect(within(zeile("AN-1")).getByRole("button", { name: "Weiter bearbeiten" })).toBeInTheDocument();
    expect(within(zeile("AN-2")).getByRole("button", { name: "Nachfassen" })).toBeInTheDocument();
    fireEvent.click(within(zeile("AN-3")).getByRole("button", { name: "Auftrag öffnen" }));
    expect(await screen.findByTestId("ort")).toHaveTextContent("/auftraege/a7");
  });
});
