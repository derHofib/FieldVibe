// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { auftraegeApi } from "../../../api/endpoints";
import type { AuftragDetail, EinsatzKurz } from "../../../types";
import { AuftragDetailPage } from "./AuftragDetailPage";

vi.mock("../../../api/endpoints", () => ({
  auftraegeApi: { get: vi.fn(), dokumente: vi.fn(async () => []) },
  vorgaengeApi: { update: vi.fn() },
}));
vi.mock("../../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "ich", role: "techniker" }, hatRecht: () => true }),
}));
vi.mock("../../../offline/outbox", () => ({ queueStatusChange: vi.fn() }));

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(auftraegeApi.get).mockReset();
  vi.mocked(auftraegeApi.dokumente).mockResolvedValue([]);
});

const einsatz = (extra: Partial<EinsatzKurz>): EinsatzKurz => ({
  id: "e1",
  vorgangsnummer: "V-1011",
  titel: "Wallbox installieren",
  status: "in_arbeit",
  einsatz_position: 2,
  zugewiesener_user_id: "ich",
  zugewiesener_name: "Ali",
  partner_name: null,
  faelligkeit_am: null,
  prioritaet: 3,
  leistungstyp: "installation",
  naechster_termin_start: null,
  zeit_minuten: 0,
  laeuft: false,
  nur_kurz: false,
  ...extra,
});

const auftrag = (einsaetze: EinsatzKurz[], extra: Partial<AuftragDetail> = {}): AuftragDetail =>
  ({
    id: "a1",
    auftragsnummer: "A-00051",
    titel: "Ladeinfrastruktur Tiefgarage",
    status: "in_arbeit",
    kunde_name: "Hausverwaltung Rheinblick",
    vorgaenge_gesamt: einsaetze.length,
    einsaetze,
    summen: {},
    ...extra,
  }) as AuftragDetail;

function rendere() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/auftraege/a1"]}>
        <Routes>
          <Route path="/auftraege/:id" element={<AuftragDetailPage />} />
          <Route path="/vorgaenge/:id" element={<div>Einsatz-Detailseite</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AuftragDetailPage (Feld)", () => {
  it("zeigt 'Dein Einsatz · 2 von 4', alle Einsätze und die Hauptaktion", async () => {
    vi.mocked(auftraegeApi.get).mockResolvedValue(
      auftrag([
        einsatz({ id: "e0", einsatz_position: 1, titel: "Besichtigung", status: "abgeschlossen", zugewiesener_user_id: "kollege", zugewiesener_name: "Jens" }),
        einsatz({}),
        einsatz({ id: "e3", einsatz_position: 3, titel: "Inbetriebnahme", status: "geplant", zugewiesener_user_id: null, zugewiesener_name: null }),
        einsatz({ id: "e4", einsatz_position: 4, titel: "Abnahme", status: "neu", zugewiesener_user_id: null, zugewiesener_name: null }),
      ]),
    );
    rendere();
    expect(await screen.findByText("Dein Einsatz · 2 von 4")).toBeInTheDocument();
    expect(screen.getByText("Besichtigung")).toBeInTheDocument();
    expect(screen.getByText("Inbetriebnahme")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Einsatz fertig melden" })).toBeInTheDocument();
  });

  it("leitet einen Auftrag mit einem Einsatz direkt auf den Einsatz weiter", async () => {
    vi.mocked(auftraegeApi.get).mockResolvedValue(auftrag([einsatz({ einsatz_position: 1 })]));
    rendere();
    expect(await screen.findByText("Einsatz-Detailseite")).toBeInTheDocument();
  });

  it("zeigt nur_kurz-Einsätze ohne Details und nicht antippbar; ohne eigenen Einsatz lesend", async () => {
    vi.mocked(auftraegeApi.get).mockResolvedValue(
      auftrag([
        einsatz({ id: "k1", titel: "Fremder Einsatz", zugewiesener_user_id: "kollege", zugewiesener_name: "Kollege", nur_kurz: true }),
        einsatz({ id: "k2", titel: "Zweiter Einsatz", einsatz_position: 3, zugewiesener_user_id: "kollege", zugewiesener_name: "Kollege" }),
      ]),
    );
    rendere();
    expect(await screen.findByText("Fremder Einsatz")).toBeInTheDocument();
    expect(screen.queryByText("Dein Einsatz", { exact: false })).toBeNull();
    expect(screen.getByText(/keinen offenen Einsatz/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Einsatz fertig melden" })).toBeNull();
    expect(screen.getByText("Fremder Einsatz").closest("button")).toBeNull();
    expect(screen.getByText("Zweiter Einsatz").closest("button")).not.toBeNull();
    await waitFor(() => expect(auftraegeApi.dokumente).toHaveBeenCalled());
  });
});
