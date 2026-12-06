// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const anlagen = vi.hoisted(() => vi.fn());
vi.mock("../../api/endpoints", () => ({ auftraegeApi: { anlagen } }));

import { AuftragAnlagenKarte } from "./AuftragAnlagenKarte";

afterEach(cleanup);

function rendern() {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuftragAnlagenKarte auftragId="au1" />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("AuftragAnlagenKarte", () => {
  it("listet Anlagen mit Link und Einsatz-Verknüpfungen", async () => {
    anlagen.mockResolvedValue([
      {
        id: "a1", bezeichnung: "Wallbox 1", anlagentyp: "Ladestation", hersteller: "ABL", modell: "eMH1", seriennummer: "SN1",
        vorgaenge: [{ id: "v1", vorgangsnummer: "V-1011", titel: "Wallboxen" }],
      },
    ]);
    rendern();
    expect(await screen.findByRole("link", { name: "Wallbox 1" })).toHaveAttribute("href", "/anlagen/a1");
    expect(screen.getByRole("link", { name: /V-1011/ })).toHaveAttribute("href", "/auftraege/au1/einsaetze/v1");
    expect(screen.getByText(/ABL · eMH1/)).toBeInTheDocument();
  });

  it("zeigt den Leerzustand", async () => {
    anlagen.mockResolvedValue([]);
    rendern();
    expect(await screen.findByText("Noch keine Anlagen. Anlagen werden im Einsatz angelegt.")).toBeInTheDocument();
  });
});
