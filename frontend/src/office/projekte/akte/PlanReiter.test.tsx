// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlanReiter } from "./PlanReiter";
import { PROJEKT, rendernMitRouter } from "./testHilfen";

const mocks = vi.hoisted(() => ({ plan: vi.fn(), auftraege: vi.fn() }));
vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektAkteApi: { plan: (...a: unknown[]) => mocks.plan(...a), auftraege: (...a: unknown[]) => mocks.auftraege(...a) },
}));
vi.mock("../zeitplan/ZeitplanTab", () => ({ ZeitplanTab: () => <p>Gantt</p> }));

const PLAN = {
  wochen: [
    { montag: "2026-11-30", kw: 49, feiertage: 0 },
    { montag: "2026-12-14", kw: 51, feiertage: 5 },
  ],
  auslastung: [
    {
      user_id: "u3",
      name: "Ali Yildiz",
      zellen: [
        { montag: "2026-11-30", stunden: 44, soll_stunden: 40, abwesend_tage: 0 },
        { montag: "2026-12-14", stunden: 0, soll_stunden: 0, abwesend_tage: 0 },
      ],
    },
  ],
  nicht_eingeplant: [
    { art: "einsatz", id: "v16", nummer: "V-1016", titel: "Anmeldung Netzbetreiber", auftrag_id: "a51", auftragsnummer: "A-0051", zugewiesener_name: null },
    { art: "angebot", id: "a58", nummer: "A-0058", titel: "Nachtrag Kellerleitung", auftrag_id: "a58", auftragsnummer: null, zugewiesener_name: null },
  ],
  hinweise: [
    { art: "ueberplant", text: "Ali Yildiz ist in KW 49 mit 44 Std. überplant (Soll 40)", ok: false },
    { art: "meilensteine_ok", text: "Kein Meilenstein überfällig", ok: true },
  ],
};

beforeEach(() => {
  mocks.plan.mockReset().mockResolvedValue(PLAN);
  mocks.auftraege.mockReset().mockResolvedValue({
    auftraege: [{ id: "a51", auftragsnummer: "A-0051", titel: "Ladeinfrastruktur", status: "in_arbeit", einsaetze: [], naechster_termin: { start_at: "2026-12-10T08:00:00Z", einsatz_titel: "x" } }],
    summen: {},
  });
});
afterEach(cleanup);

describe("PlanReiter", () => {
  it("zeigt Gantt, Aufträge als Balken, Auslastung, Noch nicht eingeplant und Plan prüfen", async () => {
    rendernMitRouter(<PlanReiter projekt={PROJEKT} />);
    expect(screen.getByText("Gantt")).toBeInTheDocument();
    const zelle = await screen.findByText("44");
    expect(zelle).toHaveClass("text-st-fehlt");
    expect(zelle).toHaveAttribute("title", "44 Std. geplant · Soll 40 Std.");
    expect(screen.getByText("KW 51 Feiertage")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Ladeinfrastruktur: 10\.12\. bis 10\.12\./ })).toBeInTheDocument();
    expect(screen.getByText(/überplant \(Soll 40\)/)).toBeInTheDocument();

    const offen = screen.getByRole("region", { name: "Noch nicht eingeplant" });
    expect(within(offen).getByText("A-0058 · Angebot offen")).toBeInTheDocument();
    fireEvent.click(within(offen).getByText("Anmeldung Netzbetreiber"));
    expect(screen.getByTestId("ort")).toHaveTextContent("/auftraege/a51/einsaetze/v16");
  });

  it("blättert die Auslastung um vier Wochen", async () => {
    rendernMitRouter(<PlanReiter projekt={PROJEKT} />);
    await screen.findByText("44");
    const erster = mocks.plan.mock.calls[0][1].von as string;
    fireEvent.click(screen.getByRole("button", { name: "Spätere Wochen" }));
    await vi.waitFor(() => expect(mocks.plan).toHaveBeenCalledTimes(2));
    const zweiter = mocks.plan.mock.calls[1][1].von as string;
    expect((Date.parse(zweiter) - Date.parse(erster)) / 86_400_000).toBe(28);
  });
});
