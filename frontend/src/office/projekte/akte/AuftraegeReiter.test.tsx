// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuftraegeReiter } from "./AuftraegeReiter";
import { PROJEKT, rendernMitRouter } from "./testHilfen";

const mocks = vi.hoisted(() => ({ auftraege: vi.fn(), zuordenbar: vi.fn(), zuordnen: vi.fn() }));
vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektAkteApi: {
    auftraege: (...a: unknown[]) => mocks.auftraege(...a),
    zuordenbareAuftraege: (...a: unknown[]) => mocks.zuordenbar(...a),
    auftraegeZuordnen: (...a: unknown[]) => mocks.zuordnen(...a),
  },
}));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: () => true }) }));

const ANTWORT = {
  auftraege: [
    {
      id: "a1", auftragsnummer: "A-0051", titel: "Ladeinfrastruktur", status: "in_arbeit", einsaetze_gesamt: 4, einsaetze_erledigt: 1,
      auftragswert: "9840.00", abgerechnet: "4920.00", zeit_minuten: 135, naechster_termin: { start_at: "2026-12-10T08:00:00Z", einsatz_titel: "Wallboxen montieren" }, ist_nachtrag: false,
      einsaetze: [{ id: "v1", vorgangsnummer: "V-1011", titel: "Wallboxen montieren", status: "in_arbeit", zugewiesener_name: "Ali Yildiz", naechster_termin_start: "2026-12-10T08:00:00Z", zeit_minuten: 60 }],
    },
    {
      id: "a2", auftragsnummer: "A-0058", titel: "Nachtrag Kellerleitung", status: "angebot", einsaetze_gesamt: 1, einsaetze_erledigt: 0,
      auftragswert: "6200.00", abgerechnet: null, zeit_minuten: 0, naechster_termin: null, ist_nachtrag: true, einsaetze: [],
    },
  ],
  summen: { zeit_minuten: 135, auftragswert: "16040.00", abgerechnet: "4920.00", einsaetze_gesamt: 5, einsaetze_erledigt: 1 },
};

beforeEach(() => {
  mocks.auftraege.mockReset().mockResolvedValue(ANTWORT);
  mocks.zuordenbar.mockReset().mockResolvedValue([
    { id: "z1", auftragsnummer: "A-0070", titel: "Gleicher Kunde", status: "offen", kunde_id: "k1", kunde_name: "Hausverwaltung" },
    { id: "z2", auftragsnummer: "A-0071", titel: "Anderer Kunde", status: "offen", kunde_id: "k9", kunde_name: "Andere" },
  ]);
  mocks.zuordnen.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

const rendern = () => rendernMitRouter(<AuftraegeReiter projekt={PROJEKT} />);

describe("AuftraegeReiter", () => {
  it("Liste: Summenzeile und Aufklappen der Einsätze", async () => {
    rendern();
    const summe = (await screen.findByText("Projekt gesamt")).closest("tr")!;
    expect(within(summe).getByText("1 / 5")).toBeInTheDocument();
    expect(within(summe).getByText("16.040,00 €")).toBeInTheDocument();
    expect(screen.queryByText("Wallboxen montieren")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Einsätze von A-0051 aufklappen/ }));
    expect(screen.getByText("Wallboxen montieren")).toBeInTheDocument();
    expect(screen.getByText("Nachtrag")).toBeInTheDocument();
  });

  it("Kanban gruppiert nach Auftragsstatus", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "Kanban" }));
    expect(within(screen.getByRole("region", { name: "In Arbeit" })).getByText("Ladeinfrastruktur")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Angebot" })).getByText("Nachtrag Kellerleitung")).toBeInTheDocument();
  });

  it("Zeitachse zeigt Balken für Aufträge mit Termin und 'kein Termin' sonst", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "Zeitachse" }));
    expect(screen.getByRole("img", { name: /Ladeinfrastruktur: 10\.12\. bis 10\.12\./ })).toBeInTheDocument();
    expect(screen.getByText("kein Termin")).toBeInTheDocument();
  });

  it("Auftrag zuordnen: gleicher Kunde zuerst, sendet die gewählten IDs", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "Auftrag zuordnen" }));
    expect(await screen.findByText("Gleicher Kunde", { selector: "h3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /A-0070/ }));
    fireEvent.click(screen.getByRole("button", { name: "1 zuordnen" }));
    await waitFor(() => expect(mocks.zuordnen).toHaveBeenCalledWith("p1", ["z1"]));
  });

  it("+ Auftrag führt zum Anlegen mit Projekt", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "Auftrag" }));
    expect(screen.getByTestId("ort")).toHaveTextContent("/neu?projekt_id=p1");
  });
});
