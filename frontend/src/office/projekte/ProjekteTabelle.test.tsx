// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { ProjektListenKennzahlen } from "../../api/projektAkte";
import type { Projekt } from "../../types";
import { ProjekteTabelle } from "./ProjekteTabelle";

afterEach(cleanup);

const BASIS = { archiviert: false, created_at: "2026-11-02T00:00:00Z", phase: "umsetzung" };
const PROJEKTE = [
  { ...BASIS, id: "1", name: "Modernisierung", projektnummer: "P-0012", kunde_name: "HV Rheinblick", projektleiter_name: "Jens Krause", anzahl_vorgaenge: 18, anzahl_offen: 10, start_am: "2026-11-02", ende_am: "2027-01-29" },
  { ...BASIS, id: "2", name: "Ladenbau", phase: "abgeschlossen" },
] as Projekt[];
const KENNZAHLEN = new Map<string, ProjektListenKennzahlen>([
  [
    "1",
    {
      projekt_id: "1",
      naechster_meilenstein: { titel: "Abnahme Tiefgarage", datum: "2026-12-18", ueberfaellig: false },
      braucht_dich: { gesamt: 3, behinderungen: 1, etiketten: 1, meilensteine_ueberfaellig: 0, angebote_offen: 1, budget_ueberschritten: 0 },
      budget: { kosten_ist: "48200.00", kosten_plan: "96000.00", auftragswert: "0", abgerechnet: "0", ueber_plan: true },
    },
  ],
  ["2", { projekt_id: "2", naechster_meilenstein: { titel: "Schlussrechnung", datum: "2026-12-01", ueberfaellig: true }, braucht_dich: { gesamt: 0, behinderungen: 0, etiketten: 0, meilensteine_ueberfaellig: 0, angebote_offen: 0, budget_ueberschritten: 0 }, budget: null }],
]);

describe("ProjekteTabelle", () => {
  it("zeigt Projekt mit Nummer und Kunde, Fortschritt, Meilenstein, Kosten gegen Plan und Braucht dich", () => {
    render(<ProjekteTabelle projekte={PROJEKTE} kennzahlen={KENNZAHLEN} zeigeBudget onZeileKlick={() => undefined} ausgewaehltId="1" />);
    const zeile = screen.getByText("Modernisierung").closest("tr")!;
    expect(zeile).toHaveAttribute("aria-selected", "true");
    expect(within(zeile).getByText("P-0012 · HV Rheinblick")).toBeInTheDocument();
    expect(within(zeile).getByText("44 %")).toBeInTheDocument();
    expect(within(zeile).getByText("Abnahme Tiefgarage")).toBeInTheDocument();
    expect(within(zeile).getByText("18.12.")).toBeInTheDocument();
    expect(within(zeile).getByText(/48\.200 \/ 96\.000 €/)).toBeInTheDocument();
    expect(within(zeile).getByText("· über Plan")).toBeInTheDocument();
    expect(within(zeile).getByText("3")).toHaveClass("text-st-fehlt", { exact: false });
    expect(within(zeile).getByRole("img", { name: /Zeitraum 02\.11\. bis 29\.01\./ })).toBeInTheDocument();

    const zweite = screen.getByText("Ladenbau").closest("tr")!;
    expect(within(zweite).getByText("überfällig")).toBeInTheDocument();
    expect(within(zweite).getByText("Abgeschlossen")).toBeInTheDocument();
  });

  it("ohne Budgetrecht keine Spalte Kosten / Plan", () => {
    render(<ProjekteTabelle projekte={PROJEKTE} kennzahlen={KENNZAHLEN} onZeileKlick={() => undefined} />);
    expect(screen.queryByText("Kosten / Plan")).toBeNull();
    expect(screen.getByText(/^Zeitraum /)).toBeInTheDocument();
  });
});
