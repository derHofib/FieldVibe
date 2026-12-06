// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { dateispeicherApi } from "../../api/endpoints";
import type { DateispeicherStatus } from "../../types";
import { DateispeicherKarte } from "./DateispeicherKarte";

vi.mock("../../api/endpoints", () => ({
  dateispeicherApi: {
    status: vi.fn(),
    konfigSpeichern: vi.fn(),
    pruefen: vi.fn(),
    umzugStarten: vi.fn(),
    umzugAbbrechen: vi.fn(),
    umschalten: vi.fn(),
    lokalLoeschen: vi.fn(),
  },
}));

const VORLAGEN: DateispeicherStatus["vorlagen"] = [
  { schluessel: "eigen", name: "Eigener Anbieter", endpoint_url: "", region: "", addressing_style: "path", verschluesselung: "aus", hinweis: null },
  {
    schluessel: "ionos",
    name: "IONOS",
    endpoint_url: "https://s3.eu-central-3.ionoscloud.com",
    region: "eu-central-3",
    addressing_style: "virtual",
    verschluesselung: "aes256",
    hinweis: "Hinweis IONOS",
  },
];

function basis(teil: Partial<DateispeicherStatus> = {}): DateispeicherStatus {
  return {
    aktiv: "lokal",
    nur_env: false,
    konfig: null,
    pruefung: null,
    umzug: null,
    umgeschaltet_am: null,
    lokal_loeschbar_ab: null,
    lokal_geloescht_am: null,
    uploads_gesperrt: false,
    vorlagen: VORLAGEN,
    ...teil,
  };
}

const KONFIG: NonNullable<DateispeicherStatus["konfig"]> = {
  vorlage: "ionos",
  endpoint_url: "https://s3.eu-central-3.ionoscloud.com",
  public_url_base: "https://s3.eu-central-3.ionoscloud.com",
  region: "eu-central-3",
  bucket: "fv",
  access_key: "AK",
  hat_secret: true,
  addressing_style: "virtual",
  verschluesselung: "aes256",
  rechnungen_sperre: "off",
};

function rendern(status: DateispeicherStatus) {
  vi.mocked(dateispeicherApi.status).mockResolvedValue(status);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DateispeicherKarte />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DateispeicherKarte", () => {
  it("füllt Felder aus der gewählten Vorlage vor", async () => {
    rendern(basis());
    const anbieter = await screen.findByLabelText("Anbieter");
    fireEvent.change(anbieter, { target: { value: "ionos" } });
    expect(screen.getByLabelText("Endpunkt")).toHaveValue("https://s3.eu-central-3.ionoscloud.com");
    expect(screen.getByLabelText("Region")).toHaveValue("eu-central-3");
    expect(screen.getByLabelText("Adressierung")).toHaveValue("virtual");
    expect(screen.getByText("Hinweis IONOS")).toBeInTheDocument();
  });

  it("sperrt Schritt 2 ohne erfolgreiche Prüfung", async () => {
    rendern(basis({ konfig: KONFIG }));
    const knopf = await screen.findByRole("button", { name: "Dateien kopieren" });
    expect(knopf).toBeDisabled();
  });

  it("erlaubt Schritt 2 nach erfolgreicher Prüfung", async () => {
    rendern(basis({ konfig: KONFIG, pruefung: { ok: true, geprueft_am: "2026-12-01T10:00:00Z", schritte: [] } }));
    expect(await screen.findByRole("button", { name: "Dateien kopieren" })).toBeEnabled();
  });

  it("zeigt den Fortschritt beim Kopieren", async () => {
    rendern(
      basis({
        konfig: KONFIG,
        pruefung: { ok: true, geprueft_am: "2026-12-01T10:00:00Z", schritte: [] },
        umzug: {
          id: "u1",
          richtung: "nach_extern",
          phase: "kopieren",
          dateien_gesamt: 5678,
          dateien_kopiert: 1234,
          bytes_gesamt: 9.8 * 1024 ** 3,
          bytes_kopiert: 3.2 * 1024 ** 3,
          fehler_anzahl: 0,
          fehler_text: null,
          gestartet_am: "2026-12-01T10:00:00Z",
          aktualisiert_am: "2026-12-01T10:05:00Z",
          fertig_am: null,
        },
      }),
    );
    expect(await screen.findByText("1.234 von 5.678 Dateien · 3,2 von 9,8 GB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeInTheDocument();
  });

  it("sperrt Schritt 4 vor lokal_loeschbar_ab", async () => {
    const zukunft = new Date(Date.now() + 5 * 86400000).toISOString();
    rendern(basis({ aktiv: "extern", konfig: KONFIG, umgeschaltet_am: "2026-12-01T10:00:00Z", lokal_loeschbar_ab: zukunft }));
    expect(await screen.findByText(/Möglich ab/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lokale Kopie löschen" })).not.toBeInTheDocument();
  });

  it("deaktiviert alles bei nur_env", async () => {
    rendern(basis({ nur_env: true, konfig: KONFIG }));
    expect(await screen.findByText(/SPEICHER_NUR_ENV ist gesetzt/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Speichern" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Verbindung prüfen" })).toBeDisabled();
  });
});
