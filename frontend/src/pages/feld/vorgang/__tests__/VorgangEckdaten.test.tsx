// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { heuteIso } from "../../../../utils/format";
import { VorgangEckdaten } from "../VorgangEckdaten";

afterEach(cleanup);

type Props = ComponentProps<typeof VorgangEckdaten>;

function rendern(vorgangTeil: Record<string, unknown> = {}, propsTeil: Partial<Props> = {}) {
  const props = {
    vorgang: {
      id: "v1",
      status: "neu",
      prioritaet: 2,
      zugewiesener_user_id: null,
      zugewiesener_name: null,
      dauerauftrag_id: null,
      faelligkeit_am: null,
      ...vorgangTeil,
    },
    currentUser: { id: "u1", darf_vorgaenge_selbst_uebernehmen: true },
    users: undefined,
    kannDisponieren: true,
    naechsterTermin: undefined,
    gesamtStunden: "0:00",
    zeitEintraege: 0,
    timerLaeuft: false,
    positionenAnzahl: 0,
    positionenNetto: null,
    onPrioritaet: vi.fn(),
    onZuweisen: vi.fn(),
    onUebernehmen: vi.fn(),
    onFaelligkeit: vi.fn(),
    onTerminOeffnen: vi.fn(),
    ...propsTeil,
  } as unknown as Props;
  render(<VorgangEckdaten {...props} />);
  return props;
}

describe("VorgangEckdaten", () => {
  it("zeigt sechs Kacheln mit zweiter Zeile und keine Sollzeit", () => {
    rendern({}, { gesamtStunden: "6:45", zeitEintraege: 3, positionenAnzahl: 4, positionenNetto: "1.842,00 €" });
    for (const label of ["Zugewiesen an", "Fällig", "Priorität", "Erfasste Zeit", "Termin", "Positionen"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText("3 Einträge")).toBeTruthy();
    expect(screen.getByText("4 Positionen · netto")).toBeTruthy();
    expect(screen.queryByText(/von \d+:\d+ Std/)).toBeNull();
  });

  it("ändert die Priorität über das Menü in der Kachel", () => {
    const props = rendern();
    const knopf = screen.getByRole("button", { name: /2 · Eher niedrig/ });
    expect(knopf.getAttribute("aria-haspopup")).toBe("menu");
    fireEvent.click(knopf);
    fireEvent.click(screen.getByRole("menuitemradio", { name: /4 · Erhöht/ }));
    expect(props.onPrioritaet).toHaveBeenCalledWith(4);
  });

  it("zeigt nach einer (fehlgeschlagenen) Änderung weiter den gespeicherten Wert", () => {
    rendern();
    fireEvent.click(screen.getByRole("button", { name: /2 · Eher niedrig/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /5 · Dringend/ }));
    expect(screen.getByRole("button", { name: /2 · Eher niedrig/ })).toBeTruthy();
  });

  it("zeigt die Priorität bei Dauerauftrag und geschlossenem Vorgang nur an", () => {
    rendern({ dauerauftrag_id: "d1" });
    expect(screen.queryByRole("button", { name: /Eher niedrig|Priorität ändern/ })).toBeNull();
    expect(screen.getByText("2 · Eher niedrig").getAttribute("title")).toMatch(/automatisch/);
    cleanup();
    rendern({ status: "abgeschlossen" });
    expect(screen.queryByRole("button", { name: /Eher niedrig|Priorität ändern/ })).toBeNull();
    expect(screen.getByText("2 · Eher niedrig")).toBeTruthy();
  });

  it("weist per Kachel zu und entfernt die Zuweisung nur mit Personenauswahl", () => {
    const props = rendern(
      { zugewiesener_user_id: "u2", zugewiesener_name: "Dennis" },
      { users: [{ id: "u2", name: "Dennis", aktiv: true }, { id: "u3", name: "Sabine", aktiv: true }] as Props["users"] },
    );
    fireEvent.click(screen.getByRole("button", { name: /Dennis/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sabine" }));
    expect(props.onZuweisen).toHaveBeenCalledWith("u3");
  });

  it("bietet ohne Nutzerliste nur 'Mir zuweisen' an", () => {
    const props = rendern();
    fireEvent.click(screen.getByRole("button", { name: /Nicht zugewiesen/ }));
    expect(screen.queryByLabelText("Person suchen")).toBeNull();
    expect(screen.queryByText("Zuweisung entfernen")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Mir zuweisen/ }));
    expect(props.onUebernehmen).toHaveBeenCalled();
  });

  it("markiert überfällige Fälligkeit rot in der zweiten Zeile", () => {
    rendern({ status: "in_arbeit", faelligkeit_am: `${heuteIso(-3)}T12:00:00` });
    expect(screen.getByText(/überfällig/).className).toContain("text-st-fehlt");
  });

  it("setzt die Fälligkeit über die Datumsauswahl", () => {
    const props = rendern();
    fireEvent.click(screen.getByRole("button", { name: "Fälligkeit ändern" }));
    fireEvent.change(screen.getByLabelText("Fälligkeitsdatum"), { target: { value: "2026-12-01" } });
    expect(props.onFaelligkeit).toHaveBeenCalledWith("2026-12-01");
  });

  it("öffnet den Termin-Reiter per Klick auf die Termin-Kachel", () => {
    const props = rendern({}, { naechsterTermin: { start_at: "2026-11-20T08:00:00Z" } });
    fireEvent.click(screen.getByText(/\d{2}:\d{2}/, { selector: "button" }));
    expect(props.onTerminOeffnen).toHaveBeenCalled();
  });
});
