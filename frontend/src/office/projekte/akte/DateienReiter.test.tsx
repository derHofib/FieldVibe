// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DateienReiter } from "./DateienReiter";
import { PROJEKT, rendernMitRouter } from "./testHilfen";

const mocks = vi.hoisted(() => ({
  dateien: vi.fn(), aendern: vi.fn(), staende: vi.fn(), aus: vi.fn(), hochladen: vi.fn(), oeffnen: vi.fn(),
}));
vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektDateiOeffnen: (...a: unknown[]) => mocks.oeffnen(...a),
  projektAkteApi: {
    dateien: (...a: unknown[]) => mocks.dateien(...a),
    dateiAendern: (...a: unknown[]) => mocks.aendern(...a),
    dateiStaende: (...a: unknown[]) => mocks.staende(...a),
    dateienAusAuftraegen: (...a: unknown[]) => mocks.aus(...a),
    dateiHochladen: (...a: unknown[]) => mocks.hochladen(...a),
    ordnerAnlegen: vi.fn(),
    ordnerLoeschen: vi.fn(),
    dateiLoeschen: vi.fn(),
  },
}));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: () => true }) }));

const DATEI = {
  id: "d1", ordner: "Pläne", dateiname: "E-03 Tiefgarage.pdf", mime: "application/pdf", groesse: 2_500_000, stand: "C",
  auftrag_id: "a1", auftragsnummer: "A-0051", sichtbar_feld: true, sichtbar_portal: false, hochgeladen_von_name: "Jens Krause",
  created_at: "2026-12-04T10:00:00Z", aeltere_staende: 2,
};

beforeEach(() => {
  mocks.dateien.mockReset().mockResolvedValue({
    ordner: [{ pfad: "Pläne", anzahl: 1 }, { pfad: "Fotos", anzahl: 0 }],
    auftraege: [{ auftrag_id: "a1", auftragsnummer: "A-0051", titel: "Ladeinfrastruktur", anzahl: 3 }],
    dateien: [DATEI],
  });
  mocks.aendern.mockReset().mockResolvedValue(DATEI);
  mocks.staende.mockReset().mockResolvedValue([{ ...DATEI, id: "d0", stand: "B", dateiname: "E-03 alt.pdf" }]);
  mocks.aus.mockReset().mockResolvedValue([
    { art: "angebot", id: "an1", titel: "Angebot AN-0088", untertitel: null, datum: "2026-11-20T00:00:00Z", status: null, betrag_netto: null, vorgang_id: null, vorgangsnummer: null, link: "/angebote/an1", download_url: null, vorschau_url: null, auftragsnummer: "A-0051" },
  ]);
  mocks.hochladen.mockReset().mockResolvedValue(DATEI);
  mocks.oeffnen.mockReset();
});
afterEach(cleanup);

const rendern = () => rendernMitRouter(<DateienReiter projekt={PROJEKT} />);

describe("DateienReiter", () => {
  it("zeigt Ordnerbaum, Tabelle mit Stand/Bezug und filtert standardmäßig auf aktuelle Stände", async () => {
    rendern();
    const zeile = (await screen.findByText("E-03 Tiefgarage.pdf")).closest("tr")!;
    expect(within(zeile).getByText("C")).toBeInTheDocument();
    expect(within(zeile).getByText("A-0051")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Ordner" })).toHaveTextContent("Projektablage");
    expect(mocks.dateien).toHaveBeenCalledWith("p1", expect.objectContaining({ nur_aktuell: true }));
    fireEvent.click(screen.getByRole("button", { name: "Nur aktuelle Stände" }));
    await waitFor(() => expect(mocks.dateien).toHaveBeenCalledWith("p1", expect.objectContaining({ nur_aktuell: false })));
  });

  it("klappt ältere Stände auf", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /2 ältere/ }));
    expect(await screen.findByText("E-03 alt.pdf")).toBeInTheDocument();
  });

  it("schaltet Sichtbarkeit für Feld-App und Portal per Schalter", async () => {
    rendern();
    const portal = await screen.findByRole("switch", { name: /im Kundenportal sichtbar/ });
    expect(portal).toHaveAttribute("aria-checked", "false");
    fireEvent.click(portal);
    await waitFor(() => expect(mocks.aendern).toHaveBeenCalledWith("p1", "d1", { sichtbar_portal: true }));
    fireEvent.click(screen.getByRole("switch", { name: /in der Feld-App sichtbar/ }));
    await waitFor(() => expect(mocks.aendern).toHaveBeenCalledWith("p1", "d1", { sichtbar_feld: false }));
  });

  it("wählt einen Ordner und übergibt ihn an die Abfrage", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Pläne/ }));
    await waitFor(() => expect(mocks.dateien).toHaveBeenCalledWith("p1", expect.objectContaining({ ordner: "Pläne" })));
  });

  it("lädt per Ziehen in den gewählten Ordner hoch, in Pläne mit sichtbar_feld", async () => {
    const { container } = rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Pläne/ }));
    const datei = new File(["x"], "neu.pdf", { type: "application/pdf" });
    const zone = container.querySelector("div.min-w-0.rounded-\\[14px\\]")!;
    fireEvent.drop(zone, { dataTransfer: { files: [datei] } });
    await waitFor(() => expect(mocks.hochladen).toHaveBeenCalledWith("p1", { datei, ordner: "Pläne", sichtbar_feld: true }));
  });

  it("öffnet Vorschau über die presigned URL-Funktion", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "E-03 Tiefgarage.pdf" }));
    expect(mocks.oeffnen).toHaveBeenCalledWith("p1", "d1");
  });

  it("Aus den Aufträgen zeigt die Dokumente der Aufträge", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Alle Aufträge/ }));
    expect(await screen.findByText("Angebot AN-0088")).toBeInTheDocument();
    expect(screen.getByText("A-0051", { selector: "td" })).toBeInTheDocument();
  });
});
