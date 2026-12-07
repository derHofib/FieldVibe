// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { rendernMitRouter } from "./akte/testHilfen";
import { NeuesProjektPanel } from "./NeuesProjektPanel";

const rechte = vi.hoisted(() => ({ liste: new Set<string>() }));
const mocks = vi.hoisted(() => ({ create: vi.fn(), vorlage: vi.fn() }));
vi.mock("../../api/endpoints", () => ({
  projekteApi: { create: (...a: unknown[]) => mocks.create(...a) },
  kundenApi: { list: () => Promise.resolve([{ id: "k1", name: "Hausverwaltung Rheinblick", kundennummer: "K-1" }]) },
  usersApi: { auswahl: () => Promise.resolve([{ id: "u2", name: "Jens Krause" }]) },
  projektVorlagenApi: {
    list: () =>
      Promise.resolve([
        { id: "v1", name: "Sanierung Wohnanlage", beschreibung: null, anzahl_elemente: 3, dauer_tage: 77, anzahl_phasen: 2, anzahl_schritte: 0, anzahl_meilensteine: 1, boards: ["Gewerke-Koordination"], ordner: ["Pläne"] },
      ]),
    get: (...a: unknown[]) => mocks.vorlage(...a),
  },
}));
vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: (b: string, a: string) => rechte.liste.has(`${b}.${a}`) }),
}));

beforeEach(() => {
  rechte.liste = new Set(["projekte.erstellen", "kunden.sehen", "vorgaenge.erstellen"]);
  mocks.create.mockReset().mockResolvedValue({ id: "neu", projektnummer: "P-0020" });
  mocks.vorlage.mockReset().mockResolvedValue({
    id: "v1", name: "Sanierung Wohnanlage", beschreibung: null, anzahl_elemente: 3, dauer_tage: 77, abhaengigkeiten: [],
    elemente: [
      { ref: "p1", typ: "phase", titel: "Planung", phase_ref: null, offset_tage: 0, dauer_tage: 14, reihenfolge: 0 },
      { ref: "p2", typ: "phase", titel: "Abnahme", phase_ref: null, offset_tage: 70, dauer_tage: 7, reihenfolge: 1 },
    ],
  });
});
afterEach(cleanup);

async function kundeWaehlen() {
  fireEvent.focus(screen.getByLabelText(/Kunde/));
  fireEvent.click(await screen.findByRole("button", { name: "Hausverwaltung Rheinblick" }));
}

describe("NeuesProjektPanel", () => {
  it("Pflicht sind Name und Kunde; sendet Vorlage, Zeitraum, Leitung und ersten Auftrag", async () => {
    const angelegt = vi.fn();
    rendernMitRouter(<NeuesProjektPanel onClose={() => undefined} onAngelegt={angelegt} />);
    const anlegen = screen.getByRole("button", { name: "Projekt anlegen" });
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Sanierung Am Hang" } });
    expect(anlegen).toBeDisabled();
    await kundeWaehlen();
    expect(anlegen).toBeEnabled();

    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "2027-01-11" } });
    fireEvent.change(screen.getByLabelText("Ende (geplant)"), { target: { value: "2027-03-26" } });
    fireEvent.click(await screen.findByRole("radio", { name: /Sanierung Wohnanlage/ }));
    expect(screen.getByText(/2 Phasen, 1 Meilenstein · Board „Gewerke-Koordination“ · Ordner Pläne/)).toBeInTheDocument();
    expect(await screen.findByText("Zeitplan aus der Vorlage")).toBeInTheDocument();
    expect(screen.getByText("Abnahme")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("über das geplante Ende hinaus");
    expect(screen.getByRole("checkbox", { name: /Ersten Auftrag gleich mit anlegen/ })).toBeChecked();

    fireEvent.click(anlegen);
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith({
        name: "Sanierung Am Hang",
        kunde_id: "k1",
        projektleiter_id: null,
        start_am: "2027-01-11",
        ende_am: "2027-03-26",
        vorlage_id: "v1",
        erster_auftrag: true,
      }),
    );
    await waitFor(() => expect(angelegt).toHaveBeenCalledWith({ id: "neu", projektnummer: "P-0020" }));
  });

  it("Leeres Projekt ist vorgewählt; ohne Recht auf Aufträge keine Option für den ersten Auftrag", async () => {
    rechte.liste.delete("vorgaenge.erstellen");
    rendernMitRouter(<NeuesProjektPanel onClose={() => undefined} onAngelegt={() => undefined} />);
    expect(screen.getByRole("radio", { name: /Leeres Projekt/ })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Ersten Auftrag/ })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "X" } });
    await kundeWaehlen();
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "2027-02-01" } });
    fireEvent.change(screen.getByLabelText("Ende (geplant)"), { target: { value: "2027-01-01" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Das Ende liegt vor dem Start.");
    expect(screen.getByRole("button", { name: "Projekt anlegen" })).toBeDisabled();
  });
});
