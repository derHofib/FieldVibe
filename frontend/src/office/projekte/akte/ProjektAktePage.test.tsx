// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PROJEKT } from "./testHilfen";
import { ProjektAktePage } from "./ProjektAktePage";

const rechte = vi.hoisted(() => ({ liste: new Set<string>() }));
const mocks = vi.hoisted(() => ({
  byNummer: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  uebersicht: vi.fn(),
  auftraege: vi.fn(),
  aktivitaet: vi.fn(),
}));

vi.mock("../../../api/endpoints", () => ({
  projekteApi: { get: (...a: unknown[]) => mocks.get(...a), update: (...a: unknown[]) => mocks.update(...a) },
  usersApi: { auswahl: () => Promise.resolve([]) },
  partnerApi: { list: () => Promise.resolve([]) },
  materialBedarfeApi: { list: () => Promise.resolve([]) },
}));
vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektAkteApi: {
    byNummer: (...a: unknown[]) => mocks.byNummer(...a),
    uebersicht: (...a: unknown[]) => mocks.uebersicht(...a),
    auftraege: (...a: unknown[]) => mocks.auftraege(...a),
    plan: () => Promise.resolve({ wochen: [], auslastung: [], nicht_eingeplant: [], hinweise: [] }),
    aktivitaet: (...a: unknown[]) => mocks.aktivitaet(...a),
    bautagebuch: () => Promise.resolve(new Array(18).fill(0)),
    dateien: () => Promise.resolve({ ordner: [], auftraege: [], dateien: new Array(86).fill(0) }),
    dateiHochladen: vi.fn(),
  },
}));
vi.mock("../../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: (b: string, a: string) => rechte.liste.has(`${b}.${a}`) }),
}));
vi.mock("../zeitplan/ZeitplanTab", () => ({ ZeitplanTab: ({ projektId }: { projektId: string }) => <p>Zeitplan {projektId}</p> }));
vi.mock("./ProjektWeiteres", () => ({ ProjektWeiteres: () => <p>Weitere Angaben</p> }));
vi.mock("./ProjektBearbeitenPanel", () => ({ ProjektBearbeitenPanel: () => <p>Bearbeiten-Panel</p> }));
vi.mock("./BoardsReiter", () => ({ BoardsReiter: () => <p>Boards-Inhalt</p> }));
vi.mock("./DateienReiter", () => ({ DateienReiter: () => <p>Dateien-Inhalt</p> }));
vi.mock("./BudgetReiter", () => ({ BudgetReiter: () => <p>Budget-Inhalt</p> }));
vi.mock("./BautagebuchReiter", () => ({ BautagebuchReiter: () => <p>Tagebuch-Inhalt</p> }));
vi.mock("./AuftraegeReiter", () => ({ AuftraegeReiter: () => <p>Aufträge-Inhalt</p> }));

const UEBERSICHT = {
  auftraege: { gesamt: 6, fertig: 1 },
  einsaetze: { gesamt: 18, erledigt: 8 },
  budget: { kosten_ist: "31900.00", kosten_plan: "52400.00", prozent: 61 },
  naechster_meilenstein: { id: "m1", titel: "Abnahme Tiefgarage", datum: "2026-12-18", tage_bis: 13 },
  aufgaben: { offen: 9, ueberfaellig: 2, boards: 3 },
  meilensteine: [{ id: "m1", titel: "Hauptverteilung in Betrieb", datum: "2026-11-20", status: "erreicht" }],
  team: [{ id: null, art: "user", user_id: "u2", name: "Jens Krause", rolle: "Projektleitung", ist_projektleitung: true, stunden_woche: 12 }],
  braucht_dich: [{ art: "behinderung", titel: "Behinderung: Kernbohrung TG", untertitel: "Statik-Freigabe fehlt", farbe: "fehlt", link: "/projekte/P-0012/bautagebuch" }],
};

function Ort() {
  return <p data-testid="ort">{useLocation().pathname}</p>;
}
function rendern(pfad: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[pfad]}>
        <Routes>
          <Route path="/projekte/:nummerOderId" element={<><ProjektAktePage /><Ort /></>} />
          <Route path="/projekte/:nummerOderId/:reiter" element={<><ProjektAktePage /><Ort /></>} />
          <Route path="*" element={<Ort />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  rechte.liste = new Set(["projekte.sehen", "projekte.bearbeiten", "vorgaenge.erstellen"]);
  mocks.byNummer.mockReset().mockResolvedValue(PROJEKT);
  mocks.get.mockReset().mockResolvedValue(PROJEKT);
  mocks.update.mockReset().mockResolvedValue(PROJEKT);
  mocks.uebersicht.mockReset().mockResolvedValue(UEBERSICHT);
  mocks.auftraege.mockReset().mockResolvedValue({ auftraege: [], summen: { zeit_minuten: 0, auftragswert: "0.00", abgerechnet: "0.00", einsaetze_gesamt: 0, einsaetze_erledigt: 0 } });
  mocks.aktivitaet.mockReset().mockResolvedValue([]);
});
afterEach(cleanup);

describe("ProjektAktePage", () => {
  it("löst die Projektnummer über by-nummer auf und zeigt Kopf mit Phase, Projektart und Projektleitung", async () => {
    rendern("/projekte/P-0012");
    expect(await screen.findByRole("heading", { level: 1, name: PROJEKT.name })).toBeInTheDocument();
    expect(mocks.byNummer).toHaveBeenCalledWith("P-0012");
    expect(screen.getAllByText("Umsetzung").length).toBeGreaterThan(0);
    expect(screen.getByText("Sanierung")).toBeInTheDocument();
    expect(screen.getByText(/Projektleitung Jens Krause/)).toBeInTheDocument();
    expect(screen.getByText(/02\.11\.2026 – 29\.01\.2027/)).toBeInTheDocument();
  });

  it("akzeptiert auch die UUID in der URL", async () => {
    rendern("/projekte/0b5f6c0e-1111-4222-8333-444455556666");
    await screen.findByRole("heading", { level: 1 });
    expect(mocks.get).toHaveBeenCalledWith("0b5f6c0e-1111-4222-8333-444455556666");
    expect(mocks.byNummer).not.toHaveBeenCalled();
  });

  it("zeigt Reiter mit Zählern, Budget nur mit Recht budget_sehen", async () => {
    rendern("/projekte/P-0012");
    const leiste = await screen.findByRole("tablist", { name: "Projekt" });
    await waitFor(() => expect(within(leiste).getByRole("tab", { name: /Dateien/ })).toHaveTextContent("86"));
    expect(within(leiste).getByRole("tab", { name: /Aufträge/ })).toHaveTextContent("6");
    expect(within(leiste).getByRole("tab", { name: /Bautagebuch/ })).toHaveTextContent("18");
    expect(within(leiste).queryByRole("tab", { name: /Budget/ })).toBeNull();
    cleanup();
    rechte.liste.add("projekte.budget_sehen");
    rendern("/projekte/P-0012");
    expect(await screen.findByRole("tab", { name: "Budget" })).toBeInTheDocument();
  });

  it("wechselt per Reiterklick die URL und den Inhalt", async () => {
    rendern("/projekte/P-0012");
    fireEvent.click(await screen.findByRole("tab", { name: /Boards/ }));
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/P-0012/boards");
    expect(screen.getByText("Boards-Inhalt")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Boards/ })).toHaveAttribute("aria-selected", "true");
  });

  it("Reiter Plan steht an zweiter Stelle; der alte Link /zeitplan leitet auf /plan um", async () => {
    rendern("/projekte/p1/zeitplan");
    expect(await screen.findByText("Zeitplan p1")).toBeInTheDocument();
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/p1/plan");
    const reiter = within(screen.getByRole("tablist", { name: "Projekt" })).getAllByRole("tab");
    expect(reiter[1]).toHaveTextContent("Plan");
    expect(reiter[1]).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("tab", { name: "Zeitplan" })).toBeNull();
  });

  it("Budget-Reiter in der URL ohne Recht fällt auf Übersicht zurück", async () => {
    rendern("/projekte/P-0012/budget");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText("Budget-Inhalt")).toBeNull();
    expect(screen.getByRole("tab", { name: "Übersicht" })).toHaveAttribute("aria-selected", "true");
  });

  it("setzt die Phase per Klick auf einen Schritt (Recht projekte.bearbeiten)", async () => {
    rendern("/projekte/P-0012");
    const liste = await screen.findByRole("list", { name: "Projektphase" });
    fireEvent.click(within(liste).getByRole("button", { name: /Abnahme/ }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith("p1", { phase: "abnahme" }));
  });

  it("ohne Bearbeiten-Recht sind die Phasen-Schritte keine Knöpfe", async () => {
    rechte.liste = new Set(["projekte.sehen"]);
    rendern("/projekte/P-0012");
    const liste = await screen.findByRole("list", { name: "Projektphase" });
    expect(within(liste).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Weitere Aktionen" })).toBeNull();
  });

  it("+ Auftrag öffnet den Anlege-Dialog mit vorbelegtem Projekt", async () => {
    rendern("/projekte/P-0012");
    fireEvent.click(await screen.findByRole("button", { name: "Auftrag" }));
    expect(screen.getByTestId("ort")).toHaveTextContent("/neu");
  });

  it("Übersicht: Kacheln, Braucht dich und Team", async () => {
    rendern("/projekte/P-0012");
    expect(await screen.findByText("von 6 fertig")).toBeInTheDocument();
    expect(screen.getByText("8 von 18 Einsätzen erledigt")).toBeInTheDocument();
    expect(screen.getByText("Behinderung: Kernbohrung TG")).toBeInTheDocument();
    expect(screen.getByText(/2 überfällig/)).toBeInTheDocument();
    expect(screen.getByText("12 Std. diese Woche")).toBeInTheDocument();
    expect(screen.getByText("von 52.400,00 € Plan (61 %)")).toBeInTheDocument();
  });

  it("Übersicht ohne Budget (kein Recht) zeigt keine Budget-Kachel", async () => {
    mocks.uebersicht.mockResolvedValue({ ...UEBERSICHT, budget: null });
    rendern("/projekte/P-0012");
    await screen.findByText("von 6 fertig");
    expect(screen.queryByText("Kosten")).toBeNull();
  });
});
