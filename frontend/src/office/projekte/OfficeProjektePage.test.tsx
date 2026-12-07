// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PROJEKT, rendernMitRouter } from "./akte/testHilfen";
import { OfficeProjektePage } from "./OfficeProjektePage";

const mocks = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("../../api/endpoints", () => ({ projekteApi: { list: (...a: unknown[]) => mocks.list(...a), create: vi.fn() } }));
vi.mock("../SeitenKopfSymbole", () => ({ SeitenKopfSymbole: () => null }));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: () => true }) }));

beforeEach(() => mocks.list.mockReset().mockResolvedValue([{ ...PROJEKT, anzahl_auftraege: 6, anzahl_vorgaenge: 18, anzahl_offen: 10 }]));
afterEach(cleanup);

describe("OfficeProjektePage", () => {
  it("zeigt Projektnummer, Phase und Projektleitung; Klick öffnet die Akte per Nummer", async () => {
    rendernMitRouter(<OfficeProjektePage />, "/projekte");
    const zeile = (await screen.findByText(PROJEKT.name)).closest("tr")!;
    expect(zeile).toHaveTextContent("P-0012");
    expect(zeile).toHaveTextContent("Umsetzung");
    expect(zeile).toHaveTextContent("Jens Krause");
    fireEvent.click(screen.getByText(PROJEKT.name));
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/P-0012");
  });

  it("leitet alte Deep-Links ?projekt=<id>&tab=zeitplan auf die Akte um", async () => {
    rendernMitRouter(<OfficeProjektePage />, "/projekte?projekt=abc&tab=zeitplan");
    await screen.findByText(PROJEKT.name);
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/abc/zeitplan");
  });
});
