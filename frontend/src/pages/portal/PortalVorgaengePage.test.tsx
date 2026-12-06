// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/client";
import { kundenportalApi } from "../../api/endpoints";
import { PortalVorgaengePage } from "./PortalVorgaengePage";

vi.mock("../../api/endpoints", () => ({
  kundenportalApi: { auftraege: vi.fn(), vorgaenge: vi.fn() },
}));

afterEach(cleanup);

function rendere() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <PortalVorgaengePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PortalVorgaengePage (Ihre Aufträge)", () => {
  it("zeigt Aufträge mit Nummer, Status und nächstem Termin", async () => {
    vi.mocked(kundenportalApi.auftraege).mockResolvedValue([
      {
        id: "a1",
        auftragsnummer: "A-00051",
        titel: "Ladeinfrastruktur",
        status: "in_arbeit",
        naechster_termin: { start_at: "2026-12-04T08:00:00+01:00", einsatz_titel: "Inbetriebnahme" },
        einsaetze: [],
        dokumente: [],
      },
    ]);
    rendere();
    expect(await screen.findByText("Auftrag Nr. A-00051")).toBeInTheDocument();
    expect(screen.getAllByText("In Arbeit")).toHaveLength(2); // Pille und Schritt
    expect(screen.getByText(/Nächster Termin:.*Inbetriebnahme/)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/portal/auftraege/a1");
  });

  it("fällt bei 404 des neuen Endpunkts auf die Vorgänge-Ansicht zurück", async () => {
    vi.mocked(kundenportalApi.auftraege).mockRejectedValue(new ApiError(404, "Not Found"));
    vi.mocked(kundenportalApi.vorgaenge).mockResolvedValue([
      { id: "v1", vorgangsnummer: "V-1001", titel: "Heizung defekt", status: "neu" },
    ] as never);
    rendere();
    expect(await screen.findByText("Auftrag Nr. V-1001")).toBeInTheDocument();
    expect(screen.getByText("Heizung defekt")).toBeInTheDocument();
  });
});
