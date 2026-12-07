// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { kundenApi, rechnungenApi } from "../../api/endpoints";
import type { Rechnung, RechnungPosition, RechnungPruefung } from "../../types";
import { BelegEditorSeite } from "./BelegEditorSeite";

vi.mock("../../api/endpoints", () => ({
  rechnungenApi: {
    get: vi.fn(),
    updatePosition: vi.fn(),
    addPosition: vi.fn(),
    positionenNeuOrdnen: vi.fn(),
    pruefung: vi.fn(),
    positionssuche: vi.fn(),
    abrechenbareVorgaenge: vi.fn(),
    abrechenbareVorgaengeImAuftrag: vi.fn(),
  },
  kundenApi: { get: vi.fn() },
  angeboteApi: { get: vi.fn() },
  auftraegeApi: { get: vi.fn() },
}));
vi.mock("../../components/EmailSection", () => ({ EmailSection: () => <div>E-Mail-Verlauf</div> }));
vi.mock("../../components/rechnung/VorgangHinzufuegen", () => ({ VorgangHinzufuegen: () => null }));
vi.mock("../../components/suche/zuletztGeoeffnet", () => ({ useZuletztGeoeffnetMerken: () => undefined }));
vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { role: "mandant_admin" }, hatRecht: () => true }),
}));

function pos(teil: Partial<RechnungPosition> = {}): RechnungPosition {
  return {
    id: "p1",
    position: 1,
    beschreibung: "Leitung verlegen",
    menge: "10.00",
    einheit: "m",
    einzelpreis: "10.00",
    gesamt: "100.00",
    quelle: null,
    abschlag_rechnung_id: null,
    steuer_kategorie: "S",
    steuer_satz: "19.00",
    zeilentyp: "position",
    ebene: 1,
    ordnungszahl: "1",
    zwischensumme: null,
    ...teil,
  } as RechnungPosition;
}

function rechnung(teil: Partial<Rechnung> = {}): Rechnung {
  return {
    id: "r1",
    kunde_id: "k1",
    vorgang_id: null,
    auftrag_id: null,
    rechnungsnummer: "RE-2026-0001",
    status: "entwurf",
    mwst_satz: "19.00",
    betrag_netto: "100.00",
    betrag_steuer: "19.00",
    betrag_brutto: "119.00",
    bezahlter_betrag: "0.00",
    offener_betrag: "119.00",
    mahnstufe: 0,
    ist_storno: false,
    ist_ueberfaellig: false,
    storniert_rechnung_id: null,
    leistungsdatum: "2026-12-01",
    faellig_am: "2026-12-20",
    created_at: "2026-12-06T10:00:00Z",
    positionen: [pos()],
    zahlungen: [],
    vorgaenge: [],
    steuergruppen: [],
    xml_object_key: null,
    ...teil,
  } as Rechnung;
}

const PRUEFUNG: RechnungPruefung = {
  bereit: true,
  punkte: [{ schluessel: "positionen", titel: "Positionen", ok: true, pflicht: true, meldungen: [] }],
  sonstige: [],
  e_rechnung_profil: null,
};

function zeige(r: Rechnung) {
  vi.mocked(rechnungenApi.get).mockResolvedValue(r);
  vi.mocked(rechnungenApi.pruefung).mockResolvedValue(PRUEFUNG);
  vi.mocked(rechnungenApi.positionssuche).mockResolvedValue([]);
  vi.mocked(rechnungenApi.abrechenbareVorgaenge).mockResolvedValue([]);
  vi.mocked(rechnungenApi.abrechenbareVorgaengeImAuftrag).mockResolvedValue([]);
  vi.mocked(kundenApi.get).mockResolvedValue({
    id: "k1",
    name: "Muster GmbH",
    adresse: { strasse: "Hauptstr. 1", plz: "12345", ort: "Musterstadt" },
    ansprechpartner: [],
  } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/rechnungen/r1"]}>
        <Routes>
          <Route path="/rechnungen/:id" element={<BelegEditorSeite art="rechnung" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("BelegEditorSeite (Rechnung)", () => {
  it("speichert eine geänderte Bezeichnung sofort und nimmt sie mit Rückgängig zurück", async () => {
    zeige(rechnung());
    vi.mocked(rechnungenApi.updatePosition).mockImplementation(async (_id, _pid, body) =>
      rechnung({ positionen: [pos({ beschreibung: (body as { beschreibung: string }).beschreibung })] }),
    );

    const feld = await screen.findByLabelText("Bezeichnung Position 1");
    fireEvent.focus(feld);
    fireEvent.change(feld, { target: { value: "Leitung NYM verlegen" } });
    fireEvent.keyDown(feld, { key: "Enter" });

    await waitFor(() =>
      expect(rechnungenApi.updatePosition).toHaveBeenCalledWith("r1", "p1", { beschreibung: "Leitung NYM verlegen" }),
    );
    expect(await screen.findByText(/Gespeichert \d\d:\d\d/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Rückgängig/ }));
    await waitFor(() =>
      expect(rechnungenApi.updatePosition).toHaveBeenLastCalledWith("r1", "p1", { beschreibung: "Leitung verlegen" }),
    );
  });

  it("legt freien Text aus der neuen Zeile als Position an", async () => {
    zeige(rechnung());
    vi.mocked(rechnungenApi.addPosition).mockResolvedValue(
      rechnung({ positionen: [pos(), pos({ id: "p2", beschreibung: "Anfahrt", ordnungszahl: "2" })] }),
    );

    const eingabe = await screen.findByLabelText("Position hinzufügen");
    fireEvent.change(eingabe, { target: { value: "Anfahrt" } });
    fireEvent.keyDown(eingabe, { key: "Enter" });

    await waitFor(() => expect(rechnungenApi.addPosition).toHaveBeenCalled());
    expect(vi.mocked(rechnungenApi.addPosition).mock.calls[0][1]).toMatchObject({
      beschreibung: "Anfahrt",
      menge: "1",
      einheit: "Stk",
    });
    // Ohne Abzugszeilen bleibt die neue Zeile am Ende, ein Umsortieren ist unnötig.
    expect(rechnungenApi.positionenNeuOrdnen).not.toHaveBeenCalled();
  });

  it("zeigt eine versendete Rechnung schreibgeschützt ohne „Prüfen und senden“", async () => {
    zeige(rechnung({ status: "versendet", versendet_am: "2026-12-06T10:00:00Z" }));

    expect(await screen.findByText("Leitung verlegen")).toBeInTheDocument();
    expect(screen.queryByLabelText("Bezeichnung Position 1")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Position hinzufügen")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prüfen und senden" })).not.toBeInTheDocument();
    expect(screen.getByText("E-Mail-Verlauf")).toBeInTheDocument();
    expect(rechnungenApi.pruefung).not.toHaveBeenCalled();
  });

  it("bietet „Prüfen und senden“ im Entwurf an", async () => {
    zeige(rechnung());
    expect(await screen.findByRole("button", { name: "Prüfen und senden" })).toBeEnabled();
    await waitFor(() => expect(rechnungenApi.pruefung).toHaveBeenCalledWith("r1"));
  });
});
