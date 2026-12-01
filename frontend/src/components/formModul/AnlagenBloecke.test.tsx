// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FormField, FormGroup, SubmissionAnlage, SubmissionAnlagen } from "../../types";
import { AnlagenAuswahl, AnlagenTabelle } from "./AnlagenBloecke";
import { CaptureRenderer } from "./CaptureRenderer";
import { SummaryRenderer } from "./SummaryRenderer";

afterEach(cleanup);

const anlage = (id: string, bezeichnung: string, extra: Partial<SubmissionAnlage> = {}): SubmissionAnlage => ({
  id,
  bezeichnung,
  anlagentyp: "Ladestation",
  hersteller: "ABL",
  modell: "eMH1",
  seriennummer: "SN-" + id,
  standort_bezeichnung: null,
  standort_adresse: null,
  typfelder: [{ label: "Ladeleistung", wert: "11 kW" }],
  ausgeschlossen: false,
  ...extra,
});

const daten = (extra: Partial<SubmissionAnlagen> = {}): SubmissionAnlagen => ({
  festgeschrieben: false,
  stand: null,
  anlagen: [anlage("a1", "Wallbox 1"), anlage("a2", "Wallbox 2")],
  ...extra,
});

describe("AnlagenAuswahl", () => {
  it("schreibt beim Abwählen _anlagen_ausgeschlossen in values", () => {
    const onChange = vi.fn();
    render(<AnlagenAuswahl daten={daten()} values={{ x: 1 }} onChange={onChange} readOnly={false} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Wallbox 2/ }));
    expect(onChange).toHaveBeenCalledWith({ x: 1, _anlagen_ausgeschlossen: ["a2"] });
  });

  it("wählt eine ausgeschlossene Anlage wieder an", () => {
    const onChange = vi.fn();
    render(<AnlagenAuswahl daten={daten()} values={{ _anlagen_ausgeschlossen: ["a1", "a2"] }} onChange={onChange} readOnly={false} />);
    expect(screen.getByRole("checkbox", { name: /Wallbox 1/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /Wallbox 1/ }));
    expect(onChange).toHaveBeenCalledWith({ _anlagen_ausgeschlossen: ["a2"] });
  });

  it("ist festgeschrieben nur lesend und zeigt den Stand", () => {
    render(
      <AnlagenAuswahl
        daten={daten({ festgeschrieben: true, stand: "2026-12-01T14:05:00Z", anlagen: [anlage("a1", "Wallbox 1", { ausgeschlossen: true })] })}
        values={{}}
        onChange={vi.fn()}
        readOnly={false}
      />,
    );
    const box = screen.getByRole("checkbox", { name: /Wallbox 1/ });
    expect(box).toBeDisabled();
    expect(box).not.toBeChecked();
    expect(screen.getByText(/Stand der Anlagendaten:/)).toBeInTheDocument();
  });
});

describe("AnlagenTabelle", () => {
  it("zeigt Typ-Felder-Spalten und lässt ausgeschlossene Anlagen weg", () => {
    render(<AnlagenTabelle daten={daten({ anlagen: [anlage("a1", "Wallbox 1"), anlage("a2", "Wallbox 2", { ausgeschlossen: true })] })} />);
    expect(screen.getByRole("columnheader", { name: "Ladeleistung" })).toBeInTheDocument();
    expect(screen.getByText("Wallbox 1")).toBeInTheDocument();
    expect(screen.queryByText("Wallbox 2")).not.toBeInTheDocument();
    expect(screen.getByText("11 kW")).toBeInTheDocument();
  });

  it("rendert nichts, wenn alle ausgeschlossen sind", () => {
    const { container } = render(<AnlagenTabelle daten={daten({ anlagen: [anlage("a1", "W", { ausgeschlossen: true })] })} />);
    expect(container).toBeEmptyDOMElement();
  });
});

const feld = (key: string, group_key: string | null = null): FormField => ({
  id: key, key, feld_typ: "text", label: { de: key }, hilfetext: null, pflichtfeld: false, validation: {},
  default_value: null, optionen: {}, group_key, datenquelle: null, reihenfolge: 0,
});
const gruppe: FormGroup = { id: "g", key: "pruef", label: { de: "Prüfung" }, repeatable: true, min_items: null, max_items: null, reihenfolge: 1, je_anlage: true };

describe("Renderer und Sonderschlüssel", () => {
  const values = {
    _anlagen_ausgeschlossen: ["a2"],
    _anlagen: [{ id: "a1" }],
    _anlagen_stand: "2026-12-01T14:05:00Z",
    name: "Müller",
    pruef: [{ _anlage_id: "a1", messwert: "42" }],
  };
  const felder = [feld("name"), feld("messwert", "pruef")];

  it("SummaryRenderer zeigt keinen Sonderschlüssel als Feld", () => {
    render(<SummaryRenderer fields={felder} groups={[gruppe]} rules={[]} elements={[]} values={values} />);
    expect(screen.queryByText(/_anlagen/)).not.toBeInTheDocument();
    expect(screen.queryByText(/_anlage_id/)).not.toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
  });

  it("CaptureRenderer: Zeile je Anlage trägt die Bezeichnung, ist nicht löschbar, Sonderschlüssel bleiben unsichtbar", () => {
    const onChange = vi.fn();
    render(
      <CaptureRenderer
        fields={felder}
        groups={[gruppe]}
        rules={[]}
        elements={[]}
        values={{ ...values, pruef: [{ _anlage_id: "a1", messwert: "42" }, { messwert: "7" }] }}
        onChange={onChange}
        anlagen={[anlage("a1", "Wallbox 1")]}
      />,
    );
    expect(screen.getByText("Wallbox 1")).toBeInTheDocument();
    expect(screen.getByText("Eintrag 2")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Eintrag entfernen" })).toHaveLength(1);
    expect(screen.queryByText(/^_/)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("a1")).not.toBeInTheDocument();
  });
});
