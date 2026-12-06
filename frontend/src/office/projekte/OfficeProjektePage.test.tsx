// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PROJEKT, rendernMitRouter } from "./akte/testHilfen";
import { OfficeProjektePage } from "./OfficeProjektePage";

const rechte = vi.hoisted(() => ({ liste: new Set<string>() }));
const mocks = vi.hoisted(() => ({ list: vi.fn(), kennzahlen: vi.fn(), uebersicht: vi.fn() }));
vi.mock("../../api/endpoints", () => ({
  projekteApi: { list: (...a: unknown[]) => mocks.list(...a), create: vi.fn() },
  zeitplanApi: { get: () => Promise.resolve({ elemente: [] }) },
  kundenApi: { list: () => Promise.resolve([]) },
  usersApi: { auswahl: () => Promise.resolve([]) },
  projektVorlagenApi: { list: () => Promise.resolve([]) },
}));
vi.mock("../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../api/projektAkte")>()),
  projektAkteApi: {
    kennzahlen: (...a: unknown[]) => mocks.kennzahlen(...a),
    uebersicht: (...a: unknown[]) => mocks.uebersicht(...a),
    auftraege: () => Promise.resolve({ auftraege: [], summen: {} }),
    dateien: () => Promise.resolve({ ordner: [], auftraege: [], dateien: [] }),
    aktivitaet: () => Promise.resolve([]),
    budget: () => new Promise(() => undefined),
  },
}));
vi.mock("../SeitenKopfSymbole", () => ({ SeitenKopfSymbole: () => null }));
vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "u2" }, hatRecht: (b: string, a: string) => rechte.liste.has(`${b}.${a}`) }),
}));

const ZWEITES = { ...PROJEKT, id: "p2", projektnummer: "P-0014", name: "Neubau Bürogebäude", phase: "planung", projektleiter_id: "u9", projektleiter_name: "Petra Weber" };
const BD = { gesamt: 0, behinderungen: 0, etiketten: 0, meilensteine_ueberfaellig: 0, angebote_offen: 0, budget_ueberschritten: 0 };
const UEBERSICHT = {
  auftraege: { gesamt: 6, fertig: 1 },
  einsaetze: { gesamt: 18, erledigt: 8 },
  budget: null,
  naechster_meilenstein: null,
  aufgaben: { offen: 9, ueberfaellig: 2, boards: 3 },
  meilensteine: [],
  team: [],
  braucht_dich: [{ art: "behinderung", titel: "Behinderung: Kernbohrungen", untertitel: null, farbe: "fehlt", link: null }],
};

beforeEach(() => {
  rechte.liste = new Set(["projekte.sehen", "projekte.erstellen", "projekte.bearbeiten"]);
  mocks.list.mockReset().mockResolvedValue([
    { ...PROJEKT, anzahl_auftraege: 6, anzahl_vorgaenge: 18, anzahl_offen: 10 },
    { ...ZWEITES, anzahl_auftraege: 0, anzahl_vorgaenge: 0, anzahl_offen: 0 },
  ]);
  // Wie der Server: Budget nur mit Recht projekte.budget_sehen.
  mocks.kennzahlen.mockReset().mockImplementation(() =>
    Promise.resolve([
      {
        projekt_id: "p1",
        naechster_meilenstein: null,
        braucht_dich: { ...BD, gesamt: 3, behinderungen: 3 },
        budget: rechte.liste.has("projekte.budget_sehen")
          ? { kosten_ist: "31900.00", kosten_plan: "52400.00", auftragswert: "276900.00", abgerechnet: "118400.00", ueber_plan: false }
          : null,
      },
      { projekt_id: "p2", naechster_meilenstein: null, braucht_dich: BD, budget: null },
    ]),
  );
  mocks.uebersicht.mockReset().mockResolvedValue(UEBERSICHT);
});
afterEach(cleanup);

describe("OfficeProjektePage", () => {
  it("zeigt Kacheln und Zeilen; ohne Budgetrecht keine Geld-Kacheln und keine Kostenspalte", async () => {
    rendernMitRouter(<OfficeProjektePage />, "/projekte");
    const zeile = (await screen.findByText(PROJEKT.name)).closest("tr")!;
    expect(zeile).toHaveTextContent("P-0012");
    expect(zeile).toHaveTextContent("Umsetzung");
    expect(zeile).toHaveTextContent("44 %");
    const laufend = screen.getByRole("button", { name: /Laufende Projekte/ });
    expect(laufend).toHaveTextContent("2");
    expect(laufend).toHaveTextContent("1 in Planung · 0 in Abnahme");
    expect(await screen.findByRole("button", { name: /Braucht dich/ })).toHaveTextContent("3 Behinderungen · 0 Meilensteine überfällig");
    expect(screen.queryByText("Auftragswert laufend")).toBeNull();
    expect(screen.queryByText("Kosten / Plan")).toBeNull();
  });

  it("mit Budgetrecht: Auftragswert laufend und Über Plan", async () => {
    rechte.liste.add("projekte.budget_sehen");
    rendernMitRouter(<OfficeProjektePage />, "/projekte");
    expect(await screen.findByText("276.900 €")).toBeInTheDocument();
    expect(screen.getByText("davon 118.400 € abgerechnet")).toBeInTheDocument();
    expect(screen.getByText("Kosten / Plan")).toBeInTheDocument();
  });

  it("Kachel Braucht dich filtert die Liste und steht in der URL", async () => {
    rendernMitRouter(<OfficeProjektePage />, "/projekte");
    await screen.findByText(ZWEITES.name);
    await waitFor(() => expect(mocks.kennzahlen).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("button", { name: /Braucht dich/ }));
    expect(screen.getByTestId("ort")).toHaveTextContent("kachel=braucht_dich");
    expect(screen.queryByText(ZWEITES.name)).toBeNull();
    expect(screen.getByText(PROJEKT.name)).toBeInTheDocument();
  });

  it("Klick öffnet die Schnellansicht mit Reitern, Blättern und Reiter in der URL; Doppelklick öffnet die Akte", async () => {
    rendernMitRouter(<OfficeProjektePage />, "/projekte");
    fireEvent.click(await screen.findByText(PROJEKT.name));
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte?projekt=P-0012");
    const panel = await screen.findByRole("dialog", { name: "P-0012" });
    expect(within(panel).getByText("1 von 2")).toBeInTheDocument();
    expect(await within(panel).findByText("Behinderung: Kernbohrungen")).toBeInTheDocument();
    const reiter = within(panel).getByRole("tablist", { name: "Projekt kompakt" });
    expect(within(reiter).queryByRole("tab", { name: "Budget" })).toBeNull();
    fireEvent.click(within(reiter).getByRole("tab", { name: "Plan" }));
    expect(screen.getByTestId("ort")).toHaveTextContent("reiter=plan");

    // Blättern behält den Reiter
    fireEvent.keyDown(document, { key: "ArrowDown" });
    expect(screen.getByTestId("ort")).toHaveTextContent("projekt=P-0014");
    expect(screen.getByTestId("ort")).toHaveTextContent("reiter=plan");

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Projekt öffnen" }));
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/P-0014");
  });

  it("Doppelklick öffnet die Akte", async () => {
    rendernMitRouter(<OfficeProjektePage />, "/projekte");
    fireEvent.doubleClick(await screen.findByText(PROJEKT.name));
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/P-0012");
  });

  it("Budget-Reiter in der URL ohne Recht fällt auf Überblick zurück", async () => {
    rendernMitRouter(<OfficeProjektePage />, "/projekte?projekt=P-0012&reiter=budget");
    const panel = await screen.findByRole("dialog", { name: "P-0012" });
    expect(within(panel).getByRole("tab", { name: "Überblick" })).toHaveAttribute("aria-selected", "true");
  });

  it("leitet alte Deep-Links ?projekt=<id>&tab=zeitplan auf den Reiter Plan der Akte um", async () => {
    rendernMitRouter(<OfficeProjektePage />, "/projekte?projekt=abc&tab=zeitplan");
    await waitFor(() => expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/abc/plan"));
  });
});
