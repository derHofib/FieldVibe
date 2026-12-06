// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const updateSchema = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("../../api/endpoints", () => ({ formModulApi: { updateSchema } }));

import type { FormSchemaDetail } from "../../types";
import { EinstellungenTab } from "./EinstellungenTab";

afterEach(() => {
  cleanup();
  updateSchema.mockClear();
});

function rendern(teil: Partial<FormSchemaDetail>) {
  const schema = { id: "s1", anlagen_anhaengen: false, anlagen_typfelder: true, ...teil } as FormSchemaDetail;
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <EinstellungenTab schema={schema} onGeaendert={vi.fn()} setFehler={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe("EinstellungenTab", () => {
  it("deaktiviert den Unterschalter, solange Anlagen nicht angehängt werden", () => {
    rendern({ anlagen_anhaengen: false });
    expect(screen.getByRole("switch", { name: "Typ-Felder mit ausgeben" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Anlagen des Einsatzes anhängen" })).toHaveAttribute("aria-checked", "false");
  });

  it("aktiviert den Unterschalter bei angeschaltetem Hauptschalter und speichert", async () => {
    rendern({ anlagen_anhaengen: true });
    const unter = screen.getByRole("switch", { name: "Typ-Felder mit ausgeben" });
    expect(unter).toBeEnabled();
    fireEvent.click(unter);
    await waitFor(() => expect(updateSchema).toHaveBeenCalledWith("s1", { anlagen_typfelder: false }));
  });

  it("schaltet den Hauptschalter per PATCH an", async () => {
    rendern({ anlagen_anhaengen: false });
    fireEvent.click(screen.getByRole("switch", { name: "Anlagen des Einsatzes anhängen" }));
    await waitFor(() => expect(updateSchema).toHaveBeenCalledWith("s1", { anlagen_anhaengen: true }));
  });
});
