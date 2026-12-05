// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AuftragDetail, AuftragDokument, EinsatzKurz } from "../../types";
import { OfficeAuftragDetailPage } from "./OfficeAuftragDetailPage";

const mocks = vi.hoisted(() => ({ get: vi.fn(), dokumente: vi.fn(), verlauf: vi.fn(), kommentar: vi.fn() }));

vi.mock("../../api/endpoints", () => ({
  auftraegeApi: {
    get: (...a: unknown[]) => mocks.get(...a),
    dokumente: (...a: unknown[]) => mocks.dokumente(...a),
    verlauf: (...a: unknown[]) => mocks.verlauf(...a),
    kommentar: (...a: unknown[]) => mocks.kommentar(...a),
    reihenfolge: vi.fn(),
    update: vi.fn(),
  },
  angeboteApi: { create: vi.fn() },
  rechnungenApi: { create: vi.fn() },
  usersApi: { auswahl: () => Promise.resolve([]) },
  vorgangEventsApi: { uploadDokument: vi.fn() },
  materialApi: { verwendungen: () => Promise.resolve([]) },
  leistungsverzeichnisApi: { verwendungen: () => Promise.resolve([]) },
}));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: () => true }) }));
vi.mock("../../pages/feld/VorgangDetailPage", () => ({
  VorgangDetailPage: ({ id, layout }: { id: string; layout: string }) => <div data-testid="einsatz-detail">{`Einsatz ${id} (${layout})`}</div>,
}));
vi.mock("../../components/ZeitSummenBlock", () => ({ ZeitSummenBlock: () => <p>Zeitsummen</p> }));
vi.mock("./AuftragAnlagenKarte", () => ({ AuftragAnlagenKarte: () => <p>Anlagenkarte</p> }));
vi.mock("./AuftragDetailPanel", () => ({ AuftragDetailPanel: () => <p>Bearbeiten-Panel</p> }));
vi.mock("./AuftragOrtKarte", () => ({ AuftragOrtKarte: () => <p>Ort und Kontakt</p> }));

const einsatz = (id: string, nr: string, pos: number, status: EinsatzKurz["status"], extra: Partial<EinsatzKurz> = {}): EinsatzKurz => ({
  id,
  vorgangsnummer: nr,
  titel: `Einsatz ${nr}`,
  status,
  einsatz_position: pos,
  zugewiesener_user_id: null,
  zugewiesener_name: "Ali Yildiz",
  partner_name: null,
  faelligkeit_am: null,
  prioritaet: 3,
  leistungstyp: "installation",
  naechster_termin_start: null,
  zeit_minuten: 135,
  laeuft: false,
  nur_kurz: false,
  ...extra,
});

const DETAIL = (einsaetze: EinsatzKurz[]) =>
  ({
    id: "a1",
    auftragsnummer: "A-00051",
    titel: "Ladeinfrastruktur Tiefgarage",
    status: "in_arbeit",
    kunde_id: "k1",
    kunde_name: "Hausverwaltung Rheinblick",
    projekt_id: "p1",
    projekt_name: "E-Mobilität Rheinblick",
    kunden_referenz: "HV-2211",
    leistungstyp: "installation",
    abrechnungsart: "festpreis",
    einsaetze_gesamt: einsaetze.length,
    einsaetze_erledigt: einsaetze.filter((e) => e.status === "abgeschlossen").length,
    laeuft: { user_id: "u1", name: "Ali Yildiz", start_at: "2026-12-05T07:00:00Z", vorgang_id: "v2" },
    naechster_termin: null,
    erster_einsatz_id: einsaetze[0]?.id ?? null,
    einsaetze,
    summen: { zeit_minuten: 715, positionen_netto: null, angebot_netto: "9840.00", abgerechnet_netto: "4920.00", offene_maengel: 0, anlagen: 4, dokumente: 11, verlauf: 23 },
    zustaendige: [],
  }) as unknown as AuftragDetail;

const MEHRERE = [
  einsatz("v1", "V-1008", 1, "abgeschlossen"),
  einsatz("v2", "V-1011", 2, "in_arbeit", { laeuft: true }),
  einsatz("v3", "V-1014", 3, "geplant"),
  einsatz("v4", "V-1015", 4, "neu"),
];

const doku = (art: AuftragDokument["art"], id: string, titel: string, extra: Partial<AuftragDokument> = {}): AuftragDokument => ({
  art, id, titel, untertitel: null, datum: "2026-11-20T00:00:00Z", status: null, betrag_netto: null,
  vorgang_id: null, vorgangsnummer: null, link: null, download_url: null, vorschau_url: null, ...extra,
});

function Ort() {
  const l = useLocation();
  return <p data-testid="ort">{l.pathname + l.search}</p>;
}

function rendern(pfad: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[pfad]}>
        <Routes>
          <Route
            path="/auftraege/:id/einsaetze/:vorgangId"
            element={
              <>
                <OfficeAuftragDetailPage />
                <Ort />
              </>
            }
          />
          <Route
            path="/auftraege/:id"
            element={
              <>
                <OfficeAuftragDetailPage />
                <Ort />
              </>
            }
          />
          <Route path="*" element={<Ort />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.get.mockReset().mockResolvedValue(DETAIL(MEHRERE));
  mocks.dokumente.mockReset().mockResolvedValue([
    doku("angebot", "an1", "Angebot AN-2026-0088", { betrag_netto: "9840.00" }),
    doku("rechnung", "re1", "Abschlagsrechnung AR-2026-0031", { betrag_netto: "4920.00" }),
    doku("foto", "f1", "Foto 1", { vorgangsnummer: "V-1011", vorschau_url: "/x.jpg" }),
    doku("formular", "fo1", "Aufmaßprotokoll", { vorgangsnummer: "V-1008" }),
  ]);
  mocks.verlauf.mockReset().mockResolvedValue([]);
  mocks.kommentar.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

describe("OfficeAuftragDetailPage", () => {
  it("Kopf: Pfad, Titel, Status mit Läuft-Hinweis, Aktionen und Reiter mit Zählern", async () => {
    rendern("/auftraege/a1");
    expect(await screen.findByRole("heading", { level: 1, name: "Ladeinfrastruktur Tiefgarage" })).toBeInTheDocument();
    expect(screen.getByText("A-00051")).toBeInTheDocument();
    expect(screen.getByText("E-Mobilität Rheinblick")).toBeInTheDocument();
    expect(screen.getAllByText("In Arbeit").length).toBeGreaterThan(0);
    expect(screen.getByText("Ali Yildiz vor Ort")).toBeInTheDocument();
    expect(screen.getByText(/Ihr Zeichen HV-2211/)).toBeInTheDocument();
    for (const name of [/Dokument/, /Rechnung/, /Einsatz$/]) expect(screen.getAllByRole("button", { name }).length).toBeGreaterThan(0);
    const reiter = within(screen.getByRole("tablist", { name: "Auftrag" }));
    expect(reiter.getByRole("tab", { name: /Einsätze.*1\/4/ })).toBeInTheDocument();
    expect(reiter.getByRole("tab", { name: /Dokumente.*11/ })).toBeInTheDocument();
    expect(reiter.getByRole("tab", { name: /Zeit.*11:55/ })).toBeInTheDocument();
    expect(reiter.getByRole("tab", { name: /Anlagen.*4/ })).toBeInTheDocument();
    expect(reiter.getByRole("tab", { name: /Verlauf.*23/ })).toBeInTheDocument();
  });

  it("Statusleiste mit Angebot hat fünf Schritte, ohne Angebot vier", async () => {
    rendern("/auftraege/a1");
    const mit = await screen.findByRole("list", { name: "Auftragsstatus" });
    expect(within(mit).getAllByRole("listitem").map((l) => l.textContent?.replace(/\s*\(.*\)/, "").trim())).toEqual([
      "Angebot", "Beauftragt", "In Arbeit", "Fertig", "Abgerechnet",
    ]);
    cleanup();
    mocks.get.mockResolvedValue({ ...DETAIL(MEHRERE), summen: { ...DETAIL(MEHRERE).summen, angebot_netto: null } });
    mocks.dokumente.mockResolvedValue([]);
    rendern("/auftraege/a1");
    const ohne = await screen.findByRole("list", { name: "Auftragsstatus" });
    expect(within(ohne).getAllByRole("listitem")).toHaveLength(4);
  });

  it("Mehrere Einsätze: Übersicht zeigt Eckdaten, Einsatzkarte und Dokumente, Klick öffnet den Einsatz im Auftrag", async () => {
    rendern("/auftraege/a1");
    expect(await screen.findByText("Einsatz V-1011")).toBeInTheDocument();
    expect(screen.getByText("von 4 erledigt")).toBeInTheDocument();
    expect(screen.getByText("Angebot AN-2026-0088")).toBeInTheDocument();
    expect(screen.queryByTestId("einsatz-detail")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Einsatz V-1011"));
    expect(await screen.findByTestId("ort")).toHaveTextContent("/auftraege/a1/einsaetze/v2");
  });

  it("Ein-Einsatz-Auftrag: Übersicht bettet die Einsatz-Detailansicht flach ein", async () => {
    mocks.get.mockResolvedValue(DETAIL([MEHRERE[0]]));
    rendern("/auftraege/a1");
    expect(await screen.findByTestId("einsatz-detail")).toHaveTextContent("Einsatz v1 (dicht)");
    expect(screen.getByRole("button", { name: /Weiterer Einsatz/ })).toBeInTheDocument();
    expect(screen.queryByText("In Dispo planen")).not.toBeInTheDocument();
  });

  it("Route /einsaetze/:vorgangId wählt den Einsatz im Reiter Einsätze", async () => {
    rendern("/auftraege/a1/einsaetze/v3");
    expect(await screen.findByTestId("einsatz-detail")).toHaveTextContent("Einsatz v3 (dicht)");
    expect(screen.getByRole("tab", { name: /Einsätze/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Einsatz hinzufügen" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /verschieben/ })).toHaveLength(4);
  });

  it("Reiter Dokumente gruppiert nach Art mit Zählern", async () => {
    rendern("/auftraege/a1?reiter=dokumente");
    expect(await screen.findByText("Abschlagsrechnung AR-2026-0031")).toBeInTheDocument();
    const arten = within(screen.getByRole("navigation", { name: "Dokumentarten" }));
    expect(arten.getByRole("button", { name: /Alle.*4/ })).toBeInTheDocument();
    expect(arten.getByRole("button", { name: /Angebote und Rechnungen.*2/ })).toBeInTheDocument();
    expect(arten.getByRole("button", { name: /Fotos.*1/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Datei hochladen/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Protokoll ausfüllen/ })).toBeInTheDocument();
  });

  it("Verlauf: Kommentar zum Auftrag wird über die Auftrags-API gesendet", async () => {
    rendern("/auftraege/a1");
    const feld = await screen.findByPlaceholderText("Kommentar zum Auftrag …");
    fireEvent.change(feld, { target: { value: "Hallo Team" } });
    fireEvent.click(screen.getByRole("button", { name: "Senden" }));
    await screen.findByPlaceholderText("Kommentar zum Auftrag …");
    expect(mocks.kommentar).toHaveBeenCalledWith("a1", { body: "Hallo Team" });
  });
});
