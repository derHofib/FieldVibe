// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SearchPage } from "./SearchPage";

vi.mock("../../api/endpoints", () => ({
  searchApi: {
    search: vi.fn(async () => ({
      treffer: [
        { kategorie: "kunde", id: "k1", titel: "Müller GmbH", subtitel: null, nummer: "K-1" },
        { kategorie: "projekt", id: "p1", titel: "Müller Projekt", subtitel: null },
        { kategorie: "telefonat", id: "t1", titel: "Anruf Müller", subtitel: null },
        { kategorie: "rechnung", id: "r1", titel: "R-1", subtitel: null, status: "versendet", kunde_name: "Müller" },
      ],
      anzahl: { kunde: 1, projekt: 1, telefonat: 1, rechnung: 1 },
    })),
  },
  tagsApi: { list: vi.fn(async () => []) },
}));
vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "u1", role: "mandant_admin", deaktivierte_module: [] }, hatRecht: () => true }),
}));

function Ort() {
  return <output data-testid="ort">{useLocation().pathname}</output>;
}

afterEach(cleanup);

describe("Feld-SearchPage", () => {
  it("gruppiert Treffer, lässt in der Feld-App nicht erreichbare Kategorien weg und navigiert", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SearchPage />
          <Ort />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "müller" } });
    expect(await screen.findByText("Kunden · 1")).toBeInTheDocument();
    expect(screen.getByText("Rechnungen · 1")).toBeInTheDocument();
    expect(screen.queryByText("Anruf Müller")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Telefonate/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("R-1"));
    expect(screen.getByTestId("ort")).toHaveTextContent("/rechnungen/r1");
  });

  it("Projekte sind in der Feld-App erreichbar und führen auf die Projektseite", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SearchPage />
          <Ort />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "müller" } });
    expect(await screen.findByText("Projekte · 1")).toBeInTheDocument();
    // Der Suchbegriff ist im Treffer hervorgehoben, der Text daher auf mehrere Elemente verteilt.
    fireEvent.click(screen.getByRole("button", { name: /Müller Projekt/ }));
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/p1");
  });
});
