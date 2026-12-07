// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BoardsReiter } from "./BoardsReiter";
import { PROJEKT, rendernMitRouter } from "./testHilfen";

const mocks = vi.hoisted(() => ({ boards: vi.fn(), anlegen: vi.fn(), whiteboard: vi.fn() }));
vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektAkteApi: {
    boards: (...a: unknown[]) => mocks.boards(...a),
    boardAnlegen: (...a: unknown[]) => mocks.anlegen(...a),
    whiteboardAnlegen: (...a: unknown[]) => mocks.whiteboard(...a),
  },
}));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: () => true }) }));
vi.mock("./KanbanBoard", () => ({ KanbanBoard: ({ board }: { board: { name: string } }) => <p>Kanban {board.name}</p> }));
vi.mock("../../boards/BoardEditor", () => ({ BoardEditor: (p: { boardId: string; projektId: string; eingebettet: boolean }) => <p>{`Whiteboard ${p.boardId} projekt=${p.projektId} eingebettet=${p.eingebettet}`}</p> }));

beforeEach(() => {
  mocks.boards.mockReset().mockResolvedValue({
    kanban: [{ id: "b1", name: "Gewerke-Koordination", reihenfolge: 0, etiketten: [], karten_anzahl: 14 }, { id: "b2", name: "Mängel", reihenfolge: 1, etiketten: [], karten_anzahl: 6 }],
    whiteboards: [{ id: "w1", name: "Trassen Haus 3", board_typ: "frei", updated_at: "2026-12-01T00:00:00Z" }],
  });
  mocks.anlegen.mockReset().mockResolvedValue({ id: "b3", name: "Einkauf" });
  mocks.whiteboard.mockReset().mockResolvedValue({ id: "w2", name: "Skizze" });
});
afterEach(cleanup);

const rendern = () => rendernMitRouter(<BoardsReiter projekt={PROJEKT} />);

describe("BoardsReiter", () => {
  it("listet Kanban und Whiteboards, wählt das erste Kanban und wechselt per Klick (URL ?board=)", async () => {
    rendern();
    expect(await screen.findByText("Kanban Gewerke-Koordination")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Gewerke-Koordination/ })).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("button", { name: /Trassen Haus 3/ }));
    expect(await screen.findByText("Whiteboard w1 projekt=p1 eingebettet=true")).toBeInTheDocument();
    expect(screen.getByTestId("ort")).toHaveTextContent("?board=w1");
  });

  it("Board anlegen: Kanban mit Vorlagenwahl", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Board anlegen/ }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Einkauf" } });
    fireEvent.click(screen.getByRole("radio", { name: /Einkauf und Bestellung/ }));
    fireEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await waitFor(() => expect(mocks.anlegen).toHaveBeenCalledWith("p1", { name: "Einkauf", vorlage: "einkauf" }));
  });

  it("Board anlegen: Whiteboard mit Typ", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Board anlegen/ }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Skizze" } });
    fireEvent.change(screen.getByLabelText("Art"), { target: { value: "bauplanung" } });
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await waitFor(() => expect(mocks.whiteboard).toHaveBeenCalledWith("p1", { name: "Skizze", board_typ: "bauplanung" }));
  });
});
