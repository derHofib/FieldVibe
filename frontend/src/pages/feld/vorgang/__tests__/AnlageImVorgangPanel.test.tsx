// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../../api/client";
import type { Anlage, AnlagenFeldDefinition, Standort, VorgangAnlage } from "../../../../types";

const m = vi.hoisted(() => ({
  anlageNeu: vi.fn(),
  anlageAendern: vi.fn(),
  anlagenHinzufuegen: vi.fn(),
  anlagenList: vi.fn(),
  byQrCode: vi.fn(),
  definitionen: vi.fn(),
  standorteList: vi.fn(),
  queue: vi.fn(),
  office: { wert: false },
}));

vi.mock("../../../../api/endpoints", () => ({
  vorgaengeApi: { anlageNeu: m.anlageNeu, anlageAendern: m.anlageAendern, anlagenHinzufuegen: m.anlagenHinzufuegen },
  anlagenApi: { list: m.anlagenList, byQrCode: m.byQrCode },
  anlagenFeldDefinitionenApi: { list: m.definitionen },
  standorteApi: { list: m.standorteList },
}));
vi.mock("../../../../offline/outbox", () => ({ queueAnlageImVorgang: m.queue }));
vi.mock("../../../../office/hostname", () => ({ istOfficeHost: () => m.office.wert }));

import { AnlageImVorgangPanel } from "../AnlageImVorgangPanel";

const def = (feld_name: string): AnlagenFeldDefinition => ({
  id: feld_name,
  anlagentyp: "Ladestation",
  feld_name,
  feld_typ: "text",
  reihenfolge: 0,
  created_at: "",
  updated_at: "",
});
const standort = (id: string, bezeichnung: string) => ({ id, bezeichnung, aktiv: true }) as Standort;
const zugeordnet = (extra: Partial<VorgangAnlage>) =>
  ({
    id: "a1",
    bezeichnung: "Wallbox 3",
    anlagentyp: "Ladestation",
    erstellt_in_vorgang: true,
    created_at: "2026-12-01T10:00:00Z",
    standort_id: null,
    stammdaten: {},
    ...extra,
  }) as VorgangAnlage;

type PanelProps = Partial<Parameters<typeof AnlageImVorgangPanel>[0]>;

function rendern(extra: PanelProps = {}) {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AnlageImVorgangPanel
        offen
        onClose={onClose}
        vorgang={{ id: "v1", kunde_id: "k1", standort_id: null, vorgangsnummer: "V-1011" }}
        kundeName="Hausverwaltung"
        zugeordnet={[]}
        {...extra}
      />
    </QueryClientProvider>,
  );
  return onClose;
}

beforeEach(() => {
  m.office.wert = false;
  m.anlageNeu.mockResolvedValue({});
  m.anlagenList.mockResolvedValue([]);
  m.definitionen.mockResolvedValue([def("Ladeleistung")]);
  m.standorteList.mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  Object.values(m).forEach((f) => typeof f === "function" && "mockReset" in f && (f as ReturnType<typeof vi.fn>).mockReset());
});

const eingabe = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe("AnlageImVorgangPanel: Neu anlegen", () => {
  it("zeigt Kunde und Standort des Vorgangs gesperrt und schlägt die nächste Bezeichnung vor", () => {
    rendern({
      vorgang: { id: "v1", kunde_id: "k1", standort_id: "s1", vorgangsnummer: "V-1011" },
      standort: { id: "s1", bezeichnung: "Tiefgarage" },
      zugeordnet: [zugeordnet({})],
    });
    expect(screen.getByRole("group", { name: /Kunde: Hausverwaltung/ })).toBeTruthy();
    expect(screen.getByRole("group", { name: /Standort: Tiefgarage/ })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: /Standort/ })).toBeNull();
    expect(eingabe("Bezeichnung *").value).toBe("Wallbox 4");
  });

  it("verlangt eine Bezeichnung", async () => {
    rendern();
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect(await screen.findByText("Bitte eine Bezeichnung eingeben.")).toBeTruthy();
    expect(m.anlageNeu).not.toHaveBeenCalled();
  });

  it("zeigt Zusatzfelder des gewählten Typs und sendet sie als stammdaten", async () => {
    rendern();
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    expect(screen.queryByLabelText("Ladeleistung")).toBeNull();
    fireEvent.change(eingabe("Anlagentyp"), { target: { value: "Ladestation" } });
    fireEvent.change(await screen.findByLabelText("Ladeleistung"), { target: { value: "11" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(m.anlageNeu).toHaveBeenCalled());
    expect(m.anlageNeu.mock.calls[0][0]).toBe("v1");
    expect(m.anlageNeu.mock.calls[0][1]).toMatchObject({
      bezeichnung: "Wallbox 1",
      anlagentyp: "Ladestation",
      stammdaten: { Ladeleistung: "11" },
    });
  });

  it("Feld: '+ Nächste' speichert und zählt die Bezeichnung hoch, Seriennummer wird geleert", async () => {
    const onClose = rendern();
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox Stellplatz 3" } });
    fireEvent.change(eingabe("Anlagentyp"), { target: { value: "Ladestation" } });
    fireEvent.change(eingabe("Hersteller"), { target: { value: "ABL" } });
    fireEvent.change(eingabe("Seriennummer"), { target: { value: "SN-1" } });
    fireEvent.change(await screen.findByLabelText("Ladeleistung"), { target: { value: "11" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Nächste" }));
    await waitFor(() => expect(eingabe("Bezeichnung *").value).toBe("Wallbox Stellplatz 4"));
    expect(eingabe("Seriennummer").value).toBe("");
    expect(eingabe("Hersteller").value).toBe("ABL");
    expect(eingabe("Anlagentyp").value).toBe("Ladestation");
    // Text-Zusatzfelder werden nicht übernommen, der Vorwert steht als Platzhalter da
    expect(eingabe("Ladeleistung").value).toBe("");
    expect(eingabe("Ladeleistung").placeholder).toBe("");
    expect(screen.getByText("Vorige: 11")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    // Inline-Bestätigung statt Toast, Fokus auf die Seriennummer
    expect(screen.getByRole("status").textContent).toBe("✓ Wallbox Stellplatz 3 angelegt");
    expect(document.activeElement).toBe(eingabe("Seriennummer"));
    // bleibt stehen, bis in der Seriennummer getippt wird
    fireEvent.change(eingabe("Seriennummer"), { target: { value: "SN-2" } });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("Feld: 'Übernehmen' setzt den Vorwert eines Text-Zusatzfelds nach '+ Nächste' ein", async () => {
    rendern();
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 3" } });
    fireEvent.change(eingabe("Anlagentyp"), { target: { value: "Ladestation" } });
    fireEvent.change(await screen.findByLabelText("Ladeleistung"), { target: { value: "11" } });
    expect(screen.queryByRole("button", { name: /übernehmen/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ Nächste" }));
    await waitFor(() => expect(eingabe("Ladeleistung").value).toBe(""));
    fireEvent.click(screen.getByRole("button", { name: /Ladeleistung: Vorwert/ }));
    expect(eingabe("Ladeleistung").value).toBe("11");
    expect(screen.queryByRole("button", { name: /Vorwert/ })).toBeNull();
  });

  it("warnt weich unter der Seriennummer, wenn sie schon bei einer Anlage des Vorgangs vorkommt", () => {
    rendern({ zugeordnet: [zugeordnet({ bezeichnung: "Wallbox Stellplatz 4", seriennummer: "AbC-1" })] });
    fireEvent.change(eingabe("Seriennummer"), { target: { value: " abc-1 " } });
    expect(screen.getByText("Diese Seriennummer hat schon Wallbox Stellplatz 4")).toBeTruthy();
    fireEvent.change(eingabe("Seriennummer"), { target: { value: "abc-2" } });
    expect(screen.queryByText(/Diese Seriennummer hat schon/)).toBeNull();
    // Warnung blockiert das Speichern nicht
    fireEvent.change(eingabe("Seriennummer"), { target: { value: "abc-1" } });
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 9" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    return waitFor(() => expect(m.anlageNeu).toHaveBeenCalled());
  });

  it("Feld: 'Speichern' schließt das Sheet", async () => {
    const onClose = rendern();
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("Office: Schalter 'Werte für nächste behalten' hält das Panel offen und zählt hoch", async () => {
    m.office.wert = true;
    const onClose = rendern();
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 9" } });
    fireEvent.change(eingabe("Modell"), { target: { value: "eMH1" } });
    fireEvent.change(eingabe("Seriennummer"), { target: { value: "SN-9" } });
    fireEvent.click(screen.getByRole("switch", { name: "Werte für nächste behalten" }));
    fireEvent.click(screen.getByRole("button", { name: "Anlage anlegen" }));
    await waitFor(() => expect(eingabe("Bezeichnung *").value).toBe("Wallbox 10"));
    expect(eingabe("Modell").value).toBe("eMH1");
    expect(eingabe("Seriennummer").value).toBe("");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Office ohne Schalter schließt nach dem Anlegen", async () => {
    m.office.wert = true;
    const onClose = rendern();
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Anlage anlegen" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("legt bei Netzfehler in die Outbox, mit derselben Client-ID", async () => {
    m.anlageNeu.mockRejectedValue(new TypeError("Failed to fetch"));
    const onClose = rendern();
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(m.queue).toHaveBeenCalled());
    expect(m.queue.mock.calls[0][0]).toBe("v1");
    expect(m.queue.mock.calls[0][1].id).toBe(m.anlageNeu.mock.calls[0][1].id);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("zeigt eine Server-Ablehnung, ohne in die Outbox zu schreiben", async () => {
    m.anlageNeu.mockRejectedValue(new ApiError(409, "Vorgang ist abgeschlossen"));
    const onClose = rendern();
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect(await screen.findByText("Vorgang ist abgeschlossen")).toBeTruthy();
    expect(m.queue).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("AnlageImVorgangPanel: Standort fehlt am Vorgang", () => {
  it("wählt den einzigen Standort vor und setzt ihn standardmäßig auch am Vorgang", async () => {
    m.standorteList.mockResolvedValue([standort("s1", "Tiefgarage")]);
    rendern();
    expect(await screen.findByRole("group", { name: /Standort: Tiefgarage/ })).toBeTruthy();
    const haken = screen.getByLabelText("Auch am Vorgang setzen") as HTMLInputElement;
    expect(haken.checked).toBe(true);
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(m.anlageNeu).toHaveBeenCalled());
    expect(m.anlageNeu.mock.calls[0][1]).toMatchObject({ standort_id: "s1", standort_am_vorgang_setzen: true });
  });

  it("sendet standort_am_vorgang_setzen=false, wenn der Haken entfernt wird", async () => {
    m.standorteList.mockResolvedValue([standort("s1", "Tiefgarage")]);
    rendern();
    fireEvent.click(await screen.findByLabelText("Auch am Vorgang setzen"));
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(m.anlageNeu).toHaveBeenCalled());
    expect(m.anlageNeu.mock.calls[0][1]).toMatchObject({ standort_id: "s1", standort_am_vorgang_setzen: false });
  });

  it("verlangt bei mehreren Standorten eine Auswahl und erlaubt 'Kein Standort'", async () => {
    m.standorteList.mockResolvedValue([standort("s1", "Tiefgarage"), standort("s2", "Zentrale")]);
    rendern();
    const auswahl = (await screen.findByRole("combobox", { name: /Standort/ })) as HTMLSelectElement;
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect(await screen.findByText(/Bitte einen Standort wählen/)).toBeTruthy();
    expect(m.anlageNeu).not.toHaveBeenCalled();

    fireEvent.change(auswahl, { target: { value: "__kein__" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(m.anlageNeu).toHaveBeenCalled());
    expect(m.anlageNeu.mock.calls[0][1].standort_id).toBeUndefined();
  });

  it("sendet keinen Standort, wenn der Vorgang schon einen hat", async () => {
    m.standorteList.mockResolvedValue([standort("s1", "Tiefgarage"), standort("s2", "Zentrale")]);
    rendern({
      vorgang: { id: "v1", kunde_id: "k1", standort_id: "s1", vorgangsnummer: "V-1" },
      standort: { id: "s1", bezeichnung: "Tiefgarage" },
    });
    fireEvent.change(eingabe("Bezeichnung *"), { target: { value: "Wallbox 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(m.anlageNeu).toHaveBeenCalled());
    expect(m.anlageNeu.mock.calls[0][1].standort_id).toBeUndefined();
    expect(m.anlageNeu.mock.calls[0][1].standort_am_vorgang_setzen).toBeUndefined();
  });
});

describe("AnlageImVorgangPanel: Vorhanden, QR, Bearbeiten", () => {
  const kundenAnlage = (id: string, bezeichnung: string, standort_id: string | null, aktiv = true) =>
    ({ id, bezeichnung, standort_id, aktiv, kunde_id: "k1", anlagentyp: null }) as Anlage;

  it("zeigt Anlagen des Standorts zuerst, blendet zugeordnete und inaktive aus und ordnet mehrere zu", async () => {
    m.anlagenList.mockResolvedValue([
      kundenAnlage("a1", "Schon drin", "s1"),
      kundenAnlage("a2", "Am Standort", "s1"),
      kundenAnlage("a3", "Anderswo", "s2"),
      kundenAnlage("a4", "Inaktiv", "s1", false),
    ]);
    m.anlagenHinzufuegen.mockResolvedValue([]);
    const onClose = rendern({
      startModus: "vorhanden",
      vorgang: { id: "v1", kunde_id: "k1", standort_id: "s1", vorgangsnummer: "V-1" },
      standort: { id: "s1", bezeichnung: "Tiefgarage" },
      zugeordnet: [zugeordnet({ id: "a1", bezeichnung: "Schon drin" })],
    });
    await screen.findByText("Am Standort");
    expect(screen.queryByText("Schon drin")).toBeNull();
    expect(screen.queryByText("Inaktiv")).toBeNull();
    const ueberschriften = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(ueberschriften).toEqual(["Anlagen am Standort Tiefgarage", "Weitere Anlagen des Kunden"]);

    fireEvent.click(screen.getByRole("checkbox", { name: /Am Standort/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Anderswo/ }));
    fireEvent.click(screen.getByRole("button", { name: "2 zuordnen" }));
    await waitFor(() => expect(m.anlagenHinzufuegen).toHaveBeenCalledWith("v1", ["a2", "a3"]));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("QR: sucht per by-qr und ordnet nach Bestätigung zu", async () => {
    m.byQrCode.mockResolvedValue({ id: "a9", bezeichnung: "Gescannt", kunde_id: "k1", anlagentyp: null });
    m.anlagenHinzufuegen.mockResolvedValue([]);
    rendern({ startModus: "qr" });
    fireEvent.change(screen.getByLabelText("QR-Code eingeben"), { target: { value: "FV-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Suchen" }));
    await screen.findByText("Gescannt");
    expect(m.byQrCode).toHaveBeenCalledWith("FV-123");
    fireEvent.click(screen.getByRole("button", { name: "Dem Vorgang zuordnen" }));
    await waitFor(() => expect(m.anlagenHinzufuegen).toHaveBeenCalledWith("v1", ["a9"]));
  });

  it("QR: verweigert Anlagen eines anderen Kunden", async () => {
    m.byQrCode.mockResolvedValue({ id: "a9", bezeichnung: "Fremd", kunde_id: "k2", anlagentyp: null });
    rendern({ startModus: "qr" });
    fireEvent.change(screen.getByLabelText("QR-Code eingeben"), { target: { value: "FV-9" } });
    fireEvent.click(screen.getByRole("button", { name: "Suchen" }));
    await screen.findByText(/anderen Kunden/);
    expect(screen.queryByRole("button", { name: "Dem Vorgang zuordnen" })).toBeNull();
  });

  it("Bearbeiten: lädt Werte, zeigt keine Modus-Umschaltung und sendet PATCH", async () => {
    m.anlageAendern.mockResolvedValue({});
    const onClose = rendern({
      bearbeiten: zugeordnet({ id: "a7", bezeichnung: "Wallbox 7", hersteller: "ABL", seriennummer: "X" }),
    });
    expect(screen.queryByRole("button", { name: "Vorhanden" })).toBeNull();
    expect(eingabe("Bezeichnung *").value).toBe("Wallbox 7");
    fireEvent.change(eingabe("Seriennummer"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(m.anlageAendern).toHaveBeenCalled());
    expect(m.anlageAendern.mock.calls[0].slice(0, 2)).toEqual(["v1", "a7"]);
    expect(m.anlageAendern.mock.calls[0][2]).toMatchObject({ bezeichnung: "Wallbox 7", hersteller: "ABL", seriennummer: null });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
