// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AuftragAbrechnung, EinsatzAbrechnung } from "../../types";
import { RechnungAusAuftragDialog } from "./RechnungAusAuftragDialog";

const mocks = vi.hoisted(() => ({ abrechnung: vi.fn(), ausAuftrag: vi.fn() }));

vi.mock("../../api/endpoints", () => ({
  auftraegeApi: {
    get: () => Promise.resolve({ id: "a1", auftragsnummer: "A-0051", titel: "Ladeinfrastruktur", kunde_name: "Rheinblick", einsaetze: [] }),
    abrechnung: (...a: unknown[]) => mocks.abrechnung(...a),
  },
  rechnungenApi: { ausAuftrag: (...a: unknown[]) => mocks.ausAuftrag(...a) },
}));

const einsatz = (id: string, nr: string, fertig: boolean, netto: string, stundenOhneSatz = "0"): EinsatzAbrechnung => ({
  vorgang_id: id,
  vorgangsnummer: nr,
  titel: `Einsatz ${nr}`,
  status: fertig ? "abgeschlossen" : "in_arbeit",
  fertig,
  naechster_termin_start: null,
  stunden_ohne_satz: stundenOhneSatz,
  lohn_netto: "0",
  material_netto: netto,
  netto,
  posten: [{ quelle: "material", beschreibung: "Dübel", menge: "1", einheit: "Stk", einzelpreis: netto, netto, im_angebot: false, material_id: "m1" } as never],
});

const ABRECHNUNG = (extra: Partial<AuftragAbrechnung> = {}): AuftragAbrechnung => ({
  angebot_id: null,
  angebot_nummer: null,
  angebot_status: null,
  auftragswert_netto: null,
  abgerechnet_netto: "0",
  entwurf_netto: "0",
  bezahlt_netto: "0",
  offen_brutto: "0",
  noch_abzurechnen_netto: null,
  offene_posten_netto: "130",
  offene_stunden_ohne_satz: "2",
  belege: [],
  einsaetze: [einsatz("v1", "V-1", true, "100", "2"), einsatz("v2", "V-2", false, "30")],
  schluss_entwurf_id: null,
  ergebnis: null,
  ...extra,
});

function Ort() {
  return <p data-testid="ort">{useLocation().pathname}</p>;
}

function rendern() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/auftraege/a1"]}>
        <Routes>
          <Route path="/auftraege/a1" element={<RechnungAusAuftragDialog auftragId="a1" onClose={() => undefined} />} />
          <Route path="*" element={<Ort />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.abrechnung.mockReset().mockResolvedValue(ABRECHNUNG());
  mocks.ausAuftrag.mockReset().mockResolvedValue({ id: "r9" });
});
afterEach(cleanup);

describe("RechnungAusAuftragDialog", () => {
  it("wählt fertige Einsätze vor, legt den Entwurf an und öffnet ihn im Beleg-Editor", async () => {
    rendern();
    expect(await screen.findByLabelText("V-1 abrechnen")).toBeChecked();
    expect(screen.getByLabelText("V-2 abrechnen")).not.toBeChecked();
    fireEvent.change(screen.getByLabelText("Stundensatz in Euro"), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: /Entwurf erstellen/ }));
    await waitFor(() =>
      expect(mocks.ausAuftrag).toHaveBeenCalledWith(expect.objectContaining({ auftrag_id: "a1", rechnungsart: "rechnung", vorgang_ids: ["v1"], stundensatz: "60" })),
    );
    expect(await screen.findByTestId("ort")).toHaveTextContent("/rechnungen/r9");
  });

  it("Abschlag und Schluss brauchen ein angenommenes Angebot und bleiben sonst gesperrt", async () => {
    rendern();
    expect((await screen.findAllByText("Braucht ein angenommenes Angebot.")).length).toBe(2);
  });
});
