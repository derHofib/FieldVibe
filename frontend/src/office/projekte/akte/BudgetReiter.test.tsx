// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BudgetReiter } from "./BudgetReiter";
import { PROJEKT, rendernMitRouter } from "./testHilfen";

const mocks = vi.hoisted(() => ({ budget: vi.fn(), plan: vi.fn(), rolle: "mandant_admin" }));
vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektAkteApi: { budget: (...a: unknown[]) => mocks.budget(...a), auftragKostenPlan: (...a: unknown[]) => mocks.plan(...a) },
}));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: "u1", role: mocks.rolle }, hatRecht: () => true }) }));

const BUDGET = {
  kennzahlen: { beauftragt: "54400.00", nachtrag_offen: "6200.00", nachtrag_beauftragt: "0.00", kosten_plan: "52400.00", kosten_ist: "31900.00", abgerechnet: "28020.00", offen: "26380.00", ergebnis_prognose: "9300.00", ergebnis_prozent: 17, plan_prozent: 18 },
  auftraege: [
    { auftrag_id: "a1", auftragsnummer: "A-0052", titel: "Treppenhausbeleuchtung", status: "in_arbeit", ist_nachtrag: false, auftragswert: "14260.00", kosten_plan: "10700.00", kosten_ist: "9850.00", abgerechnet: "4700.00", fortschritt: 0.5, ampel: "ueber_plan" },
    { auftrag_id: "a2", auftragsnummer: "A-0051", titel: "Ladeinfrastruktur", status: "in_arbeit", ist_nachtrag: false, auftragswert: "9840.00", kosten_plan: null, kosten_ist: "5230.00", abgerechnet: "4920.00", fortschritt: 0.25, ampel: "im_plan" },
  ],
  kostenarten: { lohn: { betrag: "4760.00", stunden: 91.5 }, material: { betrag: "14890.00", anzahl: 11 }, fremdleistung: { betrag: "9850.00" }, sonstiges: { betrag: "2400.00" } },
  verlauf: [
    { datum: "2026-11-02", plan_kumuliert: "0.00", ist_kumuliert: "0.00" },
    { datum: "2026-11-09", plan_kumuliert: "5000.00", ist_kumuliert: "4000.00" },
    { datum: "2027-01-25", plan_kumuliert: "52400.00", ist_kumuliert: "52400.00" },
  ],
  kostensatz_stunde: "52.00",
  kostensatz_fehlt: false,
};

beforeEach(() => {
  mocks.budget.mockReset().mockResolvedValue(BUDGET);
  mocks.plan.mockReset().mockResolvedValue({});
  mocks.rolle = "mandant_admin";
});
afterEach(cleanup);

const rendern = () => rendernMitRouter(<BudgetReiter projekt={PROJEKT} />);

describe("BudgetReiter", () => {
  it("zeigt Kennzahlen, Ampel-Pillen, Kostenarten und den Kostensatz-Hinweis mit Link", async () => {
    rendern();
    expect(await screen.findByText("54.400,00 €")).toBeInTheDocument();
    expect(screen.getByText(/\+ 6\.200,00 € Nachtrag offen/)).toBeInTheDocument();
    expect(screen.getByText("über Plan")).toBeInTheDocument();
    expect(screen.getByText("im Plan")).toBeInTheDocument();
    expect(screen.getByText(/91,5 Std\./)).toBeInTheDocument();
    expect(screen.getByText(/Kostensatz 52,00 €\/Std\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Kostensatz ändern" }));
    expect(screen.getByTestId("ort")).toHaveTextContent("/leistungsverzeichnis?kalkulation=1");
  });

  it("zeigt den Link zu den Einstellungen nur dem Mandanten-Admin", async () => {
    mocks.rolle = "custom";
    rendern();
    expect(await screen.findByText(/Kostensatz 52,00 €\/Std\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kostensatz ändern" })).toBeNull();
  });

  it("warnt, wenn kein Kostensatz hinterlegt ist", async () => {
    mocks.budget.mockResolvedValue({ ...BUDGET, kostensatz_stunde: null, kostensatz_fehlt: true });
    rendern();
    expect(await screen.findByText(/noch kein Kostensatz hinterlegt/)).toBeInTheDocument();
  });

  it("Plankosten je Auftrag sind inline editierbar und gehen an PATCH /api/auftraege", async () => {
    rendern();
    const feld = await screen.findByLabelText("Plankosten A-0051");
    fireEvent.focus(feld);
    fireEvent.change(feld, { target: { value: "7.400" } });
    fireEvent.blur(feld);
    await waitFor(() => expect(mocks.plan).toHaveBeenCalledWith("a2", "7400.00"));
  });

  it("unveränderter Plan löst keinen Request aus", async () => {
    rendern();
    const feld = await screen.findByLabelText("Plankosten A-0052");
    fireEvent.focus(feld);
    fireEvent.blur(feld);
    expect(mocks.plan).not.toHaveBeenCalled();
  });

  it("Kurve hat eine Tabellenalternative", async () => {
    rendern();
    const details = (await screen.findByText("Als Tabelle anzeigen")).closest("details")!;
    expect(within(details).getAllByRole("row").length).toBe(4);
  });
});
