// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { OutboxItem } from "../../../../offline/db";
import type { VorgangAnlage } from "../../../../types";
import { AnlagenKarte, type AnlagenKarteProps } from "../AnlagenKarte";

afterEach(cleanup);

function anlage(extra: Partial<VorgangAnlage>): VorgangAnlage {
  return {
    id: "a1",
    kunde_id: "k1",
    standort_id: "s1",
    objekttyp: "kundenanlage",
    bezeichnung: "Wallbox Stellplatz 1",
    adresse: null as never,
    anlagentyp: "Ladestation",
    qr_code: null,
    hersteller: "ABL",
    modell: "eMH1",
    seriennummer: "2312-04418",
    anschaffungsdatum: null,
    notiz: null,
    stammdaten: { Ladeleistung: "11" },
    geo_lat: null,
    geo_lng: null,
    aktiv: true,
    erstellt_von_kundenportal_zugang_id: null,
    created_at: "",
    updated_at: "",
    ist_haupt: false,
    erstellt_in_vorgang: true,
    ...extra,
  };
}

const ANLAGEN = [
  anlage({ id: "a1", ist_haupt: true }),
  anlage({ id: "a2", bezeichnung: "Unterverteilung", anlagentyp: "Verteilung", hersteller: "Hager", modell: null, seriennummer: null, erstellt_in_vorgang: false, stammdaten: {} }),
];

function rendern(extra: Partial<AnlagenKarteProps> = {}) {
  const handlers = {
    onAnlegen: vi.fn(),
    onVorhandene: vi.fn(),
    onBearbeiten: vi.fn(),
    onEntfernen: vi.fn(),
  };
  render(
    <MemoryRouter>
      <AnlagenKarte
        layout="office"
        anlagen={ANLAGEN}
        vorgangStandortId="s1"
        kundeName="Hausverwaltung"
        standortName="Tiefgarage"
        kannBearbeiten
        anlegenErlaubt
        kannAnlageBearbeiten={() => true}
        {...handlers}
        {...extra}
      />
    </MemoryRouter>,
  );
  return handlers;
}

describe("AnlagenKarte Office", () => {
  it("zeigt die Anlagen als Tabelle mit Unterzeile zur Herkunft", () => {
    rendern();
    expect(screen.getByRole("columnheader", { name: "Seriennummer" })).toBeTruthy();
    expect(screen.getByText("Wallbox Stellplatz 1")).toBeTruthy();
    expect(screen.getByText("in diesem Einsatz angelegt")).toBeTruthy();
    expect(screen.getByText("ABL · eMH1")).toBeTruthy();
    expect(screen.getByText("SN 2312-04418")).toBeTruthy();
    expect(screen.getByText("Hager")).toBeTruthy();
    expect(screen.getByText("Gehören zu Hausverwaltung · Standort Tiefgarage")).toBeTruthy();
  });

  it("nennt eine Anlage des Standorts, die nicht im Vorgang entstand, 'vom Standort übernommen'", () => {
    rendern();
    expect(screen.getByText("vom Standort übernommen")).toBeTruthy();
  });

  it("löst über die Kopfaktionen Anlegen und Zuordnen aus", () => {
    const h = rendern();
    fireEvent.click(screen.getByRole("button", { name: /Anlage anlegen/ }));
    fireEvent.click(screen.getByRole("button", { name: /Vorhandene zuordnen/ }));
    expect(h.onAnlegen).toHaveBeenCalled();
    expect(h.onVorhandene).toHaveBeenCalled();
  });

  it("blendet Aktionen ohne Recht aus", () => {
    rendern({ kannBearbeiten: false });
    expect(screen.queryByRole("button", { name: /Anlage anlegen/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Vorhandene zuordnen/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Aktionen für/ })).toBeNull();
  });

  it("öffnet pro Zeile ein Menü mit Bearbeiten und Entfernen", () => {
    const h = rendern();
    fireEvent.click(screen.getByRole("button", { name: "Aktionen für Wallbox Stellplatz 1" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    expect(h.onBearbeiten).toHaveBeenCalledWith(ANLAGEN[0]);
  });

  it("zeigt im Reiter die Typ-Felder als zusätzliche Spalten", () => {
    rendern({
      variante: "reiter",
      definitionen: [
        { id: "d1", anlagentyp: "Ladestation", feld_name: "Ladeleistung", feld_typ: "zahl", reihenfolge: 0, created_at: "", updated_at: "" },
        { id: "d2", anlagentyp: "Heizung", feld_name: "Leistung", feld_typ: "zahl", reihenfolge: 0, created_at: "", updated_at: "" },
      ],
    });
    expect(screen.getByRole("columnheader", { name: "Ladeleistung" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Leistung" })).toBeNull();
    expect(screen.getByText("11")).toBeTruthy();
  });

  it("zeigt Datums-Typfelder als TT.MM.JJJJ und hält Hersteller/Modell und SN zusammen", () => {
    rendern({
      variante: "reiter",
      anlagen: [anlage({ id: "a1", stammdaten: { Eichfrist: "2027-03-05" } })],
      definitionen: [
        { id: "d1", anlagentyp: "Ladestation", feld_name: "Eichfrist", feld_typ: "datum", reihenfolge: 0, created_at: "", updated_at: "" },
      ],
    });
    expect(screen.getByText("05.03.2027")).toBeTruthy();
    expect(screen.queryByText("2027-03-05")).toBeNull();
    expect(screen.getByText("ABL · eMH1").className).toContain("whitespace-nowrap");
    expect(screen.getByText("SN 2312-04418").className).toContain("whitespace-nowrap");
  });

  it("zeigt offline angelegte Anlagen optimistisch mit Synchronisierungs-Hinweis", () => {
    const item: OutboxItem = {
      client_uuid: "u1",
      vorgang_id: "v1",
      kind: "anlage_im_vorgang",
      created_at: "",
      anlageNeu: { id: "u1", bezeichnung: "Wallbox Stellplatz 2", anlagentyp: "Ladestation" },
    };
    rendern({ ausstehend: [item] });
    expect(screen.getByText("Wallbox Stellplatz 2")).toBeTruthy();
    expect(screen.getByText("wird synchronisiert")).toBeTruthy();
  });
});

describe("AnlagenKarte Feld-App", () => {
  it("zeigt eine Liste mit Link zur Anlage und Hersteller · Modell · SN", () => {
    rendern({ layout: "feld" });
    const link = screen.getByRole("link", { name: /Wallbox Stellplatz 1/ });
    expect(link.getAttribute("href")).toBe("/anlagen/a1");
    // Hersteller · Modell und Seriennummer je in eigener Zeile, damit die SN nicht abgeschnitten wird
    expect(screen.getByText("ABL · eMH1")).toBeTruthy();
    expect(screen.getByText("SN 2312-04418")).toBeTruthy();
    expect(screen.getByText("in diesem Einsatz angelegt")).toBeTruthy();
    expect(screen.getByText("vom Standort übernommen")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("bietet am Ende 'Anlage hinzufügen' an", () => {
    const h = rendern({ layout: "feld" });
    fireEvent.click(screen.getByRole("button", { name: /Anlage hinzufügen/ }));
    expect(h.onAnlegen).toHaveBeenCalled();
  });

  it("fällt bei gesperrtem Anlegen auf Zuordnen zurück", () => {
    const h = rendern({ layout: "feld", anlegenErlaubt: false });
    fireEvent.click(screen.getByRole("button", { name: /Anlage hinzufügen/ }));
    expect(h.onVorhandene).toHaveBeenCalled();
  });

  it("zeigt ohne Recht keine Hinzufügen-Zeile", () => {
    rendern({ layout: "feld", kannBearbeiten: false });
    expect(screen.queryByRole("button", { name: /Anlage hinzufügen/ })).toBeNull();
  });
});
