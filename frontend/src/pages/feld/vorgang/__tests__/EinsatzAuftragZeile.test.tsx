// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EinsatzAuftragZeile } from "../EinsatzAuftragZeile";

afterEach(cleanup);

const BASIS = {
  projekt_id: null,
  projekt_name: null,
  auftrag_id: "a1",
  auftrag_titel: "Ladeinfrastruktur",
  auftragsnummer: "A-00051",
  einsatz_position: 2,
  auftrag_einsaetze_gesamt: 4,
  verknuepfung_eigenstaendig: false,
};

describe("EinsatzAuftragZeile", () => {
  it("Feld: 'Einsatz 2 von 4 · A-00051 Titel' ist ein Link zur Auftragsseite", () => {
    const navigate = vi.fn();
    render(<EinsatzAuftragZeile vorgang={BASIS} layout="kompakt" linksAktiv={false} navigate={navigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Einsatz 2 von 4 · A-00051 Ladeinfrastruktur" }));
    expect(navigate).toHaveBeenCalledWith("/auftraege/a1");
  });

  it("Office: nur 'Einsatz 2 von 4', ohne Auftragslink", () => {
    render(<EinsatzAuftragZeile vorgang={BASIS} layout="dicht" linksAktiv navigate={vi.fn()} />);
    expect(screen.getByText("Einsatz 2 von 4")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/Ladeinfrastruktur/)).toBeNull();
  });

  it("einziger Einsatz: Auftrag als Text, kein Link (die Auftragsseite würde zurückleiten)", () => {
    render(<EinsatzAuftragZeile vorgang={{ ...BASIS, auftrag_einsaetze_gesamt: 1, einsatz_position: 1 }} layout="kompakt" linksAktiv={false} navigate={vi.fn()} />);
    expect(screen.getByText("A-00051 Ladeinfrastruktur")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("ohne Auftragstitel (eigenständig/fehlendes Recht) kein Link", () => {
    render(<EinsatzAuftragZeile vorgang={{ ...BASIS, auftrag_titel: null }} layout="kompakt" linksAktiv={false} navigate={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
