// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanBoardKurz } from "../../../api/projektAkte";
import type { ProjektAufgabe } from "../../../types";
import { KanbanBoard } from "./KanbanBoard";
import { PROJEKT, rendernMitRouter } from "./testHilfen";

const mocks = vi.hoisted(() => ({ spalten: vi.fn(), karten: vi.fn(), auftraege: vi.fn(), verschieben: vi.fn() }));
vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektAkteApi: {
    spalten: (...a: unknown[]) => mocks.spalten(...a),
    karten: (...a: unknown[]) => mocks.karten(...a),
    auftraege: (...a: unknown[]) => mocks.auftraege(...a),
    kartenVerschieben: (...a: unknown[]) => mocks.verschieben(...a),
    spalteAnlegen: vi.fn(),
  },
}));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: () => true }) }));
vi.mock("../ProjektAufgabeDetailPanel", () => ({
  ProjektAufgabeDetailPanel: (p: { aufgabe: { titel: string } | null; boardId: string; vorbelegteSpalteId?: string }) => (
    <p data-testid="panel">{`${p.aufgabe?.titel ?? "neu"} board=${p.boardId} spalte=${p.vorbelegteSpalteId ?? ""}`}</p>
  ),
}));

const BOARD: KanbanBoardKurz = {
  id: "b1",
  name: "Gewerke-Koordination",
  reihenfolge: 0,
  karten_anzahl: 3,
  etiketten: [{ id: "e1", name: "Behinderung", farbe: "fehlt" }],
};
const karte = (id: string, titel: string, spalte: string, position: number, extra: Partial<ProjektAufgabe> = {}) =>
  ({
    id, titel, spalte_id: spalte, position, projekt_id: "p1", board_id: "b1", eltern_aufgabe_id: null, checkliste: [], etiketten: [],
    zugewiesen_an: null, faelligkeit_am: null, erledigt_am: null, auftrag_id: null, created_at: `2026-11-0${position + 1}T00:00:00Z`,
    ...extra,
  }) as unknown as ProjektAufgabe;

beforeEach(() => {
  mocks.spalten.mockReset().mockResolvedValue([
    { id: "s1", projekt_id: "p1", board_id: "b1", name: "Offen", reihenfolge: 0 },
    { id: "s2", projekt_id: "p1", board_id: "b1", name: "Erledigt", reihenfolge: 1 },
  ]);
  mocks.karten.mockReset().mockResolvedValue([
    karte("k2", "Zweite Karte", "s1", 1, { zugewiesen_an: "u1", zugewiesener_name: "Ali Yildiz" }),
    karte("k1", "Erste Karte", "s1", 0, { etiketten: ["e1"], faelligkeit_am: "2020-01-01", auftrag_id: "a1" }),
    karte("k3", "Fertige Karte", "s2", 0),
  ]);
  mocks.auftraege.mockReset().mockResolvedValue({ auftraege: [{ id: "a1", auftragsnummer: "A-0051", titel: "Ladeinfrastruktur" }], summen: {} });
  mocks.verschieben.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

const rendern = () => rendernMitRouter(<KanbanBoard projekt={PROJEKT} board={BOARD} darfBearbeiten onVerwalten={() => undefined} />);

describe("KanbanBoard", () => {
  it("sortiert Karten je Spalte nach position und zeigt Etikett, Auftragsnummer und Überfälligkeit", async () => {
    rendern();
    const offen = await screen.findByRole("region", { name: "Offen" });
    const titel = within(offen).getAllByText(/Karte/).map((n) => n.textContent);
    expect(titel).toEqual(["Erste Karte", "Zweite Karte"]);
    expect(within(offen).getByText("Behinderung")).toBeInTheDocument();
    expect(within(offen).getByText("A-0051")).toBeInTheDocument();
    expect(within(offen).getByText(/überfällig/)).toBeInTheDocument();
    expect(screen.getByText("Kanban · 3 Karten")).toBeInTheDocument();
  });

  it("Filter Meine zeigt nur eigene Karten und die Anzahl je Spalte als x/y", async () => {
    rendern();
    await screen.findByText("Erste Karte");
    fireEvent.click(screen.getByRole("button", { name: "Meine" }));
    expect(screen.queryByText("Erste Karte")).toBeNull();
    expect(screen.getByText("Zweite Karte")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });

  it("Filter Überfällig und Etikett", async () => {
    rendern();
    await screen.findByText("Erste Karte");
    fireEvent.click(screen.getByRole("button", { name: /Überfällig/ }));
    expect(screen.queryByText("Zweite Karte")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Überfällig/ }));
    fireEvent.change(screen.getByLabelText("Nach Etikett filtern"), { target: { value: "e1" } });
    expect(screen.queryByText("Zweite Karte")).toBeNull();
    expect(screen.getByText("Erste Karte")).toBeInTheDocument();
  });

  it("öffnet das Kartenpanel mit Board und Spalte und lädt Karten nach Board", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Karte in „Erledigt“ anlegen/ }));
    expect(screen.getByTestId("panel")).toHaveTextContent("neu board=b1 spalte=s2");
    expect(mocks.karten).toHaveBeenCalledWith("p1", "b1");
  });

  it("öffnet eine vorhandene Karte im Detailpanel", async () => {
    rendern();
    fireEvent.click(await screen.findByText("Fertige Karte"));
    await waitFor(() => expect(screen.getByTestId("panel")).toHaveTextContent("Fertige Karte board=b1"));
  });
});
