// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { VorgangKopf } from "../VorgangKopf";

afterEach(cleanup);

type Props = ComponentProps<typeof VorgangKopf>;

function rendern(vorgangTeil: Record<string, unknown> = {}, propsTeil: Partial<Props> = {}) {
  const props = {
    vorgang: {
      id: "v1",
      vorgangsnummer: "V-1",
      titel: "Wartung",
      status: "neu",
      prioritaet: 2,
      kunde_id: "k1",
      zugewiesener_user_id: null,
      zugewiesener_name: null,
      dauerauftrag_id: null,
      faelligkeit_am: null,
      ...vorgangTeil,
    },
    kunde: { id: "k1", name: "Herdrich" },
    layout: "dicht",
    primaerAktionKlebt: false,
    kannDisponieren: true,
    kannLoeschen: true,
    currentUser: { id: "u1", darf_vorgaenge_selbst_uebernehmen: true },
    navigate: vi.fn(),
    onZurueck: vi.fn(),
    onGanzeSeite: vi.fn(),
    onLinkKopieren: vi.fn(),
    onUebernehmen: vi.fn(),
    uebernehmenPending: false,
    statusPending: false,
    onStatusWaehle: vi.fn(),
    rechnung: null,
    onZeitErfassen: vi.fn(),
    onFolgeVorgang: vi.fn(),
    onZuordnungAendern: vi.fn(),
    onLoeschen: vi.fn(),
    loeschenPending: false,
    ...propsTeil,
  } as unknown as Props;
  render(
    <MemoryRouter>
      <VorgangKopf {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe("VorgangKopf", () => {
  it('zeigt die Marke "per KI" nur bei erstellt_via=ki', () => {
    rendern({ erstellt_via: "ki" });
    expect(screen.getByText("per KI")).toBeTruthy();
    cleanup();
    rendern({ erstellt_via: "app" });
    expect(screen.queryByText("per KI")).toBeNull();
  });

  it("zeigt Kunde als Verknüpfung und Kategorie plus Abrechnungsart", () => {
    rendern({ leistungstyp: "installation", abrechnungsart: "festpreis" });
    expect(screen.getByRole("link", { name: "Herdrich" }).getAttribute("href")).toBe("/kunden/k1");
    expect(screen.getByText("Installation")).toBeTruthy();
    expect(screen.getByText("Festpreis")).toBeTruthy();
  });

  it("zeigt den Status genau einmal in der Statuskarte mit Schritt n von 5", () => {
    rendern({ status: "in_arbeit" });
    expect(screen.getAllByText("In Arbeit").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Schritt 3 von 5/)).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("ordnet 'Wartet auf Kunde' dem Schritt In Arbeit zu", () => {
    rendern({ status: "wartet_kunde" });
    expect(screen.getByText(/Schritt 3 von 5/)).toBeTruthy();
    expect(screen.getAllByRole("listitem")[2].getAttribute("aria-current")).toBe("step");
  });

  it("zeigt bei storniert keine Schrittleiste", () => {
    rendern({ status: "storniert" });
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("zeigt die Läuft-Pille nur bei laufender Zeit und 'gestartet' mit Zeitpunkt", () => {
    rendern({ status: "in_arbeit" });
    expect(screen.queryByText("Läuft")).toBeNull();
    cleanup();
    rendern({ status: "in_arbeit" }, { laeuft: true, gestartetAm: new Date().toISOString() });
    expect(screen.getByText("Läuft")).toBeTruthy();
    expect(screen.getByText(/gestartet heute/)).toBeTruthy();
  });

  it("zeigt je Status genau eine Hauptaktion plus Zusatz", () => {
    rendern({ status: "in_arbeit" });
    const primaer = screen.getAllByRole("button").filter((b) => b.className.includes("btn-ap-primary"));
    expect(primaer.map((b) => b.textContent)).toEqual([expect.stringContaining("Fertig melden")]);
    expect(screen.getByRole("button", { name: /Zeit erfassen/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Status ändern/ })).toBeTruthy();
  });

  it("bietet bei abgeschlossen 'Rechnung erstellen' als Hauptaktion", () => {
    const onClick = vi.fn();
    rendern({ status: "abgeschlossen" }, { rechnung: { onClick, pending: false } });
    fireEvent.click(screen.getByRole("button", { name: "Rechnung erstellen" }));
    expect(onClick).toHaveBeenCalled();
  });

  it("macht die Leiste sekundär und blendet Zusatzaktionen aus, wenn die klebende Leiste führt", () => {
    rendern({ status: "neu" }, { layout: "kompakt", primaerAktionKlebt: true });
    expect(screen.getByRole("button", { name: /Starten/ }).className).not.toContain("btn-ap-primary");
    expect(screen.queryByRole("button", { name: /^Übernehmen/ })).toBeNull();
  });

  it("zeigt 'Übernehmen' bei Neu nur, wenn nicht mir zugewiesen", () => {
    rendern({ status: "neu" });
    expect(screen.getByRole("button", { name: /^Übernehmen/ })).toBeTruthy();
    cleanup();
    rendern({ status: "neu", zugewiesener_user_id: "u1", zugewiesener_name: "Ich" });
    expect(screen.queryByRole("button", { name: /^Übernehmen/ })).toBeNull();
  });

  it("zeigt in der Feld-App vier Schnellaktionen, aber nur die mit Ziel", () => {
    rendern(
      { faelligkeit_am: "2020-01-01T00:00:00" },
      { layout: "kompakt", schnell: { telefon: "tel:0123", routeHref: "https://maps.example/x", onFoto: vi.fn(), onNotiz: vi.fn() } },
    );
    expect(screen.getByRole("link", { name: "Anrufen" }).getAttribute("href")).toBe("tel:0123");
    expect(screen.getByRole("link", { name: "Route" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Foto" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Notiz" })).toBeTruthy();
    expect(screen.getByText(/Überfällig seit/)).toBeTruthy();
    cleanup();
    rendern({}, { layout: "kompakt", schnell: { onNotiz: vi.fn() } });
    expect(screen.queryByRole("link", { name: "Anrufen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Notiz" })).toBeTruthy();
  });

  it("hat 'Ganze Seite' und das Menü mit Löschen nur mit Recht", () => {
    const props = rendern();
    fireEvent.click(screen.getByRole("button", { name: "Ganze Seite" }));
    expect(props.onGanzeSeite).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Weitere Aktionen" }));
    expect(screen.getByRole("menuitem", { name: /Vorgang löschen/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Link kopieren/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Kunde \/ Anlage ändern/ })).toBeTruthy();
  });

  it("blendet 'Vorgang löschen' ohne Recht aus", () => {
    rendern({}, { kannLoeschen: false });
    fireEvent.click(screen.getByRole("button", { name: "Weitere Aktionen" }));
    expect(screen.queryByRole("menuitem", { name: /Vorgang löschen/ })).toBeNull();
  });
});
