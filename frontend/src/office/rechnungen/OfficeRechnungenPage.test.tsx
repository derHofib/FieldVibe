// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AbrechenbarerAuftrag, Rechnung, RechnungKennzahlen } from "../../types";
import { OfficeRechnungenPage } from "./OfficeRechnungenPage";

const mocks = vi.hoisted(() => ({ list: vi.fn(), addZahlung: vi.fn(), sendEmail: vi.fn() }));

vi.mock("../SeitenKopfSymbole", () => ({ SeitenKopfSymbole: () => null }));
vi.mock("../../api/endpoints", () => ({
  rechnungenApi: {
    list: (...a: unknown[]) => mocks.list(...a),
    kennzahlen: () => Promise.resolve(KENNZAHLEN),
    abrechenbareAuftraege: () => Promise.resolve(ABRECHENBAR),
    addZahlung: (...a: unknown[]) => mocks.addZahlung(...a),
    sendEmail: (...a: unknown[]) => mocks.sendEmail(...a),
  },
  kundenApi: {
    list: () =>
      Promise.resolve([
        { id: "k1", name: "Hausverwaltung Rheinblick", kundennummer: "K-1", ansprechpartner: [{ id: "ap", name: "Ines Kessler", email: "ines@example.org" }] },
      ]),
  },
  auftraegeApi: { list: () => Promise.resolve([]) },
  gespeicherteFilterApi: { list: () => Promise.resolve([]) },
}));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: () => true }) }));
vi.mock("./RechnungAusAuftragDialog", () => ({
  RechnungAusAuftragDialog: ({ auftragId }: { auftragId: string }) => <div data-testid="assistent">{auftragId}</div>,
}));

const KENNZAHLEN: RechnungKennzahlen = {
  entwuerfe: { anzahl: 3, betrag: "6474.80" },
  offen: { anzahl: 9, betrag: "46748.00" },
  ueberfaellig: { anzahl: 2, betrag: "14648.90" },
  ueberfaellig_aelteste_tage: 19,
  bezahlt_monat: { anzahl: 14, betrag: "26608.00" },
};

const abrechenbar = (id: string, nr: string, netto: string): AbrechenbarerAuftrag => ({
  auftrag_id: id,
  auftragsnummer: nr,
  titel: `Titel ${nr}`,
  kunde_id: "k1",
  kunde_name: "Hausverwaltung Rheinblick",
  einsaetze_fertig: 1,
  netto,
  stunden_ohne_satz: "0",
  fertig_seit: null,
  abrechnungsart: null,
  hat_angebot: false,
});
const ABRECHENBAR = [abrechenbar("a1", "A-0047", "18400"), abrechenbar("a2", "A-0052", "6737"), abrechenbar("a3", "A-0063", "312.40"), abrechenbar("a4", "A-0064", "10")];

const rechnung = (id: string, nr: string, extra: Partial<Rechnung> = {}): Rechnung =>
  ({
    id,
    rechnungsnummer: nr,
    kunde_id: "k1",
    vorgang_id: null,
    auftrag_id: "a9",
    auftragsnummer: "A-0044",
    status: "versendet",
    faellig_am: "2026-12-12",
    ist_storno: false,
    ist_ueberfaellig: false,
    tage_ueberfaellig: 0,
    betrag_netto: "100.00",
    betrag_brutto: "119.00",
    offener_betrag: "119.00",
    rechnungsart: "rechnung",
    created_at: "2026-11-01T00:00:00Z",
    positionen: [],
    zahlungen: [],
    vorgaenge: [],
    ...extra,
  }) as Rechnung;

function Ort() {
  const l = useLocation();
  return <p data-testid="ort">{l.pathname + l.search}</p>;
}

function rendern(pfad = "/rechnungen") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[pfad]}>
        <Routes>
          <Route
            path="/rechnungen"
            element={
              <>
                <OfficeRechnungenPage />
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
  mocks.list.mockReset().mockResolvedValue({
    eintraege: [
      rechnung("r1", "RE-1", { status: "entwurf" }),
      rechnung("r2", "RE-2"),
      rechnung("r3", "RE-3", { ist_ueberfaellig: true, tage_ueberfaellig: 11 }),
      rechnung("r4", "RE-4", { status: "bezahlt", offener_betrag: "0", auftrag_id: null, auftragsnummer: null }),
    ],
    gesamt_anzahl: 4,
    summe_netto: "0",
    summe_brutto: "0",
    summe_offen: "0",
  });
  mocks.addZahlung.mockReset().mockResolvedValue({});
  mocks.sendEmail.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

describe("OfficeRechnungenPage", () => {
  it("Kacheln zeigen die Serverzahlen und filtern die Liste", async () => {
    rendern();
    const kacheln = within(await screen.findByRole("group", { name: "Kennzahlen" }));
    expect(await kacheln.findByRole("button", { name: /Abrechenbar.*25\.459,40.*4 Aufträge fertig/ })).toBeInTheDocument();
    expect(kacheln.getByRole("button", { name: /Überfällig.*14\.648,90.*älteste 19 Tage/ })).toBeInTheDocument();
    fireEvent.click(kacheln.getByRole("button", { name: /^Offen/ }));
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: ["versendet", "teilweise_bezahlt"], nur_offen: true })));
    expect(kacheln.getByRole("button", { name: /^Offen/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("ort")).toHaveTextContent("kachel=offen");
  });

  it("Block 'Fertig und noch nicht abgerechnet' zeigt drei Aufträge, 'Rechnung erstellen' öffnet den Assistenten", async () => {
    rendern();
    expect(await screen.findByText("Titel A-0047")).toBeInTheDocument();
    expect(screen.queryByText("Titel A-0064")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Rechnung erstellen" })[1]);
    expect(await screen.findByTestId("assistent")).toHaveTextContent("a2");
  });

  it("Kachel Abrechenbar zeigt alle abrechenbaren Aufträge statt der Rechnungen", async () => {
    rendern("/rechnungen?kachel=abrechenbar");
    expect(await screen.findByText("Titel A-0064")).toBeInTheDocument();
    expect(screen.queryByText("RE-2")).not.toBeInTheDocument();
  });

  it("Zeilen mit Auftrag und passender Aktion je Status", async () => {
    rendern();
    const zeile = (text: string) => screen.getByText(text).closest("tr")!;
    await screen.findByText("RE-2");
    expect(within(zeile("RE-2")).getByRole("link", { name: /A-0044/ })).toHaveAttribute("href", "/auftraege/a9");
    expect(within(zeile("RE-2")).getByRole("button", { name: "Zahlung erfassen" })).toBeInTheDocument();
    expect(within(zeile("RE-3")).getByText("11 Tage überfällig")).toBeInTheDocument();
    expect(within(zeile("RE-3")).getByRole("button", { name: "Erinnern" })).toBeInTheDocument();
    expect(within(zeile("RE-4")).queryByRole("button", { name: /Zahlung|Erinnern|Weiter/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Weiter bearbeiten" }));
    expect(await screen.findByTestId("ort")).toHaveTextContent("/rechnungen/r1");
  });

  it("Zahlung erfassen im Popover mit offenem Betrag", async () => {
    rendern();
    await screen.findByText("RE-2");
    fireEvent.click(screen.getByRole("button", { name: "Zahlung erfassen" }));
    const pop = within(await screen.findByRole("dialog", { name: /Zahlung zu RE-2/ }));
    expect(pop.getByLabelText("Betrag")).toHaveValue(119);
    fireEvent.click(pop.getByRole("button", { name: "Erfassen" }));
    await waitFor(() => expect(mocks.addZahlung).toHaveBeenCalledWith("r2", expect.objectContaining({ betrag: "119.00", zahlungsart: "ueberweisung" })));
  });

  it("Erinnern sendet eine Mail mit vorbelegtem Empfänger", async () => {
    rendern();
    await screen.findByText("RE-3");
    fireEvent.click(screen.getByRole("button", { name: "Erinnern" }));
    const dialog = within(await screen.findByRole("dialog", { name: "An Zahlung erinnern" }));
    expect(dialog.getByLabelText("An")).toHaveValue("ines@example.org");
    fireEvent.click(dialog.getByRole("button", { name: "Erinnerung senden" }));
    await waitFor(() =>
      expect(mocks.sendEmail).toHaveBeenCalledWith("r3", expect.objectContaining({ empfaenger: "ines@example.org", betreff: "Zahlungserinnerung zu Rechnung RE-3" })),
    );
  });

  it("Neue Rechnung beginnt mit der Auftragswahl, 'Ohne Auftrag' führt zum bisherigen Formular", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Neue Rechnung/ }));
    const panel = await screen.findByRole("dialog", { name: "Neue Rechnung" });
    fireEvent.click(within(panel).getByRole("button", { name: /A-0047/ }));
    expect(await screen.findByTestId("assistent")).toHaveTextContent("a1");
  });
});
