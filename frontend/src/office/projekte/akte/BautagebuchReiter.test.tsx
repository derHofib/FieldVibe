// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BautagebuchReiter } from "./BautagebuchReiter";
import { PROJEKT, rendernMitRouter } from "./testHilfen";

const rechte = vi.hoisted(() => ({ liste: new Set<string>() }));
const mocks = vi.hoisted(() => ({
  liste: vi.fn(), eintrag: vi.fn(), anlegen: vi.fn(), aendern: vi.fn(), abschliessen: vi.fn(), nachtrag: vi.fn(), unterschrift: vi.fn(), beenden: vi.fn(),
}));
vi.mock("../../../api/projektAkte", async (orig) => ({
  ...(await orig<typeof import("../../../api/projektAkte")>()),
  projektAkteApi: {
    bautagebuch: (...a: unknown[]) => mocks.liste(...a),
    bautagebuchEintrag: (...a: unknown[]) => mocks.eintrag(...a),
    bautagebuchAnlegen: (...a: unknown[]) => mocks.anlegen(...a),
    bautagebuchAendern: (...a: unknown[]) => mocks.aendern(...a),
    bautagebuchAbschliessen: (...a: unknown[]) => mocks.abschliessen(...a),
    bautagebuchNachtrag: (...a: unknown[]) => mocks.nachtrag(...a),
    bautagebuchUnterschrift: (...a: unknown[]) => mocks.unterschrift(...a),
    behinderungAendern: (...a: unknown[]) => mocks.beenden(...a),
    behinderungAnlegen: vi.fn(),
    bautagebuchPdf: vi.fn(),
    bautagebuchPdfZeitraum: vi.fn(),
  },
}));
vi.mock("../../../context/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "u1" }, hatRecht: (b: string, a: string) => rechte.liste.has(`${b}.${a}`) }),
}));
vi.mock("../../../components/SignaturePad", () => ({
  SignaturePad: ({ onSave }: { onSave: (b: Blob, n: string) => void }) => (
    <button type="button" onClick={() => onSave(new Blob(["x"], { type: "image/png" }), "Frau Kessler")}>Unterschrift speichern</button>
  ),
}));

const EINTRAG = {
  id: "t1", projekt_id: "p1", datum: "2026-12-04", nummer: 18, wetter: { temperatur: 3, lage: "bedeckt", quelle: "auto" },
  beginn: "07:00:00", ende: "16:30:00",
  personal: [{ art: "user", user_id: "u3", name: "Ali Yildiz", rolle: "Elektriker", von: "07:00", bis: "16:00" }, { art: "partner", partner_id: "pa", name: "Trockenbau Klein", anzahl: 2 }],
  leistungen: [{ vorgang_id: "v1", vorgangsnummer: "V-1011", text: "Wallboxen montiert", person: "Ali Yildiz" }],
  anordnungen: "Begehung mit Frau Kessler", foto_refs: [{ quelle: "vorgang_event", id: "f1" }], status: "entwurf", abgeschlossen_am: null, unterschrift: null, nachtraege: [],
  behinderungen: [{ id: "b1", beginn: "2026-12-02", ende: null, ursache: "Statik-Freigabe fehlt", folgen: null, angezeigt_an: "Frau Kessler", angezeigt_am: null, mail_message_id: null, aufgabe_id: null }],
  auftraege: [{ auftragsnummer: "A-0051", einsaetze: 1 }],
};
const heute = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();

beforeEach(() => {
  rechte.liste = new Set(["projekte.sehen", "projekte.bearbeiten", "projekte.bautagebuch_abschliessen"]);
  mocks.liste.mockReset().mockResolvedValue([
    { id: "t1", datum: "2026-12-04", nummer: 18, wetter: EINTRAG.wetter, personen_anzahl: 3, hat_behinderung: true, status: "entwurf" },
    { id: "t0", datum: "2026-12-03", nummer: 17, wetter: null, personen_anzahl: 4, hat_behinderung: false, status: "abgeschlossen" },
  ]);
  mocks.eintrag.mockReset().mockImplementation((_p: string, id: string) => Promise.resolve(id === "t1" ? EINTRAG : { ...EINTRAG, id: "t0", nummer: 17, status: "abgeschlossen", behinderungen: [], nachtraege: [{ text: "Foto nachgereicht", von: "Jens", am: "2026-12-05T08:00:00Z" }] }));
  for (const m of [mocks.anlegen, mocks.aendern, mocks.abschliessen, mocks.nachtrag, mocks.unterschrift, mocks.beenden]) m.mockReset().mockResolvedValue(EINTRAG);
});
afterEach(cleanup);

const rendern = () => rendernMitRouter(<BautagebuchReiter projekt={PROJEKT} />);

describe("BautagebuchReiter: Darstellung", () => {
  it("Tagesliste: Datum ohne doppelten Punkt, Person/Personen im Singular und Plural", async () => {
    mocks.liste.mockResolvedValue([
      { id: "t1", datum: "2026-12-05", nummer: 18, wetter: null, personen_anzahl: 1, hat_behinderung: false, status: "entwurf" },
      { id: "t0", datum: "2026-12-03", nummer: 17, wetter: null, personen_anzahl: 3, hat_behinderung: false, status: "entwurf" },
    ]);
    rendern();
    expect(await screen.findByText("Sa., 05.12.")).toBeInTheDocument();
    expect(screen.getByText("1 Person")).toBeInTheDocument();
    expect(screen.getByText("3 Personen")).toBeInTheDocument();
  });

  it("ohne Wetter: 'nicht verfügbar' und Hinweis auf die manuelle Eingabe", async () => {
    mocks.eintrag.mockResolvedValue({ ...EINTRAG, wetter: null });
    rendern();
    expect(await screen.findByText("nicht verfügbar")).toBeInTheDocument();
    expect(screen.getByText("bitte unten eintragen")).toBeInTheDocument();
  });
});

describe("BautagebuchReiter", () => {
  it("zeigt Tagesliste mit Behinderung und den ersten Eintrag mit Kacheln", async () => {
    rendern();
    expect(await screen.findByText("3 °C, bedeckt")).toBeInTheDocument();
    expect(screen.getByText("07:00 – 16:30")).toBeInTheDocument();
    expect(screen.getByText("3 Personen")).toBeInTheDocument();
    expect(screen.getByText("1 eigene · 2 Partner")).toBeInTheDocument();
    expect(screen.getByText("A-0051")).toBeInTheDocument();
    expect(screen.getByText("Behinderung", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("Wallboxen montiert")).toBeInTheDocument();
    expect(screen.getByText(/Behinderung · seit 02\.12\./)).toBeInTheDocument();
  });

  it("speichert eine geänderte Leistung beim Verlassen des Feldes", async () => {
    rendern();
    const feld = await screen.findByLabelText("Leistung 1");
    fireEvent.change(feld, { target: { value: "Wallboxen montiert und angeschlossen" } });
    fireEvent.blur(feld);
    await waitFor(() => expect(mocks.aendern).toHaveBeenCalledWith("p1", "t1", { leistungen: [expect.objectContaining({ text: "Wallboxen montiert und angeschlossen" })] }));
  });

  it("Abschließen nur mit Recht bautagebuch_abschliessen", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "Abschließen" }));
    await waitFor(() => expect(mocks.abschliessen).toHaveBeenCalledWith("p1", "t1"));
    cleanup();
    rechte.liste.delete("projekte.bautagebuch_abschliessen");
    rendern();
    await screen.findByText("3 °C, bedeckt");
    expect(screen.queryByRole("button", { name: "Abschließen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unterschrift" })).toBeNull();
  });

  it("Unterschrift: sendet Name und PNG als Data-URL", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "Unterschrift" }));
    fireEvent.click(screen.getByRole("button", { name: "Unterschrift speichern" }));
    await waitFor(() => expect(mocks.unterschrift).toHaveBeenCalled());
    const [, , body] = mocks.unterschrift.mock.calls[0];
    expect(body.name).toBe("Frau Kessler");
    expect(body.bild_base64).toMatch(/^data:/);
  });

  it("beendet eine Behinderung mit dem heutigen Datum", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: "Behinderung beenden" }));
    await waitFor(() => expect(mocks.beenden).toHaveBeenCalledWith("p1", "b1", { ende: heute }));
  });

  it("abgeschlossener Eintrag: Felder gesperrt, nur Nachträge", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /03\.12\./ }));
    expect(await screen.findByText("Foto nachgereicht")).toBeInTheDocument();
    expect(screen.queryByLabelText("Leistung 1")).toBeNull();
    expect(screen.queryByRole("button", { name: "Abschließen" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Nachtrag"), { target: { value: "Zweiter Nachtrag" } });
    fireEvent.click(screen.getByRole("button", { name: "Nachtragen" }));
    await waitFor(() => expect(mocks.nachtrag).toHaveBeenCalledWith("p1", "t0", "Zweiter Nachtrag"));
  });

  it("Eintrag heute legt den Tag mit heutigem Datum an", async () => {
    rendern();
    fireEvent.click(await screen.findByRole("button", { name: /Eintrag heute/ }));
    await waitFor(() => expect(mocks.anlegen).toHaveBeenCalledWith("p1", heute));
  });
});
