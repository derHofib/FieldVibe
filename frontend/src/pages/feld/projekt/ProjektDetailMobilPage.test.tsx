// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../api/client";
import { ProjektDetailMobilPage } from "./ProjektDetailMobilPage";

const mocks = vi.hoisted(() => ({
  byNummer: vi.fn(),
  auftraege: vi.fn(),
  dateien: vi.fn(),
  dateiUrl: vi.fn(),
  boards: vi.fn(),
  spalten: vi.fn(),
  bautagebuch: vi.fn(),
  heuteNotiz: vi.fn(),
  aufgabenListe: vi.fn(),
  aufgabeUpdate: vi.fn(),
  queueNotiz: vi.fn(),
  blob: vi.fn(),
  projektGet: vi.fn(),
  recht: true,
}));

vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektAkteApi: {
    byNummer: (...a: unknown[]) => mocks.byNummer(...a),
    auftraege: (...a: unknown[]) => mocks.auftraege(...a),
    dateien: (...a: unknown[]) => mocks.dateien(...a),
    dateiUrl: (...a: unknown[]) => mocks.dateiUrl(...a),
    boards: (...a: unknown[]) => mocks.boards(...a),
    spalten: (...a: unknown[]) => mocks.spalten(...a),
    bautagebuch: (...a: unknown[]) => mocks.bautagebuch(...a),
    heuteNotiz: (...a: unknown[]) => mocks.heuteNotiz(...a),
  },
}));
vi.mock("../../../api/endpoints", () => ({
  projekteApi: { get: (...a: unknown[]) => mocks.projektGet(...a) },
  projektAufgabenApi: { list: (...a: unknown[]) => mocks.aufgabenListe(...a), update: (...a: unknown[]) => mocks.aufgabeUpdate(...a) },
}));
vi.mock("../../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "ich", role: "custom" }, hatRecht: () => mocks.recht }),
}));
vi.mock("../../../offline/outbox", () => ({
  queueBautagebuchFoto: vi.fn(),
  queueBautagebuchNotiz: (...a: unknown[]) => mocks.queueNotiz(...a),
  queueBehinderung: vi.fn(),
  getProjektOutboxItems: vi.fn(async () => []),
  discardOutboxItem: vi.fn(),
}));
vi.mock("../../../offline/projektDateien", () => ({
  getCachedProjektDateien: vi.fn(async () => [{ id: "d1", projekt_id: "p1", meta: {}, daten: new ArrayBuffer(3) }]),
  projektDateienAbgleichen: vi.fn(async () => undefined),
  projektDateienLaden: vi.fn(async () => undefined),
  projektDateiBlob: (...a: unknown[]) => mocks.blob(...a),
}));

const jetzt = Date.now();
const vorTagen = (n: number) => new Date(jetzt - n * 86_400_000).toISOString();

const PROJEKT = { id: "p1", projektnummer: "P-0012", name: "Modernisierung Wohnanlage Rheinallee 12", phase: "umsetzung", kunde_name: "Hausverwaltung Rheinblick", projektleiter_name: "Jens Krause" };
const DATEI = (id: string, name: string, tage: number, stand: string | null) => ({ id, ordner: "Pläne", dateiname: `${name}.pdf`, mime: "application/pdf", groesse: 1000, stand, sichtbar_feld: true, sichtbar_portal: false, created_at: vorTagen(tage), auftrag_id: null, auftragsnummer: null, hochgeladen_von_name: null, aeltere_staende: 0 });

function Ort() {
  const l = useLocation();
  return <p data-testid="ort">{l.pathname}</p>;
}

const rendern = (pfad = "/projekte/P-0012") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[pfad]}>
        <Routes>
          <Route path="/projekte/:nummerOderId" element={<><ProjektDetailMobilPage /><Ort /></>} />
          <Route path="/projekte/:nummerOderId/:reiter" element={<><ProjektDetailMobilPage /><Ort /></>} />
          <Route path="*" element={<Ort />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  mocks.recht = true;
  mocks.byNummer.mockReset().mockResolvedValue(PROJEKT);
  const heuteMittag = new Date();
  heuteMittag.setHours(12, 0, 0, 0);
  mocks.auftraege.mockReset().mockResolvedValue({
    auftraege: [{
      id: "a1", auftragsnummer: "A-0051", titel: "Ladeinfrastruktur", einsaetze_gesamt: 4,
      einsaetze: [
        { id: "v2", vorgangsnummer: "V-2", titel: "Wallboxen Tiefgarage installieren", status: "in_arbeit", einsatz_position: 2, zugewiesener_user_id: "ich", naechster_termin_start: heuteMittag.toISOString(), laeuft: false, nur_kurz: false },
        { id: "v3", vorgangsnummer: "V-3", titel: "Fremder Einsatz", status: "in_arbeit", einsatz_position: 3, zugewiesener_user_id: "andere", naechster_termin_start: heuteMittag.toISOString(), laeuft: false, nur_kurz: false },
      ],
    }],
    summen: {},
  });
  mocks.dateien.mockReset().mockResolvedValue({
    ordner: [], auftraege: [],
    dateien: [DATEI("d1", "E-03 Tiefgarage Ladepunkte", 2, "C"), DATEI("d2", "Bauzeitenplan v3", 20, null), { ...DATEI("d3", "Intern", 1, null), sichtbar_feld: false }],
  });
  mocks.dateiUrl.mockReset().mockResolvedValue({ url: "https://s3.example/d1", vorschau_url: null });
  mocks.boards.mockReset().mockResolvedValue({ kanban: [{ id: "b1", name: "Gewerke", reihenfolge: 0, etiketten: [], karten_anzahl: 3 }], whiteboards: [] });
  mocks.spalten.mockReset().mockResolvedValue([{ id: "s3", board_id: "b1", reihenfolge: 3, name: "Erledigt" }, { id: "s1", board_id: "b1", reihenfolge: 0, name: "Offen" }]);
  mocks.bautagebuch.mockReset().mockResolvedValue([]);
  mocks.heuteNotiz.mockReset().mockResolvedValue({});
  mocks.queueNotiz.mockReset().mockResolvedValue("u");
  mocks.blob.mockReset().mockResolvedValue(null);
  mocks.aufgabenListe.mockReset().mockResolvedValue([
    { id: "k1", titel: "Schlitze stemmen", zugewiesen_an: "ich", board_id: "b1", spalte_id: "s1", spalte_name: "Offen", erledigt_am: null, faelligkeit_am: null },
    { id: "k2", titel: "Fremde Karte", zugewiesen_an: "andere", board_id: "b1", spalte_id: "s1", erledigt_am: null, faelligkeit_am: null },
  ]);
  mocks.aufgabeUpdate.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

describe("ProjektDetailMobilPage (Feld-App)", () => {
  it("zeigt Kopf mit Phase, Nummer, Kunde und Projektleitung sowie Chips mit Zählern", async () => {
    rendern();
    expect(await screen.findByRole("heading", { name: PROJEKT.name })).toBeInTheDocument();
    expect(screen.getByText("Umsetzung")).toBeInTheDocument();
    expect(screen.getByText("P-0012")).toBeInTheDocument();
    expect(screen.getByText("Hausverwaltung Rheinblick · PL Jens Krause")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Pläne\s*2/ })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Aufgaben\s*1/ })).toBeInTheDocument();
    expect(mocks.byNummer).toHaveBeenCalledWith("P-0012");
  });

  it("Übersicht: eigener Einsatz heute, aktuelle Pläne mit neu-Marke und Offline-Häkchen", async () => {
    rendern();
    expect(await screen.findByText("Wallboxen Tiefgarage installieren")).toBeInTheDocument();
    expect(screen.getByText(/A-0051 · Einsatz 2 von 4/)).toBeInTheDocument();
    expect(screen.queryByText("Fremder Einsatz")).toBeNull();
    expect(await screen.findByText("E-03 Tiefgarage Ladepunkte")).toBeInTheDocument();
    expect(screen.getByText("neu")).toBeInTheDocument();
    expect(screen.queryByText("Intern")).toBeNull();
    expect(await screen.findByLabelText("offline verfügbar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notiz" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zeitplan/ })).toHaveAttribute("href", "/projekte/p1/zeitplan");
  });

  it("Pläne öffnen: ohne Offline-Kopie über die URL des Servers, mit Kopie aus dem Speicher", async () => {
    const offen = vi.spyOn(window, "open").mockReturnValue(null);
    rendern("/projekte/P-0012/plaene");
    fireEvent.click(await screen.findByText("E-03 Tiefgarage Ladepunkte"));
    await waitFor(() => expect(offen).toHaveBeenCalledWith("https://s3.example/d1", "_blank", "noopener"));

    mocks.blob.mockResolvedValue(new Blob(["x"], { type: "application/pdf" }));
    URL.createObjectURL = vi.fn(() => "blob:lokal");
    URL.revokeObjectURL = vi.fn();
    fireEvent.click(screen.getByText("Bauzeitenplan v3"));
    await waitFor(() => expect(offen).toHaveBeenCalledWith("blob:lokal", "_blank"));
  });

  it("Aufgaben: nur eigene Karten; Abhaken verschiebt in die letzte Spalte", async () => {
    rendern("/projekte/P-0012/aufgaben");
    expect(await screen.findByText("Schlitze stemmen")).toBeInTheDocument();
    expect(screen.queryByText("Fremde Karte")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Schlitze stemmen abhaken" }));
    await waitFor(() => expect(mocks.aufgabeUpdate).toHaveBeenCalledWith("k1", { spalte_id: "s3", erledigt: true }));
  });

  it("Tagebuch: Notiz geht online direkt an den Server, ohne Netz in die Outbox", async () => {
    rendern("/projekte/P-0012/tagebuch");
    fireEvent.click(await screen.findByRole("button", { name: "Notiz" }));
    fireEvent.change(await screen.findByLabelText("Notiz"), { target: { value: "Beton geliefert" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(mocks.heuteNotiz).toHaveBeenCalledWith("p1", { text: "Beton geliefert", art: "leistung" }));

    mocks.heuteNotiz.mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.click(await screen.findByRole("button", { name: "Notiz" }));
    fireEvent.change(await screen.findByLabelText("Notiz"), { target: { value: "Kran bestellt" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(mocks.queueNotiz).toHaveBeenCalledWith("p1", "Kran bestellt", "leistung"));
  });

  it("Chip-Wechsel setzt die URL; Segmente des Backends (bautagebuch) öffnen den Tagebuch-Reiter", async () => {
    rendern("/projekte/P-0012/bautagebuch");
    expect(await screen.findByText("Letzte Einträge")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Übersicht" }));
    await waitFor(() => expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/P-0012"));
  });

  it("ohne Recht projekte.sehen: Projektseite statt Weiterleitung, UUID-Aufruf ohne Nummern-Umleitung", async () => {
    mocks.recht = false;
    mocks.projektGet.mockResolvedValue(PROJEKT);
    rendern("/projekte/11111111-2222-3333-4444-555555555555");
    expect(await screen.findByRole("heading", { name: PROJEKT.name })).toBeInTheDocument();
    expect(mocks.projektGet).toHaveBeenCalledWith("11111111-2222-3333-4444-555555555555");
    expect(screen.getByTestId("ort")).toHaveTextContent("/projekte/11111111-2222-3333-4444-555555555555");
  });

  it("404/403 vom Backend zeigt den Fehlerzustand", async () => {
    mocks.byNummer.mockRejectedValue(new ApiError(404, "Projekt nicht gefunden"));
    rendern();
    expect(await screen.findByText(/Projekt nicht gefunden|nicht geladen/i)).toBeInTheDocument();
  });
});
