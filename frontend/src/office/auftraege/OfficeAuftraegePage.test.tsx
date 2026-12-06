// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Auftrag, AuftragDetail } from "../../types";
import { OfficeAuftraegePage } from "./OfficeAuftraegePage";

const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }));

vi.mock("../SeitenKopfSymbole", () => ({ SeitenKopfSymbole: () => null }));
vi.mock("../../api/endpoints", () => ({
  auftraegeApi: {
    list: (...a: unknown[]) => mocks.list(...a),
    get: (...a: unknown[]) => mocks.get(...a),
    verlauf: () => Promise.resolve([]),
    dokumente: () => Promise.resolve([]),
    anlagen: () => Promise.resolve([]),
    abrechnung: () => new Promise(() => undefined),
  },
  vorOrtApi: {
    listeFuerZiel: () =>
      Promise.resolve([
        {
          zuordnung_id: "z1",
          kontakt: { id: "c1", name: "Horst Brandt", rolle: "hausmeister", telefon: "0171 555 01 77", email: null, einheit: null, hinweis: "Zufahrt über Hofseite", anonymisiert_am: null },
          ist_hauptkontakt: true,
          herkunft: "auftrag",
          herkunft_id: "a1",
          herkunft_titel: "",
        },
      ]),
  },
  projekteApi: { list: () => Promise.resolve([]) },
  kundenApi: { list: () => Promise.resolve([]) },
  gespeicherteFilterApi: { list: () => Promise.resolve([]) },
}));
vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "u-ich" }, hatRecht: () => true }),
}));

const auftrag = (id: string, nr: string, extra: Partial<Auftrag> = {}): Auftrag =>
  ({
    id,
    auftragsnummer: nr,
    titel: `Titel ${nr}`,
    status: "in_arbeit",
    kunde_id: "k1",
    kunde_name: "Hausverwaltung Rheinblick",
    projekt_id: null,
    created_at: "2026-11-01T00:00:00Z",
    vorgaenge_gesamt: 4,
    einsaetze_gesamt: 4,
    einsaetze_erledigt: 1,
    faelligkeit_am: null,
    zustaendige: [{ user_id: "u-ich", name: "Ali Yildiz" }],
    laeuft: null,
    naechster_termin: { start_at: "2099-12-04T08:00:00Z", ende_at: null, vorgang_id: "v1", einsatz_titel: "Inbetriebnahme", user_name: "Ali Yildiz" },
    ...extra,
  }) as Auftrag;

const DETAIL = {
  ...auftrag("a1", "A-00051"),
  einsaetze: [],
  summen: { zeit_minuten: 715, positionen_netto: null, angebot_netto: null, abgerechnet_netto: "0", offene_maengel: 0, anlagen: 0, dokumente: 0, verlauf: 0 },
} as unknown as AuftragDetail;

function Ort() {
  const l = useLocation();
  return <p data-testid="ort">{l.pathname}</p>;
}

function rendern() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/auftraege"]}>
        <Routes>
          <Route path="/auftraege" element={<OfficeAuftraegePage />} />
          <Route path="*" element={<Ort />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  mocks.list.mockReset();
  mocks.get.mockReset();
  mocks.get.mockResolvedValue(DETAIL);
  mocks.list.mockResolvedValue([
    auftrag("a1", "A-00051"),
    auftrag("a2", "A-00052", { titel: "Ohne Termin", naechster_termin: null, kunde_name: "Müller GmbH" }),
  ]);
});
afterEach(cleanup);

describe("OfficeAuftraegePage", () => {
  it("zeigt Kopf mit Zähler, Ansichten und Schnellfilter", async () => {
    rendern();
    await screen.findByText("Titel A-00051");
    expect(screen.getByRole("heading", { name: /Aufträge/ })).toHaveTextContent("2 offen");
    for (const ansicht of ["Feed", "Kanban", "Raster", "Liste"]) expect(screen.getByRole("button", { name: ansicht })).toBeInTheDocument();
    const filter = within(screen.getByRole("group", { name: "Schnellfilter" }));
    for (const name of ["Alle offenen", "Meine", "Überfällig", "Ohne Einsatzplanung", "Abrechenbar"]) {
      expect(filter.getByRole("button", { name: new RegExp(name) })).toBeInTheDocument();
    }
  });

  it("Feed: Zeile mit Nummer, Kunde, Statuspille und Einsatz-Fortschritt, rechts die Schnellansicht", async () => {
    rendern();
    expect(await screen.findByText("Titel A-00051")).toBeInTheDocument();
    expect(screen.getAllByText("1 / 4 Einsätze").length).toBe(2);
    expect(screen.getByText(/A-00051 · Hausverwaltung Rheinblick/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Auftrag öffnen" })).toBeInTheDocument();
    expect(screen.getByText("1 von 2")).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith("a1");
    const reiter = within(await screen.findByRole("tablist", { name: "Auftrag kompakt" }));
    expect(reiter.getAllByRole("tab").map((t) => /^[A-Za-zÜü]+/.exec(t.textContent ?? "")?.[0])).toEqual([
      "Überblick", "Arbeit", "Abrechnung", "Dokumente", "Verlauf",
    ]);
    expect(await screen.findByRole("link", { name: "Horst Brandt anrufen" })).toHaveAttribute("href", "tel:01715550177");
    expect(screen.getByText("Zufahrt über Hofseite")).toBeInTheDocument();
    for (const name of [/Einsatz$/, /Kommentar/]) expect(screen.getAllByRole("button", { name }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Nächster Auftrag" }));
    expect(await screen.findByText("2 von 2")).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith("a2");
  });

  it("Ohne Einsatzplanung blendet Aufträge mit nächstem Termin aus", async () => {
    rendern();
    await screen.findByText("Titel A-00051");
    fireEvent.click(within(screen.getByRole("group", { name: "Schnellfilter" })).getByRole("button", { name: /Ohne Einsatzplanung/ }));
    await waitFor(() => expect(screen.queryByText("Titel A-00051")).not.toBeInTheDocument());
    expect(screen.getByText("Ohne Termin")).toBeInTheDocument();
  });

  it("Alle offenen fragt nur offene Aufträge ab, Abrechenbar den Status abgeschlossen", async () => {
    rendern();
    await screen.findByText("Titel A-00051");
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ nur_offen: true }));
    fireEvent.click(within(screen.getByRole("group", { name: "Schnellfilter" })).getByRole("button", { name: /Abrechenbar/ }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ status: "abgeschlossen" })));
  });

  it("Neuer Auftrag führt in das Anlegen-Panel", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Neuer Auftrag/ }));
    expect(await screen.findByTestId("ort")).toHaveTextContent("/neu");
  });

  it("Liste: Zeilenklick öffnet die Schnellansicht, Pfeiltasten blättern, Öffnen führt zur Auftragsseite", async () => {
    rendern();
    await screen.findByText("Titel A-00051");
    fireEvent.click(screen.getByRole("button", { name: "Liste" }));
    fireEvent.click(await screen.findByText("Titel A-00051"));
    const panel = within(await screen.findByRole("dialog", { name: "A-00051" }));
    expect(panel.getByText("1 von 2")).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(await screen.findByRole("dialog", { name: "A-00052" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Auftrag öffnen" }));
    expect(await screen.findByTestId("ort")).toHaveTextContent("/auftraege/a2");
  });

  it("Kanban: Spalten je Auftragsstatus", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "Kanban" }));
    for (const spalte of ["Angebot", "Beauftragt", "In Arbeit", "Fertig", "Abgerechnet"]) {
      expect(await screen.findByRole("region", { name: spalte })).toBeInTheDocument();
    }
    expect(within(screen.getByRole("region", { name: "In Arbeit" })).getByText("Titel A-00051")).toBeInTheDocument();
  });
});
