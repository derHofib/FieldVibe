// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PortalDokumentePage } from "./PortalDokumentePage";

const mocks = vi.hoisted(() => ({ liste: vi.fn(), url: vi.fn() }));
vi.mock("../../api/endpoints", () => ({
  kundenportalApi: { projektdateien: (...a: unknown[]) => mocks.liste(...a), projektdateiUrl: (...a: unknown[]) => mocks.url(...a) },
}));

const DATEI = { id: "d1", projekt_id: "p1", projektnummer: "P-0012", projekt_name: "Rheinallee 12", ordner: "Pläne", dateiname: "Grundriss.pdf", mime: "application/pdf", groesse: 2_500_000, stand: "C", created_at: "2026-11-05T10:00:00Z" };

beforeEach(() => {
  mocks.liste.mockReset().mockResolvedValue([DATEI]);
  mocks.url.mockReset().mockResolvedValue({ url: "https://s3.example/d1" });
});
afterEach(cleanup);

const rendern = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PortalDokumentePage />
    </QueryClientProvider>,
  );

describe("PortalDokumentePage", () => {
  it("zeigt Projektunterlagen je Projekt und öffnet über die presigned URL", async () => {
    const offen = vi.spyOn(window, "open").mockReturnValue(null);
    rendern();
    expect(await screen.findByText("Projektunterlagen")).toBeInTheDocument();
    expect(screen.getByText(/Rheinallee 12/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Grundriss\.pdf/ }));
    await waitFor(() => expect(offen).toHaveBeenCalledWith("https://s3.example/d1", "_blank", "noopener"));
    expect(mocks.url).toHaveBeenCalledWith("d1");
  });

  it("zeigt einen Leerzustand ohne Freigaben", async () => {
    mocks.liste.mockResolvedValue([]);
    rendern();
    expect(await screen.findByText("Noch keine Projektunterlagen freigegeben.")).toBeInTheDocument();
  });
});
